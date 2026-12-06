'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const auto = '🚀 自动优选';
const sharedAuto = '♻️ 自动选择';
const pin = Buffer.alloc(32, 4).toString('base64');
const socks = { type: 'socks', tag: '[SCWL] 日本 01', server: 'jp.fixture.invalid', server_port: 1080 };
const trojan = {
  type: 'trojan', tag: '[SCHOT] 美国 02', server: '192.0.2.20', server_port: 443,
  password: 'fixture', tls: { enabled: true, server_name: 'us.fixture.invalid', certificate_public_key_sha256: [pin] },
};
const pinned = {
  ...trojan, tag: '整证书指纹',
  tls: { ...trojan.tls, certificate_sha256: [pin] },
};
const downstream = { ...socks, tag: '指纹链 1', detour: pinned.tag };
const chained = { ...socks, tag: '指纹链 2', detour: downstream.tag };
const direct = { type: 'direct', tag: '订阅内直连' };
const missing = { ...socks, tag: '缺失前置节点', detour: '不存在' };
const endpoint = {
  type: 'wireguard', tag: '狮城端点', address: ['192.0.2.30/32'],
  private_key: Buffer.alloc(32, 2).toString('base64'),
  peers: [{ address: '192.0.2.31', port: 51820, public_key: pin, allowed_ips: ['0.0.0.0/0'] }],
};

async function generate(directory, profile, script, expectedName, outbounds, endpoints = [], args = {}) {
  const base = fs.readFileSync(path.join(root, directory, profile + '.json'), 'utf8');
  const source = fs.readFileSync(path.join(root, directory, script + '.js'), 'utf8');
  const run = new AsyncFunction(
    '$arguments', '$content', '$files', 'ProxyUtils', 'produceArtifact', 'console', source + '\nreturn $content;',
  );
  return JSON.parse(await run(args, undefined, [base], {}, async request => {
    assert.equal(request.name, expectedName);
    assert.equal(request.type, 'collection');
    assert.equal(request.platform, 'sing-box');
    return JSON.stringify({ outbounds, endpoints });
  }, { log() {} }));
}

function group(config, tag) {
  const result = config.outbounds.find(node => node.tag === tag);
  assert(result, tag);
  return result;
}

function localFixture(config, profile) {
  const result = structuredClone(config);
  result.route.rule_set = result.route.rule_set.flatMap(provider => {
    if (provider.url.includes('/clash-rules/')) {
      const local = provider.url.includes('/test/rules/') ? 'test/rules' : 'sing-box/rules';
      const extension = provider.format === 'source' ? 'json' : 'srs';
      return [{
        tag: provider.tag, type: 'local', format: provider.format,
        path: path.join(root, local, '{tag}.' + extension),
      }];
    }
    // Replace external aliases with stubs so the whole configuration can be
    // checked offline, while keeping the actual repository rule files above.
    return [].concat(provider.tag).map(tag => ({
      tag, type: 'inline', rules: [{ domain: ['external.fixture.invalid'] }],
    }));
  });
  if (process.platform !== 'linux') {
    for (const inbound of result.inbounds) {
      if (inbound.auto_redirect) inbound.auto_redirect = false;
    }
  }
  if (profile === 'windows') {
    // The CLI check runs on Linux/macOS, with no Windows service installation.
    if (result.experimental?.cache_file?.path) result.experimental.cache_file.path = 'windows-fixture.db';
    for (const service of result.services ?? []) {
      if (service.secret) service.secret = 'fixture';
      if (service.dashboard?.path) service.dashboard.path = 'windows-dashboard';
    }
  }
  return result;
}

