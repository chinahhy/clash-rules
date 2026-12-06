// singbox-test 的隔离脚本入口。默认读取专用组合订阅 sbtest。
const autoTag = '🚀 自动优选'
const { name = 'sbtest' } = $arguments ?? {}
const config = (ProxyUtils.JSON5 || JSON).parse($content ?? $files[0])
const inbound = config.inbounds?.[0]
const auto = config.outbounds?.find(node => node.tag === autoTag)
if (config.inbounds?.length !== 1 || inbound.type !== 'mixed' ||
    inbound.listen !== '127.0.0.1' || inbound.listen_port !== 16666 ||
    inbound.set_system_proxy || config.services || config.experimental ||
    auto?.type !== 'urltest' || auto.outbounds?.length !== 0 || config.route?.final !== autoTag) {
  throw new Error('请使用 test/config/test.json 隔离模板')
}

const { outbounds = [], endpoints = [] } = JSON.parse(await produceArtifact({
  name, type: 'collection', platform: 'sing-box',
}))

const candidates = [...outbounds, ...endpoints]
const tags = new Set(config.outbounds.map(node => node.tag))
const unsupported = new Set()
for (const node of candidates) {
  if (!node.tag || tags.has(node.tag)) throw new Error('测试订阅包含空标签或重复标签')
  tags.add(node.tag)
  const pin = node.tls?.certificate_sha256
  if (pin == null || pin === '' || (Array.isArray(pin) && pin.length === 0)) {
    if (node.tls) delete node.tls.certificate_sha256
  } else {
    unsupported.add(node.tag)
  }
}
for (const node of outbounds) {
  if (['direct', 'block', 'dns', 'selector', 'urltest'].includes(node.type)) unsupported.add(node.tag)
}

let previousSize
do {
  previousSize = unsupported.size
  for (const node of candidates) {
    if (node.detour && (!tags.has(node.detour) || unsupported.has(node.detour) || config.outbounds.some(outbound => outbound.tag === node.detour))) {
      unsupported.add(node.tag)
    }
  }
} while (unsupported.size !== previousSize)

const compatibleOutbounds = outbounds.filter(node => !unsupported.has(node.tag))
const compatibleEndpoints = endpoints.filter(node => !unsupported.has(node.tag))
auto.outbounds = [...compatibleOutbounds, ...compatibleEndpoints].map(node => node.tag)
if (!auto.outbounds.length) throw new Error('测试组合没有可用代理节点，已停止生成配置')

config.outbounds.push(...compatibleOutbounds)
config.endpoints = compatibleEndpoints
$content = JSON.stringify(config, null, 2)
