// 基于 xream/scripts 的 sing-box/template.js：
// https://github.com/xream/scripts/blob/fb62d1d8f23774bb34d4487a2141c9c470466096/surge/modules/sub-store-scripts/sing-box/template.js
// Sub-Store 脚本操作链接：
// https://raw.githubusercontent.com/chinahhy/clash-rules/main/sing-box/config/template.js
// 默认读取组合订阅 singbox；Sub-Store 负责地区、编号与无效节点过滤。
// 自动选择接收组合订阅全部节点；六个地区组仅根据地区名称归类。
// 说明：sub-store 2.34 的脚本操作会忽略 arguments 参数，无法用一份脚本 + 参数实现差异化，故独立成文件。
// 可通过链接参数覆盖 name、type、outbound；不在日志中输出节点数据或订阅 URL。
log(`🚀 开始`)

let {
  type = '组合订阅',
  name = 'singbox',
  outbound = [
    "🕳^♻️\\ 自动选择$🏷.*",
    "🕳^🇯🇵\\ 日本节点$🏷ℹ️(日本|日|japan|jp|🇯🇵)",
    "🕳^🇹🇼\\ 台湾节点$🏷ℹ️(台湾|台北|台中|高雄|台|taiwan|taipei|taichung|kaohsiung|tw|🇹🇼)",
    "🕳^🇭🇰\\ 香港节点$🏷ℹ️(香港|港|hk|hongkong|hong kong|🇭🇰)",
    "🕳^🇸🇬\\ 狮城节点$🏷ℹ️(新加坡|狮城|坡|sg|singapore|🇸🇬)",
    "🕳^🇺🇲\\ 美国节点$🏷ℹ️^\\[(SCHOT|SCWL)\\].*(美国|美|(?:^|[^a-z])(us|usa)([^a-z]|$)|unitedstates|united states|🇺🇸|🇺🇲)",
    "🕳^🇬🇧\\ 英国节点$🏷ℹ️(英国|英|uk|gb|unitedkingdom|greatbritain|great britain|united kingdom|🇬🇧)",
    "🕳^🌐\\ 全部节点$🏷.*"
  ].join('\n'),
  includeUnsupportedProxy,
  url
} = $arguments ?? {}

log(`传入参数 type: ${type}, name: ${name}, outbound: ${outbound}`)

type = /^1$|col|组合/i.test(type) ? 'collection' : 'subscription'

const parser = ProxyUtils.JSON5 || JSON
log(`① 使用 ${ProxyUtils.JSON5 ? 'JSON5' : 'JSON'} 解析配置文件`)
let config
try {
  config = parser.parse($content ?? $files[0])
} catch (e) {
  log(`${e.message ?? e}`)
  throw new Error(`配置文件不是合法的 ${ProxyUtils.JSON5 ? 'JSON5' : 'JSON'} 格式`)
}
// 为 PT 保留 HTTPS/SVCB 查询，让客户端能够获取 ECH 和服务协议信息。
// 仅在现有 PT/ali 规则被 HTTPS/SVCB 拒绝规则挡住时插入，重复生成不会叠加。
const dnsRules = config.dns?.rules
if (Array.isArray(dnsRules)) {
  const httpsRejectIndex = dnsRules.findIndex(rule =>
    rule.action === 'reject' && ['HTTPS', 'SVCB'].some(type => [].concat(rule.query_type ?? []).includes(type)))
  const ptDnsIndex = dnsRules.findIndex(rule =>
    rule.rule_set === 'pt_domain' && rule.server === 'ali' &&
    (!rule.query_type || ['HTTPS', 'SVCB'].every(type => [].concat(rule.query_type).includes(type))))
  if (httpsRejectIndex >= 0 && ptDnsIndex > httpsRejectIndex) {
    dnsRules.splice(httpsRejectIndex, 0, { rule_set: 'pt_domain', query_type: ['HTTPS', 'SVCB'], server: 'ali' })
  }
}

log(`② 获取订阅`)

let proxies = []
let outbounds = []
let endpoints = []
let data = {}
if (url) {
  log(`直接从 URL 读取订阅`)
  data = await produceArtifact({
    name,
    type,
    platform: 'sing-box',
    produceOpts: {
      'include-unsupported-proxy': includeUnsupportedProxy,
    },
    subscription: {
      name,
      url,
      source: 'remote',
    },
  })
} else {
  log(`将读取名称为 ${name} 的 ${type === 'collection' ? '组合' : ''}订阅`)
  data = await produceArtifact({
    name,
    type,
    platform: 'sing-box',
    produceOpts: {
      'include-unsupported-proxy': includeUnsupportedProxy,
    },
  })
}
data = JSON.parse(data)
outbounds = data.outbounds ?? []
endpoints = data.endpoints ?? []

