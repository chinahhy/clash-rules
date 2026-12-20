// 基于 xream/scripts 的 sing-box/template.js：
// https://github.com/xream/scripts/blob/fb62d1d8f23774bb34d4487a2141c9c470466096/surge/modules/sub-store-scripts/sing-box/template.js
// Sub-Store 脚本操作链接：
// https://raw.githubusercontent.com/chinahhy/clash-rules/main/sing-box/config/template.js
// 默认读取组合订阅 singbox；Sub-Store 负责地区、编号与无效节点过滤。
// 自动选择接收组合订阅的兼容代理节点；地区仅匹配明确的名称、旗帜或独立的地区代码。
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

log(`订阅类型 ${type}`)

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

let data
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
const outbounds = data.outbounds ?? []
const endpoints = data.endpoints ?? []
// certificate_sha256 是 1.15 字段，不能改名为公钥指纹或删除实际校验值。
const candidates = [...outbounds, ...endpoints]
const unsupported = new Set()
for (const node of candidates) {
  if (!node.tls || !Object.prototype.hasOwnProperty.call(node.tls, 'certificate_sha256')) continue
  const pin = node.tls.certificate_sha256
  if (pin == null || pin === '' || (Array.isArray(pin) && pin.length === 0)) {
    delete node.tls.certificate_sha256
  } else {
    unsupported.add(node.tag)
  }
}
let dependencyChanged
do {
  dependencyChanged = false
  for (const node of candidates) {
    if (node.detour && unsupported.has(node.detour) && !unsupported.has(node.tag)) {
      unsupported.add(node.tag)
      dependencyChanged = true
    }
  }
} while (dependencyChanged)
const compatibleOutbounds = outbounds.filter(node => !unsupported.has(node.tag))
const compatibleEndpoints = endpoints.filter(node => !unsupported.has(node.tag))
// direct / block 可作为订阅节点的依赖，但不是代理组成员。
const proxies = [
  ...compatibleOutbounds.filter(node => node.type !== 'direct' && node.type !== 'block'),
  ...compatibleEndpoints,
]
if (unsupported.size) {
  log(`sing-box 1.14 兼容检查：跳过 ${unsupported.size} 个整证书指纹节点或其依赖节点`)
}
if (!proxies.length) {
  throw new Error('订阅没有可用代理节点，已停止生成配置；请保留旧配置并检查组合订阅')
}

