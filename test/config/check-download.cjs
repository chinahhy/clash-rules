'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..', 'sing-box/config');
const config = JSON.parse(fs.readFileSync(path.join(root, 'linux_download.json'), 'utf8'));
const script = fs.readFileSync(path.join(root, 'template_download.js'), 'utf8');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const run = new AsyncFunction('$arguments', '$content', '$files', 'ProxyUtils', 'produceArtifact', 'console', script + '\nreturn $content;');
const auto = '🚀 自动优选';
const expected = {
  url: 'https://clients1.google.com/generate_204',
  interval: '2m',
  tolerance: 50,
  idle_timeout: '10m',
  interrupt_exist_connections: false,
};
const nodes = [1, 2].flatMap(account => ['香港', '美国'].flatMap(region =>
  Array.from({length: 4}, (_, index) => ({
    type: 'socks', tag: '一元机场' + (account === 2 ? '2' : '') + region + String((account - 1) * 4 + index + 1).padStart(2, '0'),
    server: '192.0.2.' + (index + 10), server_port: 1080,
  }))));
function policy(group) {
  assert.equal(group.type, 'urltest');
  for (const [key, value] of Object.entries(expected)) assert.equal(group[key], value, key);
}
async function generate(template, outbounds) {
  return JSON.parse(await run({}, JSON.stringify(template), [], {}, async request => {
    assert.equal(request.name, 'singbox_download');
    assert.equal(request.type, 'collection');
    assert.equal(request.platform, 'sing-box');
    return JSON.stringify({outbounds, endpoints: []});
  }, {log() {}}));
}
async function main() {
  policy(config.outbounds.find(o => o.tag === auto));
  const stale = structuredClone(config);
  Object.assign(stale.outbounds.find(o => o.tag === auto), {interval: '300s', tolerance: 100});
  delete stale.outbounds[0].idle_timeout;
  const full = await generate(stale, nodes);
  const partial = await generate(config, nodes.slice(0, 8));
  for (const [candidate, input] of [[full, nodes], [partial, nodes.slice(0, 8)]]) {
    const group = candidate.outbounds.find(o => o.tag === auto);
    policy(group);
    assert.deepEqual(group.outbounds, input.map(n => n.tag));
    assert.equal(new Set(candidate.outbounds.map(n => n.tag)).size, candidate.outbounds.length);
    assert.deepEqual(candidate.outbounds.filter(n => n.type !== 'urltest' && n.type !== 'direct'), input);
    for (const key of ['dns', 'route', 'inbounds', 'experimental', 'services', 'ntp', 'certificate', 'log', 'http_clients']) {
      assert.deepEqual(candidate[key], config[key], key);
    }
  }
  await assert.rejects(generate(config, []), /没有可用节点/);
  const incompatible = {type: 'trojan', tag: 'pin', server: '192.0.2.100', server_port: 443, password: 'fixture', tls: {enabled: true, certificate_sha256: [Buffer.alloc(32, 1).toString('base64')]}};
  await assert.rejects(generate(config, [incompatible]), /整证书指纹/);
  const filtered = await generate(config, [...nodes, incompatible]);
  assert.deepEqual(filtered.outbounds.find(o => o.tag === auto).outbounds, nodes.map(n => n.tag));
  if (process.argv[2]) {
    const dir = process.argv[2];
    fs.mkdirSync(dir, {recursive: true});
    for (const [name, candidate] of [['download-generated.json', full], ['download-partial.json', partial]]) {
      const isolated = structuredClone(candidate);
      for (const service of isolated.services ?? []) {
        if (service.secret) service.secret = 'fixture';
        if (service.dashboard?.path) service.dashboard.path = 'dashboard';
      }
      if (isolated.experimental?.cache_file) isolated.experimental.cache_file.path = 'download-fixture.db';
      if (isolated.experimental?.clash_api) isolated.experimental.clash_api.secret = 'fixture';
      fs.writeFileSync(path.join(dir, name), JSON.stringify(isolated, null, 2) + '\n');
    }
  }
  console.log('PASS: download policy, 16/8 nodes, stale template, empty feed, TLS pins and unchanged unrelated settings');
}
main().catch(error => {console.error(error.message); process.exitCode = 1;});