// 仅对订阅中使用域名的代理出站禁用乐观 DNS 缓存。
// 保留正常 TTL 缓存、原有 DNS 服务器及解析参数；不影响网站 DNS。
// 仅在模板开启乐观缓存且已有明确的域名解析器时生效。
let freshResolvers = 0
if (config.dns?.optimistic === true || config.dns?.optimistic?.enabled === true) {
  for (const node of outbounds) {
    const server = node?.server
    if (typeof server !== 'string' || !server || server.includes(':') ||
        /^\d+(?:\.\d+){3}\.?$/.test(server) || node.detour) continue
    const resolver = node.domain_resolver ?? config.route?.default_domain_resolver
    const options = typeof resolver === 'string' ? { server: resolver } : resolver
    if (!options || typeof options.server !== 'string' || !options.server) continue
    node.domain_resolver = { ...options, disable_optimistic_cache: true }
    freshResolvers += 1
  }
}
if (freshResolvers) log(`代理入口：${freshResolvers} 个域名出站禁用乐观 DNS 缓存`)

proxies = [...outbounds, ...endpoints]
log(`获取到 ${outbounds.length} 个节点, ${endpoints.length} 个端点`)

log(`③ outbound 规则解析`)
const outboundRules = outbound
  .split('🕳')
  .map(i => i.trim())
  .filter(i => i)
  .map(i => {
    let [outboundPattern, tagPattern = '.*'] = i.split('🏷')
    const tagRegex = createTagRegExp(tagPattern)
    log(`匹配 🏷 ${tagRegex} 的节点将插入匹配 🕳 ${createOutboundRegExp(outboundPattern)} 的 outbound 中`)
    return [outboundPattern, tagRegex]
  })

log(`④ outbound 插入节点`)
if (!Array.isArray(config.outbounds)) {
  config.outbounds = []
}
config.outbounds.map(outbound => {
  outboundRules.map(([outboundPattern, tagRegex]) => {
    const outboundRegex = createOutboundRegExp(outboundPattern)
    if (outboundRegex.test(outbound.tag)) {
      if (!Array.isArray(outbound.outbounds)) {
        outbound.outbounds = []
      }
      const tags = getTags(proxies, tagRegex)
      log(`🕳 ${outbound.tag} 匹配 ${outboundRegex}, 插入 ${tags.length} 个 🏷 匹配 ${tagRegex} 的节点`)
      outbound.outbounds.push(...tags)
    }
  })
})

const compatible_outbound = {
  tag: 'COMPATIBLE',
  type: 'direct',
}

let compatible
log(`⑤ 空 outbounds 检查`)
config.outbounds.map(outbound => {
  outboundRules.map(([outboundPattern, tagRegex]) => {
    const outboundRegex = createOutboundRegExp(outboundPattern)
    if (outboundRegex.test(outbound.tag)) {
      if (!Array.isArray(outbound.outbounds)) {
        outbound.outbounds = []
      }
      if (outbound.outbounds.length === 0) {
        if (!compatible) {
          config.outbounds.push(compatible_outbound)
          compatible = true
        }
        log(`🕳 ${outbound.tag} 的 outbounds 为空, 自动插入 COMPATIBLE(direct)`)
        outbound.outbounds.push(compatible_outbound.tag)
      }
    }
  })
})

config.outbounds.push(...outbounds)
if (!Array.isArray(config.endpoints)) {
  config.endpoints = []
}
config.endpoints.push(...endpoints)

// sing-box 1.14 起 TLS 出站不再接受 certificate_sha256（严格解码会直接 FATAL：
// json: unknown field "certificate_sha256"）。Sub-Store 仍会按源订阅的 pinSHA256 输出该字段，
// 因此在这里统一剔除，避免整份配置在 momo/官方服务里解码失败。
let stripped = 0
for (const key of ['outbounds', 'endpoints']) {
  for (const outbound of config[key] ?? []) {
    if (outbound && typeof outbound.tls === 'object' && outbound.tls !== null) {
      if ('certificate_sha256' in outbound.tls) {
        delete outbound.tls.certificate_sha256
        stripped += 1
      }
    }
  }
}
if (stripped) {
  log(`⑥ 已剔除 sing-box 1.14 不再支持的 tls.certificate_sha256（${stripped} 处）`)
}

$content = JSON.stringify(config, null, 2)

function getTags(proxies, regex) {
  return (regex ? proxies.filter(p => regex.test(p.tag)) : proxies).map(p => p.tag)
}
function log(v) {
  console.log(`[📦 sing-box 模板脚本] ${v}`)
}
function createTagRegExp(tagPattern) {
  return new RegExp(tagPattern.replace('ℹ️', ''), tagPattern.includes('ℹ️') ? 'i' : undefined)
}
function createOutboundRegExp(outboundPattern) {
  return new RegExp(outboundPattern.replace('ℹ️', ''), outboundPattern.includes('ℹ️') ? 'i' : undefined)
}

log(`🔚 结束`)
