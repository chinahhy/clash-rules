// 基于 xream/scripts 的 sing-box/template.js，保留 Sub-Store 文件脚本入口。
// 默认读取组合订阅 singbox_download，兼容检查面向 sing-box 1.14。
// https://github.com/xream/scripts/blob/fb62d1d8f23774bb34d4487a2141c9c470466096/surge/modules/sub-store-scripts/sing-box/template.js
const autoTag = '🚀 自动优选'
const args = $arguments ?? {}
const { name = 'singbox_download', type = '组合订阅', url, includeUnsupportedProxy } = args
const config = (ProxyUtils.JSON5 || JSON).parse($content ?? $files[0])
const auto = config.outbounds?.find(node => node.tag === autoTag)
if (auto?.type !== 'urltest' || auto.outbounds?.length !== 0) {
  throw new Error('需要包含空「🚀 自动优选」测速组的下载基础模板')
}

const request = {
  name,
  type: /^1$|col|组合/i.test(type) ? 'collection' : 'subscription',
  platform: 'sing-box',
  produceOpts: { 'include-unsupported-proxy': includeUnsupportedProxy },
}
if (url) request.subscription = { name, url, source: 'remote' }

const { outbounds = [], endpoints = [] } = JSON.parse(await produceArtifact(request))
const candidates = [...outbounds, ...endpoints]
const tags = new Set()
for (const node of [...config.outbounds, ...(config.endpoints ?? []), ...candidates]) {
  if (!node.tag || tags.has(node.tag)) throw new Error('模板或订阅包含空标签或重复标签')
  tags.add(node.tag)
}

const unsupported = new Set()
for (const node of candidates) {
  const pin = node.tls?.certificate_sha256
  if (pin == null || pin === '' || (Array.isArray(pin) && pin.length === 0)) {
    if (node.tls) delete node.tls.certificate_sha256
  } else {
    // 1.14 无法执行整证书指纹校验。保留公钥指纹，移除要求整证书校验的节点。
    unsupported.add(node.tag)
  }
}
for (const node of outbounds) {
  if (['selector', 'urltest'].includes(node.type)) unsupported.add(node.tag)
}

let previousSize
do {
  previousSize = unsupported.size
  for (const node of candidates) {
    if (node.detour && (node.detour === autoTag || !tags.has(node.detour) || unsupported.has(node.detour))) {
      unsupported.add(node.tag)
    }
  }
} while (unsupported.size !== previousSize)

const compatibleOutbounds = outbounds.filter(node => !unsupported.has(node.tag))
const compatibleEndpoints = endpoints.filter(node => !unsupported.has(node.tag))
const proxies = [
  ...compatibleOutbounds.filter(node => !['direct', 'block', 'dns'].includes(node.type)),
  ...compatibleEndpoints,
]

const filters = args.outbound === undefined ? [/.*/] : args.outbound.split('🕳')
  .filter(pattern => pattern.trim())
  .map(pattern => pattern.trim().split('🏷'))
  .filter(([group]) => regex(group).test(autoTag))
  .map(([, tag = '.*']) => regex(tag))
auto.outbounds = proxies.filter(node => filters.some(filter => filter.test(node.tag))).map(node => node.tag)
if (!auto.outbounds.length) {
  throw new Error('没有可用代理节点，已停止生成配置；请保留旧配置并检查组合订阅')
}

if (config.dns?.optimistic === true || config.dns?.optimistic?.enabled === true) {
  for (const node of compatibleOutbounds) {
    const server = node.server
    if (typeof server !== 'string' || !server || server.includes(':') || /^\d+(?:\.\d+){3}\.?$/.test(server) || node.detour) continue
    const resolver = node.domain_resolver ?? config.route?.default_domain_resolver
    const options = typeof resolver === 'string' ? { server: resolver } : resolver
    if (options?.server) node.domain_resolver = { ...options, disable_optimistic_cache: true }
  }
}

config.outbounds.push(...compatibleOutbounds)
config.endpoints = [...(config.endpoints ?? []), ...compatibleEndpoints]
$content = JSON.stringify(config, null, 2)

function regex(pattern) {
  return new RegExp(pattern.replace('ℹ️', ''), pattern.includes('ℹ️') ? 'i' : undefined)
}
