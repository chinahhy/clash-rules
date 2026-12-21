'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const templates = path.join(root, 'sing-box/config');
const script = fs.readFileSync(path.join(templates, 'template.js'), 'utf8');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const run = new AsyncFunction(
  '$arguments', '$content', '$files', 'ProxyUtils', 'produceArtifact', 'console',
  script + '\nreturn $content;',
);
const auto = '♻️ 自动选择';
const blocked = '无可用代理';
const socks = {
  type: 'socks', tag: '[SCWL] 日本 01', server: 'jp.fixture.invalid', server_port: 1080,
};
const pin = Buffer.alloc(32, 1).toString('base64');
const trojan = {
  type: 'trojan', tag: '[SCHOT] 美国 01', server: '192.0.2.10', server_port: 443,
  password: 'fixture', tls: { enabled: true, server_name: 'us.fixture.invalid' },
};
const endpoint = {
  type: 'wireguard', tag: '狮城端点', address: ['192.0.2.20/32'],
  private_key: Buffer.alloc(32, 2).toString('base64'),
  peers: [{ address: '192.0.2.21', port: 51820, public_key: pin, allowed_ips: ['0.0.0.0/0'] }],
};

async function generate(profile, outbounds, endpoints = [], args = {}) {
  const filename = path.join(templates, profile + '.json');
  const content = fs.readFileSync(filename, 'utf8');
  const expected = args.url
    ? {
        name: args.name, type: 'subscription', platform: 'sing-box',
        produceOpts: { 'include-unsupported-proxy': true },
        subscription: { name: args.name, url: args.url, source: 'remote' },
      }
    : {
        name: 'singbox', type: 'collection', platform: 'sing-box',
        produceOpts: { 'include-unsupported-proxy': undefined },
      };
  const produce = async request => {
    assert.deepEqual(request, expected);
    return JSON.stringify({ outbounds, endpoints });
  };
  return JSON.parse(await run(args, args.url ? undefined : content, [content], {}, produce, { log() {} }));
}

function validateReferences(config) {
  const nodes = [...config.outbounds, ...config.endpoints];
  const tags = new Set(nodes.map(node => node.tag));
  assert.equal(tags.size, nodes.length, 'outbound and endpoint tags must be unique');
  for (const group of config.outbounds.filter(node => ['selector', 'urltest'].includes(node.type))) {
    assert(group.outbounds.length, group.tag);
    assert.equal(new Set(group.outbounds).size, group.outbounds.length, group.tag);
    for (const tag of group.outbounds) assert(tags.has(tag), group.tag + ' -> ' + tag);
    if (group.default) assert(group.outbounds.includes(group.default), group.tag);
  }
}

function checkRules(singBox, config, compiledDir) {
  const ruleDir = path.join(root, 'sing-box/rules');
  const compiled = fs.readdirSync(compiledDir).filter(file => file.endsWith('.srs'));
  assert.equal(compiled.length, 11);
  for (const file of compiled) {
    assert(fs.readFileSync(path.join(compiledDir, file)).equals(fs.readFileSync(path.join(ruleDir, file))), file);
  }

  function matches(domain, tag) {
    const file = tag + '.srs';
    const filename = path.join(compiled.includes(file) ? compiledDir : ruleDir, file);
    const result = spawnSync(singBox, ['rule-set', 'match', '-f', 'binary', filename, domain], {
      encoding: 'utf8',
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, result.stderr);
    return /^match rules\.\[\d+\]:/m.test(result.stdout + result.stderr);
  }

  const route = config.route.rules
    .flatMap(rule => [].concat(rule.rule_set ?? []).map(tag => ({ tag, outbound: rule.outbound })));
  const cases = [
    ['hhan.club', 'pt_domain', '👹 PT'],
    ['tracker.hhanclub.net', 'pt_domain', '👹 PT'],
    ['dmhy.org', 'proxy_domain', '🫎 Proxy'],
    ['u2.dmhy.org', 'proxy_domain', '🫎 Proxy'],
  ];
  for (const [domain, tag, outbound] of cases) {
    const first = route.find(rule => matches(domain, rule.tag));
    assert.equal(first?.tag, tag, domain);
    assert.equal(first?.outbound, outbound, domain);
  }
  assert.equal(matches('notdmhy.org', 'proxy_domain'), false);
}

function writeFixture(directory, filename, config) {
  const isolated = structuredClone(config);
  // Keep the schema and TUN options, while redacting service paths and credentials.
  for (const service of isolated.services ?? []) {
    if (service.secret) service.secret = 'fixture';
    if (service.dashboard?.path) service.dashboard.path = 'dashboard';
  }
  if (isolated.experimental?.cache_file?.path) isolated.experimental.cache_file.path = 'fixture.db';
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, filename), JSON.stringify(isolated, null, 2) + '\n');
}