// 仅对订阅中使用域名的代理出站禁用乐观 DNS 缓存。
// 保留正常 TTL 缓存、原有 DNS 服务器及解析参数；不影响网站 DNS。
// 仅在模板开启乐观缓存且已有明确的域名解析器时生效。
let freshResolvers = 0
if (config.dns?.optimistic === true || config.dns?.optimistic?.enabled === true) {
  for (const node of compatibleOutbounds) {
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

log(`保留 ${compatibleOutbounds.length} 个出站, ${compatibleEndpoints.length} 个端点`)

log(`③ outbound 规则解析`)
const crossTag = '⚡ 跨区优选'
const wideTag = '⚡ 六区优选'
// 仅跨区模板启用完整地区名及独立代码匹配。自定义规则优先。
if ($arguments?.outbound === undefined && config.outbounds?.some(g => g.tag === crossTag || g.tag === wideTag)) {
  outbound = [
    "🕳^♻️\\ 自动选择$🏷.*",
    "🕳^🇯🇵\\ 日本节点$🏷ℹ️(日本|🇯🇵|(?:^|[^a-z])(?:jp|japan)(?:[^a-z]|$))",
    "🕳^🇹🇼\\ 台湾节点$🏷ℹ️(台湾|台北|台中|高雄|🇹🇼|(?:^|[^a-z])(?:tw|taiwan|taipei|taichung|kaohsiung)(?:[^a-z]|$))",
    "🕳^🇭🇰\\ 香港节点$🏷ℹ️(香港|🇭🇰|(?:^|[^a-z])(?:hk|hong ?kong)(?:[^a-z]|$))",
    "🕳^🇸🇬\\ 狮城节点$🏷ℹ️(新加坡|狮城|🇸🇬|(?:^|[^a-z])(?:sg|singapore)(?:[^a-z]|$))",
    "🕳^🇺🇲\\ 美国节点$🏷ℹ️^\\[(SCHOT|SCWL)\\].*(美国|🇺🇸|🇺🇲|(?:^|[^a-z])(?:usa?|united ?states)(?:[^a-z]|$))",
    "🕳^🇬🇧\\ 英国节点$🏷ℹ️(英国|🇬🇧|(?:^|[^a-z])(?:uk|gb|united ?kingdom|great ?britain)(?:[^a-z]|$))",
    "🕳^🌐\\ 全部节点$🏷.*"
  ].join('\n')
}
const outboundRules = outbound
  .split('🕳')
  .map(i => i.trim())
  .filter(i => i)
  .map(i => {
    const [outboundPattern, tagPattern = '.*'] = i.split('🏷')
    const outboundRegex = createRegExp(outboundPattern)
    const tagRegex = createRegExp(tagPattern)
    log(`匹配 🏷 ${tagRegex} 的节点将插入匹配 🕳 ${outboundRegex} 的 outbound 中`)
    return [outboundRegex, tagRegex]
  })

log(`④ outbound 插入节点并检查代理组`)
const blockTag = '无可用代理'
let needsBlock = false
config.outbounds ??= []
for (const group of config.outbounds) {
  if (group.type !== 'selector' && group.type !== 'urltest') continue
  if (group.tag === crossTag || group.tag === wideTag) continue
  const tags = new Set(group.outbounds ?? [])
  for (const [outboundRegex, tagRegex] of outboundRules) {
    if (!outboundRegex.test(group.tag)) continue
    for (const node of proxies) {
      if (tagRegex.test(node.tag)) tags.add(node.tag)
    }
  }

  if (!tags.size) {
    if (group.tag === '♻️ 自动选择') {
      throw new Error('自动选择组无匹配节点，已停止生成配置；请检查组合订阅和分组规则')
    }
    // 保留地区组及其引用。没有符合该组条件的节点时拒绝连接。
    tags.add(blockTag)
    needsBlock = true
    log(`🕳 ${group.tag} 没有匹配节点，使用拒绝出站`)
  }
  group.outbounds = [...tags]
}
// 共享生成器也用于没有跨区组的旧模板及移动端。
const cross = config.outbounds.find(g => g.tag === crossTag)
const wide = config.outbounds.find(g => g.tag === wideTag)
if (cross || wide) {
  if (cross?.type !== 'urltest' || (wide && wide.type !== 'urltest')) {
    throw new Error('跨区优选组类型错误或缺失')
  }
  const real = new Set(proxies.filter(n => !['selector', 'urltest'].includes(n.type)).map(n => n.tag))
  const region = tag => {
    const group = config.outbounds.find(g => g.tag === tag)
    if (group?.type !== 'urltest') throw new Error('缺少地区测速组 ' + tag)
    return group.outbounds.filter(n => n !== blockTag && real.has(n))
  }
  const assignPool = (group, members) => {
    group.outbounds = members.size ? [...members] : [blockTag]
    if (!members.size) needsBlock = true
  }
  // 直接汇总实际节点，保持地区顺序和美国来源限制。多标签冲突时五区排除香港。
  const hk = new Set(region('🇭🇰 香港节点'))
  const eligible = new Set()
  for (const tag of ['🇯🇵 日本节点', '🇹🇼 台湾节点', '🇸🇬 狮城节点', '🇺🇲 美国节点', '🇬🇧 英国节点']) {
    for (const name of region(tag)) if (!hk.has(name)) eligible.add(name)
  }
  assignPool(cross, eligible)
  if (wide) assignPool(wide, new Set([...eligible, ...hk]))
}
if (needsBlock) {
  if ([...config.outbounds, ...compatibleOutbounds, ...compatibleEndpoints].some(node => node.tag === blockTag)) {
    throw new Error('订阅或模板占用了拒绝出站标签，请修改重名出站')
  }
  config.outbounds.push({ tag: blockTag, type: 'block' })
}
config.outbounds.push(...compatibleOutbounds)
config.endpoints ??= []
config.endpoints.push(...compatibleEndpoints)

$content = JSON.stringify(config, null, 2)

function log(v) {
  console.log(`[📦 sing-box 模板脚本] ${v}`)
}
function createRegExp(pattern) {
  return new RegExp(pattern.replace('ℹ️', ''), pattern.includes('ℹ️') ? 'i' : undefined)
}

log(`🔚 结束`)
