// 基于 xream/scripts 的 sing-box/template.js：
// https://github.com/xream/scripts/blob/fb62d1d8f23774bb34d4487a2141c9c470466096/surge/modules/sub-store-scripts/sing-box/template.js
// Sub-Store 脚本操作链接：
// https://raw.githubusercontent.com/chinahhy/clash-rules/main/sing-box/config/template_download.js
// 默认读取组合订阅 singbox_download；下载专用配置仅使用 🚀 自动优选。
// 下载优选：每 2 分钟测速，50ms 容差，10 分钟空闲超时，不主动中断已有入站连接。
// 面向 sing-box 1.14：跳过需 1.15 整证书指纹校验的节点及依赖它们的节点。
// 可通过链接参数覆盖 name、type、outbound；不在日志中输出节点数据或订阅 URL。
log(`🚀 开始`)

let {
  type = '组合订阅',
  name = 'singbox_download',
  outbound = [
    "🕳^♻️\\ 自动选择$🏷.*",
    "🕳^🚀\\ 自动优选$🏷.*",
    "🕳^🇯🇵\\ 日本节点$🏷ℹ️(日本|日|japan|jp|🇯🇵)",
    "🕳^🇹🇼\\ 台湾节点$🏷ℹ️(台湾|台北|台中|高雄|台|taiwan|taipei|taichung|kaohsiung|tw|🇹🇼)",
    "🕳^🇭🇰\\ 香港节点$🏷ℹ️(香港|港|hk|hongkong|hong kong|🇭🇰)",
    "🕳^🇸🇬\\ 狮城节点$🏷ℹ️(新加坡|狮城|坡|sg|singapore|🇸🇬)",
    "🕳^🇺🇲\\ 美国节点$🏷ℹ️(美国|美|us|usa|unitedstates|united states|🇺🇸|🇺🇲)",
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
outbounds = outbounds.filter(node => !unsupported.has(node.tag))
endpoints = endpoints.filter(node => !unsupported.has(node.tag))
proxies = [...outbounds, ...endpoints]
if (unsupported.size > 0) {
  log(`sing-box 1.14 兼容检查：跳过 ${unsupported.size} 个整证书指纹节点或其依赖节点，保留原订阅的证书校验要求`)
  if (proxies.length === 0) {
    throw new Error('所有节点均依赖 sing-box 1.15 的整证书指纹校验，已停止生成配置；请保留旧配置并调整组合订阅')
  }
}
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
      if (unsupported.size > 0 && tags.length === 0 && outbound.outbounds.length === 0 && getTags(candidates, tagRegex).length > 0) {
        throw new Error(`节点组 ${outbound.tag} 仅有不兼容的整证书指纹节点，已停止生成配置；请调整组合订阅，避免该组退回直连`)
      }
      log(`🕳 ${outbound.tag} 匹配 ${outboundRegex}, 插入 ${tags.length} 个 🏷 匹配 ${tagRegex} 的节点`)
      outbound.outbounds.push(...tags)
    }
  })
})


const downloadAuto = config.outbounds.find(outbound => outbound.tag === '🚀 自动优选')
if (downloadAuto && (!Array.isArray(downloadAuto.outbounds) || downloadAuto.outbounds.length === 0)) {
  throw new Error('下载代理组没有可用节点，已停止生成配置；请检查组合订阅和节点兼容性')
}

// 与 linux_download.json 同步，避免旧版模板缓存覆盖下载测速策略。
// 仅针对专用组，不修改其它组、DNS、路由或节点数据。
if (downloadAuto) {
  if (downloadAuto.type !== 'urltest') {
    throw new Error('下载自动优选组必须使用 urltest')
  }
  Object.assign(downloadAuto, {
    url: 'https://clients1.google.com/generate_204',
    interval: '2m',
    tolerance: 50,
    idle_timeout: '10m',
    interrupt_exist_connections: false,
  })
}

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
