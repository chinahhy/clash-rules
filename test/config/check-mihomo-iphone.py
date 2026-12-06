import pathlib, sys, yaml, copy, subprocess
root=pathlib.Path(sys.argv[1]).resolve()
core=pathlib.Path(sys.argv[2]).resolve()
src=yaml.safe_load(pathlib.Path('mihomo/config/iphone.yaml').read_text())
old=yaml.safe_load(pathlib.Path('mihomo/config/overwrite.yaml').read_text())
assert 'proxies' not in src and 'proxy-providers' not in src
assert src['allow-lan'] is False and 'tun' not in src and 'external-controller' not in src
assert '*' not in src['dns']['fake-ip-filter']
assert {k:v['url'] for k,v in src['rule-providers'].items()}=={k:v['url'] for k,v in old['rule-providers'].items()}
groups={g['name']:g for g in src['proxy-groups']}
assert len(groups)==len(src['proxy-groups'])
for g in groups.values():
    for p in g.get('proxies',[]):
        assert p in groups or p=='DIRECT', (g['name'],p)
    if g['type']=='url-test':
        assert g['lazy'] and g['interval']>=600 and g['empty-fallback']=='REJECT'
for rule in src['rules']:
    parts=rule.split(',')
    if parts[0]=='RULE-SET': assert parts[1] in src['rule-providers'], rule
    assert (parts[1] if parts[0]=='MATCH' else parts[2]) in groups.keys()|{'DIRECT','REJECT'},rule
assert src['rules'][-1]=='MATCH,🐟 漏网之鱼'
for case, labels in [('full',['香港 01','台湾 01','日本 01','新加坡 01','美国 01','英国 01']),('hk-only',['香港 01'])]:
    work=root/case
    work.mkdir(parents=True,exist_ok=True)
    c=copy.deepcopy(src)
    c['proxies']=[{'name':n,'type':'socks5','server':'192.0.2.1','port':1080,'udp':True} for n in labels]
    # Local fixtures exercise Mihomo parsing without network, secrets, or real provider contents.
    for k,v in list(c['rule-providers'].items()):
        filename=k+'.txt'
        behavior=v['behavior']
        fixture={'domain':'+.fixture.invalid\n','ipcidr':'192.0.2.0/24\n','classical':'DOMAIN,fixture.invalid\n'}[behavior]
        (work/filename).write_text(fixture)
        c['rule-providers'][k]={'type':'file','behavior':behavior,'format':'text','path':'./'+filename}
    p=work/'config.yaml'
    p.write_text(yaml.safe_dump(c,allow_unicode=True,sort_keys=False))
    subprocess.run([str(core),'-t','-d',str(work),'-f',str(p)],check=True,timeout=60)
print('Static invariants and real core config checks passed; no real nodes or iOS testing.')
