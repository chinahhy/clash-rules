# Tests

## Relocated test templates

`config/test.json` and `config/test.js` were moved from `sing-box/config/` without changing configuration or script behavior. Their raw URLs are now:

- https://raw.githubusercontent.com/chinahhy/clash-rules/main/test/config/test.json
- https://raw.githubusercontent.com/chinahhy/clash-rules/main/test/config/test.js

Update any Sub-Store references to the old URLs manually. These are existing test templates, **not** the isolated configuration below: `test.json` retains its original TUN, listeners, API and rule sources. Moving files does not deploy or refresh any device configuration.

## Isolated test

Baseline: chinahhy/clash-rules main commit ebf23c49f7654c59f041d778f6a886430e3bc379. Config is derived from sing-box/config/linux.json and template.js; rules are copied from the same commit. Automatic selection accepts the same six regions without the numeric suffix constraint. Other routing remains unchanged. The API service and Clash API were removed, including their existing secrets; Clash API interactions are unavailable. TUN is removed, mixed listens only on 127.0.0.1:16666, and persistent cache is disabled. This is not equivalent to production: the bypass action is retained but auto_redirect is absent, so its behavior and compatibility must be checked with the actual sing-box version. This is not a transparent gateway test. Recheck port availability immediately before starting and prepare a rollback plan.

Own rule URLs temporarily target main/test/rules and do not exist until uploaded; main is mutable. Pin and verify a commit before actual testing. Third-party rules still follow their original upstreams and are not isolated snapshots. Keep subscriptions and credentials out of this repository. Not deployed to any device.

Run `node test/config/check-template.cjs` from the repository root to execute offline tests with fictional direct nodes; use `--emit` to print a generated JSON config for further checks. The emitted config uses reserved test addresses and cannot establish actual node connectivity.

## Linux sing-box 1.14.7 candidate

The review branch was based on main at `3f8928b055b648157820f37a75bd5e7cecea0b1d`.
It changes the Linux profile and the shared Sub-Store generator on that branch.
Use the profile and generator from the same commit for review. The existing test
files remain independent inputs:

- `test/config/linux.json` uses loopback mixed port 16666, omits TUN and the
  API/cache sections, and references `test/rules/` for repository-owned rules.
  Fifteen binary sets differ from the comparison baseline. Its older generator
  has broader US membership and lacks the proxy-hostname optimistic-cache
  exception.
- `test/config/test.json` and `test/config/test.js` are the older relocated pair.
  That profile has TUN and services. Both historical pairs use 300s auto tests
  and enable embedded NTP. Main's Linux profile used 180s and disabled NTP.

The candidate preserves the two route reject stages around sniffing and the
separate ICMP resolve. The remaining catch-all resolve still runs immediately
before the China IP rule. Ali and FakeIP keep their roles. Google DoH selects
the automatic proxy group by default. The Linux PT selector only offers direct.
The existing `proxy_domain` set routes `u2.dmhy.org` to Proxy. sing-box restores
a cached valid DNS outbound choice before checking the configured default.
The Linux TUN retains DNS hijacking. In rule mode, its internal DNS resolves
the A and AAAA queries for `www.bing.com` and `cn.bing.com` via Ali DoH.

The shared generator keeps empty regional groups visible and blocks them.
An empty subscription or empty automatic group aborts generation. The script
skips nodes that require whole-certificate pins unavailable in 1.14, including
nodes that depend on them through detour. Public-key pins remain in place.
Other profiles that use the shared script receive these generator safeguards.
The separate download generator and the historical test generators have their
own fallback logic.

To reproduce, pass verified sing-box 1.14.3 and 1.14.7 binaries:

```sh
python3 sing-box/规则自动更新/检查配置.py
python3 sing-box/规则自动更新/生成规则.py --sing-box "$COMPILER" --output "$SRS"
node test/config/check-template.cjs
node test/config/check-linux-candidate.cjs "$CONFIGS" "$CORE" "$SRS"
"$CORE" check -D "$CONFIGS" -c "$CONFIGS/linux-generated.json"
"$CORE" check -D "$CONFIGS" -c "$CONFIGS/linux-partial.json"
```

Use empty scratch directories for `SRS` and `CONFIGS`. The generator compiles
the 11 repository-owned inputs with the existing CI compiler. The check
compares the binaries to the committed sets and verifies the U2 and PT domain
matches in route order. The Sub-Store harness exercises the file script with
fictional artifacts, including missing regions and incompatible TLS pins.
The Linux checks keep `auto_redirect`; on macOS, turn that flag off only in the
generated copies. Core checks construct the configs without starting sing-box.
The candidate workflow runs only on non-main branch pushes and has read-only
repository permissions.

While the change is branch-only, rollback is leaving the branch unapplied.
If the change is later promoted, keep the prior template/script revision and the
last known-good generated profile together. Revert the candidate commit and
restore the prior pair before regenerating. If a device has already switched,
validate the saved profile and restore it using the existing MomoPilot rollback
flow. Live resolution, node failover and TUN traffic require device acceptance
after approval.