async function main() {
  const download = (nodes, endpoints = [], args = {}) =>
    generate('sing-box/config', 'linux_download', 'template_download', args.name ?? 'singbox_download', nodes, endpoints, args);
  const isolated = (nodes, endpoints = [], args = {}) =>
    generate('test/config', 'test', 'test', args.name ?? 'sbtest', nodes, endpoints, args);
  const input = [socks, trojan, chained, downstream, pinned, direct, missing];
  const dl = await download(input, [endpoint]);
  const test = await isolated(input, [endpoint]);
  for (const pair of [dl, test]) {
    assert.deepEqual(group(pair, auto).outbounds, [socks.tag, trojan.tag, endpoint.tag]);
    assert.deepEqual(group(pair, trojan.tag).tls, trojan.tls);
    for (const node of [pinned, downstream, chained, missing]) {
      assert(!pair.outbounds.some(item => item.tag === node.tag), node.tag);
    }
    assert.equal(pair.route.final, auto);
    assert(!pair.services);
  }
  for (const candidate of [download, isolated]) {
    await assert.rejects(candidate([]), /没有可用代理节点/);
    await assert.rejects(candidate([direct]), /没有可用代理节点/);
    await assert.rejects(candidate([pinned, downstream]), /没有可用代理节点/);
    await assert.rejects(candidate([socks, { ...socks }]), /重复标签/);
  }
  assert.deepEqual(group(dl, socks.tag).domain_resolver, { server: 'ali', disable_optimistic_cache: true });
  assert.equal(group(dl, auto).interrupt_exist_connections, false);
  assert.equal(dl.inbounds.find(inbound => inbound.type === 'tun').dns_mode, 'hijack');
  assert.equal(dl.experimental.cache_file.path, 'download-cache.db');
  assert.equal(dl.inbounds.find(inbound => inbound.type === 'mixed').listen, '127.0.0.1');
  assert.deepEqual(dl.outbounds.filter(node => ['urltest', 'selector'].includes(node.type)).map(node => node.tag), [auto]);
  for (const [rules, key, value] of [[dl.route.rules, 'outbound', auto], [dl.dns.rules, 'server', 'google']]) {
    const media = rules.findIndex(rule => rule.rules?.some(subrule => subrule.domain_suffix?.includes('googlevideo.com')));
    assert(media >= 0 && media < rules.findIndex(rule => [].concat(rule.rule_set ?? []).includes('cn_domain')));
    assert.equal(rules[media][key], value);
    for (const suffix of ['twimg.com', 'x.com', 't.me', 'telegram-cdn.org']) {
      assert(rules[media].rules.some(rule => rule.domain_suffix?.includes(suffix)), suffix);
    }
  }
  const alias = await download([socks], [], { name: 'singbox2', outbound: '🕳🚀 自动优选🏷日本' });
  assert.deepEqual(group(alias, auto).outbounds, [socks.tag]);
  await assert.rejects(download([socks], [], { outbound: '🕳🚀 自动优选🏷英国' }), /没有可用代理节点/);
  assert.deepEqual(test.inbounds, [{ tag: 'mixed-in', type: 'mixed', listen: '127.0.0.1', listen_port: 16666 }]);
  assert.equal(test.experimental, undefined);
  assert(test.route.rule_set.every(rule => /\/[0-9a-f]{40}\/test\/rules\//.test(rule.url)));
  await assert.rejects(
    generate('test/config', 'linux', 'test', 'sbtest', [socks]),
    /隔离模板/,
  );

  const iphone = await generate('sing-box/config', 'iphone', 'template', 'singbox', [socks]);
  assert.deepEqual(group(iphone, '🇭🇰 香港节点').outbounds, ['无可用代理']);
  assert.equal(group(iphone, '📹 YouTube').default, sharedAuto);
  assert.equal(group(iphone, '🫆 ChatGPT').default, sharedAuto);
  assert.equal(group(iphone, '👹 PT').default, '直连');
  for (const item of iphone.outbounds.filter(node => node.type === 'urltest' && node.tag !== '延迟辅助')) {
    assert.equal(item.idle_timeout, '10m');
    assert.equal(item.interrupt_exist_connections, false);
  }
  const windows = await generate('sing-box/config', 'windows', 'template', 'singbox', [socks]);
  assert.deepEqual(group(windows, sharedAuto).outbounds, [socks.tag]);

  const directory = process.argv[2];
  if (directory) {
    fs.mkdirSync(directory, { recursive: true });
    for (const [profile, config] of Object.entries({ download: dl, test, iphone, windows })) {
      fs.writeFileSync(path.join(directory, profile + '.json'), JSON.stringify(localFixture(config, profile), null, 2));
    }
  }
  console.log('PASS: download, isolated test, iPhone and Windows generation and policy checks');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