async function main() {
  const otherUS = { ...trojan, tag: '[OTHER] 美国 03' };
  const testInput = [
    socks,
    { ...trojan, tls: { ...trojan.tls, certificate_sha256: [], certificate_public_key_sha256: [pin] } },
    { ...trojan, tag: '[OTHER] 美国 02', tls: { ...trojan.tls, certificate_sha256: [pin] } },
    { ...socks, tag: '指纹节点的下游', detour: '[OTHER] 美国 02' },
    { type: 'direct', tag: '订阅内直连' },
    otherUS,
  ];
  const linux = await generate('linux', testInput, [endpoint]);
  const outbounds = new Map(linux.outbounds.map(node => [node.tag, node]));
  validateReferences(linux);
  assert.deepEqual(outbounds.get(auto).outbounds, [socks.tag, trojan.tag, otherUS.tag, endpoint.tag]);
  assert.deepEqual(outbounds.get('🇺🇲 美国节点').outbounds, [trojan.tag]);
  assert.deepEqual(outbounds.get('🇸🇬 狮城节点').outbounds, [endpoint.tag]);
  assert.deepEqual(outbounds.get('🇭🇰 香港节点').outbounds, [blocked]);
  assert.equal(outbounds.get(blocked).type, 'block');
  assert.equal(outbounds.has('COMPATIBLE'), false);
  assert.equal(outbounds.has('[OTHER] 美国 02'), false);
  assert.equal(outbounds.has('指纹节点的下游'), false);
  assert.equal(outbounds.get(trojan.tag).tls.certificate_sha256, undefined);
  assert.deepEqual(outbounds.get(trojan.tag).tls.certificate_public_key_sha256, [pin]);
  assert.equal(outbounds.get(trojan.tag).domain_resolver, undefined);
  assert.deepEqual(outbounds.get(socks.tag).domain_resolver, { server: 'ali', disable_optimistic_cache: true });
  const five = '⚡ 跨区优选';
  const six = '⚡ 六区优选';
  const byName = (c, name) => c.outbounds.find(o => o.tag === name);
  assert.equal(linux.services[0].listen, '127.0.0.1');
  assert.equal(linux.experimental.clash_api.external_controller, '127.0.0.1:9095');
  assert(!linux.services[0].secret && !linux.experimental.clash_api.secret);
  for (const [tag, interval, tolerance] of [[five, '30s', 30], [six, '60s', 10], [auto, '120s', 30]]) {
    const group = outbounds.get(tag);
    assert.equal(group.interval, interval);
    assert.equal(group.tolerance, tolerance);
    assert.equal(group.interrupt_exist_connections, false);
    assert.equal(group.idle_timeout, '30m');
  }
  for (const tag of [five, six]) {
    assert.deepEqual(outbounds.get(tag).outbounds, [socks.tag, endpoint.tag, trojan.tag]);
  }
  const plans = [
    [five, ['ChatGPT', 'Gemini', 'Grok', 'ClaudeCode', 'AI其它', 'TikTok']],
    [six, ['YouTube', 'Google', 'GitHub', 'Twitter', 'Telegram', 'CloudFlare', 'Instagram',
      'Slack', 'Docker', 'Whatsapp', 'Reddit', 'Discord', 'Facebook']],
  ];
  for (const [target, apps] of plans) {
    for (const label of apps) {
      const service = linux.outbounds.find(n => n.tag.endsWith(' ' + label));
      assert.equal(service.default, target, label);
      assert.equal(service.outbounds[0], target, label);
      assert(!service.outbounds.includes(auto));
      if (target === five) assert(!service.outbounds.includes('🇭🇰 香港节点'));
    }
  }
  const node = tag => ({ ...socks, tag });
  const mixed = await generate('linux', ['JP 01', '香港 02', '日本 HK 03', '尼日利亚', '台湾 日本 04', '[OTHER] US 02'].map(node));
  validateReferences(mixed);
  assert.deepEqual(byName(mixed, five).outbounds, ['JP 01', '台湾 日本 04']);
  assert.deepEqual(byName(mixed, six).outbounds, ['JP 01', '台湾 日本 04', '香港 02', '日本 HK 03']);
  assert.equal(byName(mixed, auto).outbounds.length, 6);
  for (const tag of ['香港 01', '法国 02']) {
    const only = await generate('linux', [node(tag)]);
    validateReferences(only);
    assert.deepEqual(byName(only, five).outbounds, [blocked]);
    assert.deepEqual(byName(only, six).outbounds, [tag.includes('香港') ? tag : blocked]);
    assert.deepEqual(byName(only, auto).outbounds, [tag]);
  }
  assert.equal(outbounds.get('👹 PT').default, '直连');
  assert.deepEqual(outbounds.get('👹 PT').outbounds, ['直连']);
  assert.equal(outbounds.get('🫎 Proxy').default, auto);
  assert.equal(outbounds.get('DNS出站').default, auto);
  assert.deepEqual(linux.dns.servers.map(server => server.tag), ['ali', 'google', 'fakeip']);
  assert.equal(linux.dns.servers.find(server => server.tag === 'google').detour, 'DNS出站');
  assert.equal(linux.dns.rules[0].rule_set, 'reject_domain');
  assert.deepEqual(linux.dns.rules[1], { rule_set: 'pt_domain', query_type: ['HTTPS', 'SVCB'], server: 'ali' });
  assert.equal(linux.dns.rules[2].action, 'reject');
  const bingRule = linux.dns.rules.findIndex(rule => rule.domain?.includes('www.bing.com'));
  assert.deepEqual(linux.dns.rules[bingRule], {
    domain: ['www.bing.com', 'cn.bing.com'], query_type: ['A', 'AAAA'], server: 'ali',
  });
  assert(linux.dns.rules.findIndex(rule => rule.clash_mode === 'Global') < bingRule);
  assert(bingRule < linux.dns.rules.findIndex(rule => rule.action === 'evaluate'));
  assert.deepEqual(linux.route.rules.filter(rule => rule.action === 'resolve'), [
    { network: 'icmp', action: 'resolve' }, { action: 'resolve' },
  ]);
  const tun = linux.inbounds.find(inbound => inbound.type === 'tun');
  assert.equal(tun.auto_redirect, true);
  assert.equal(tun.dns_mode, 'hijack');
  assert.equal(linux.ntp?.enabled, false);

  const partial = await generate('linux', [socks], [], {
    type: '订阅', name: 'fixture', url: 'https://subscription.fixture.invalid', includeUnsupportedProxy: true,
  });
  validateReferences(partial);
  assert.deepEqual(partial.outbounds.find(node => node.tag === auto).outbounds, [socks.tag]);
  assert.equal(partial.outbounds.filter(node => node.tag === blocked).length, 1);
  await assert.rejects(generate('linux', []), /没有可用代理节点/);
  await assert.rejects(generate('linux', testInput.slice(2, -1)), /没有可用代理节点/);
  await assert.rejects(generate('linux', [socks], [], { outbound: '🕳^不匹配$🏷.*' }), /自动选择组无匹配节点/);
  await assert.rejects(generate('linux', [{ ...socks, tag: blocked }]), /占用了拒绝出站标签/);

  for (const profile of ['iphone', 'windows']) {
    const phone = profile === 'iphone';
    const hk = node('香港 01');
    const other = await generate(profile, [socks, hk, trojan, otherUS], [endpoint]);
    validateReferences(other);
    assert.deepEqual(byName(other, auto).outbounds, [socks.tag, hk.tag, trojan.tag, otherUS.tag, endpoint.tag]);
    assert.deepEqual(byName(other, five).outbounds, [socks.tag, endpoint.tag, trojan.tag]);
    assert.deepEqual(byName(other, six).outbounds, [socks.tag, endpoint.tag, trojan.tag, hk.tag]);
    for (const [target, apps] of plans) {
      for (const label of apps) {
        const service = other.outbounds.find(o => o.tag.endsWith(' ' + label));
        assert.equal(service.default, target, label);
        assert.equal(service.outbounds[0], target, label);
        assert(!service.outbounds.includes(auto));
        assert.equal(service.outbounds.includes('🇭🇰 香港节点'), target === six);
      }
    }
    for (const o of other.outbounds.filter(o => o.type === 'urltest' && o.tag !== '延迟辅助')) {
      const timers = phone ? ['180s', '300s', '600s'] : ['30s', '60s', '120s'];
      const index = o.tag === five ? 0 : o.tag === auto ? 2 : 1;
      assert.equal(o.interval, timers[index]);
      assert.equal(o.tolerance, (phone ? [40, 50, 80] : [30, 10, 30])[index]);
      assert.equal(o.interrupt_exist_connections, false);
    }
    const hkOnly = await generate(profile, [hk]);
    validateReferences(hkOnly);
    assert.deepEqual(byName(hkOnly, five).outbounds, [blocked]);
    assert.deepEqual(byName(hkOnly, six).outbounds, [hk.tag]);
    assert.equal(byName(other, '👹 PT').default, phone ? '直连' : '🇭🇰 香港节点');
    const inbound = other.inbounds.find(o => o.type === 'tun');
    assert(phone ? inbound.platform.http_proxy.enabled : inbound.strict_route);
  }

  const [directory, singBox, compiledDir] = process.argv.slice(2);
  if (singBox && compiledDir) checkRules(singBox, linux, compiledDir);
  if (directory) {
    writeFixture(directory, 'linux-generated.json', linux);
    writeFixture(directory, 'linux-partial.json', partial);
  }
  console.log('PASS: Sub-Store generation, PT and DNS defaults, region gaps, empty feeds and TLS compatibility');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
