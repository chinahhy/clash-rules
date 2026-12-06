# 订阅配置测试

本轮候选位于 `codex/substore-profile-review`。先在 Sub-Store 中复制要试用的文件，保留原文件与已知可用的客户端配置。只将候选导入指定测试客户端。规则发布任务仍由 `main` 运行。

## Sub-Store 候选链接

在「远程文件」填写基础 JSON，在「脚本操作」填写 JS。成对替换，保留用户原有的 `gh-proxy.com` 路径和 `#noCache`。

### singbox-download

```text
https://gh-proxy.com/https://raw.githubusercontent.com/chinahhy/clash-rules/refs/heads/codex/substore-profile-review/sing-box/config/linux_download.json#noCache
https://gh-proxy.com/https://raw.githubusercontent.com/chinahhy/clash-rules/refs/heads/codex/substore-profile-review/sing-box/config/template_download.js#noCache
```

- 默认组合是 `singbox_download`。`singbox2` 是旧脚本默认值，曾明确更名。若测试文件实际只维护了 `singbox2`，可在支持传参的 Sub-Store 版本将候选脚本链接尾部改为 `#noCache&name=singbox2`。先确认生成的节点名称确实对应目标组合。若客户端脚本操作忽略参数，在测试副本中使用本地脚本，把默认 `name` 改为已确认的组合。
- 只保留「🚀 自动优选」代理组。Telegram、YouTube/Googlevideo、X/Twimg 及下载回调走代理。规则模式保留局域网和国内规则的显式直连，不以直连补位。继续拒绝经嗅探识别的 QUIC，使用兼容的 TCP 下载客户端核对。
- Linux TUN 保留透明接管并直接声明 DNS 劫持。混合口改为 `127.0.0.1:6666`，缓存使用独立的 `download-cache.db`，候选去掉原模板的面板和管理 API。若现有下载器从另一台机器访问混合端口，先在测试环境核对接入方式；切这个候选会改变该接入。
- 先检查生成配置只有一个测速组且非空，再分别完成 Telegram、YouTube 和 X 的实际下载。用长文件确认测速切换期间已有入站连接表现，新连接在节点失效时切换或失败。空组合应在生成阶段报错。

### singbox-iphone 独立候选（iOS）

远程 JSON 和脚本必须成对使用。默认组合仍为 singbox，保留原文件作回退。

```text
https://gh-proxy.com/https://raw.githubusercontent.com/chinahhy/clash-rules/refs/heads/codex/singbox-iphone/sing-box/config/iphone.json#noCache
https://gh-proxy.com/https://raw.githubusercontent.com/chinahhy/clash-rules/refs/heads/codex/singbox-iphone/sing-box/config/template_iphone.js#noCache
```

- 全局 600s、地区和 AI 900s；空闲 10m/20m，100ms 容差，不主动断开旧连接。保留原业务组，删除独立直连测速辅助组。
- DNS 保留 ali、google、fakeip；Google DoH 默认使用全局自动组，PT 用国内 DNS，Apple 推送在规则模式下显式直连。继续使用现有 DNS 分流、IPv4 优先及 iOS TUN/回环混合代理。
- AI 自动池从 US/SG/JP/TW/UK 地区组收集节点，排除香港组成员（按订阅名称识别，并非真实出口地域检测）；美国组保留 SCHOT/SCWL 来源限制。空池拒绝，不降级到直连或全局自动。GiffGaff 仅英国，PT 仅直连。
- 脚本拒绝重复/冲突标签，剔除 1.14 不支持的整证书指纹及依赖缺失节点，不删实际证书指纹值；保留公钥指纹。空订阅停止生成。
- CI 使用 1.14.7 Linux 核心构造配置，覆盖全地区及仅香港候选和 Linux/Windows 等回归。iPhone 实际核心版本未知，VPN 启动、蜂窝/Wi-Fi 切换、DNS、推送和实际耗电须手机实测。失败切回原 singbox-iphone，不修改生产模板。

### singbox-test

```text
https://gh-proxy.com/https://raw.githubusercontent.com/chinahhy/clash-rules/refs/heads/codex/substore-profile-review/test/config/test.json#noCache
https://gh-proxy.com/https://raw.githubusercontent.com/chinahhy/clash-rules/refs/heads/codex/substore-profile-review/test/config/test.js#noCache
```

- 旧 `sing-box/config/test.*` 路径已失效。上面是隔离候选配对，默认只读测试组合 `sbtest`，仅监听 `127.0.0.1:16666`。它不接管系统代理、TUN、API 或持久缓存。流量需由测试客户端显式指向这个混合端口。
- 拒绝规则固定到 `f25103c` 的 `test/rules/` 快照。初次加载规则的 HTTP 客户端与节点地址解析保留独立的直连引导。用于验证节点和代理链，生产透明网关另做验收。
- [旧提交中的历史测试 JSON](https://github.com/chinahhy/clash-rules/blob/f25103c79471bc4d1db3f2a788dded0c9bb5fe9b/test/config/test.json) 仍含 TUN、LAN 监听和 API。已有 `test/config/linux.json` 与 `test/config/template.js` 是另一套历史回归输入。

### Mihomo 下载用

```text
https://gh-proxy.com/https://raw.githubusercontent.com/chinahhy/clash-rules/refs/heads/codex/substore-profile-review/mihomo/config/overwrite_download.yaml#noCache
```

在「下载用」文件的测试副本中选择原 `下载用` 组合，只替换 YAML 覆写。检查生成结果含该组合的 `proxies`、单个测速组和结尾代理规则。使用本机 `127.0.0.1:17890` 完成三个视频服务的下载测试。候选使用明确定义的节点 DNS 引导，目标 DNS 走代理，未启用 TUN 与控制端口。空组应选择 `REJECT`。高速稳定和全家福继续使用共享覆写。共享模板的日本组每 60 秒测试，其余地区组每 300 秒，默认持续测试；模板仍开启 TUN 和 LAN 监听，FakeIP 黑名单含通配 `*`。这些是仓库模板的值，客户端最终生效值以各自生成配置为准。

## 离线复现

```sh
python3 sing-box/规则自动更新/检查配置.py
node test/config/check-template.cjs
node test/config/check-profiles.cjs "$CONFIGS"
for profile in download test iphone windows; do
  "$CORE" check -D "$CONFIGS" -c "$CONFIGS/$profile.json"
done
ruby test/config/check-mihomo.rb "$MIHOMO" "$MIHOMO_CONFIGS"
```

`CORE` 使用 sing-box 1.14.7，`MIHOMO` 使用 Mihomo 1.19.34，两个输出目录使用空的临时目录。仅用合成节点和仓库规则。第三方规则在离线检查中以保留地址替代，真实远程下载、TLS 握手与下载性能需终端验收。macOS 只在生成副本中关闭 Linux 专用 `auto_redirect`。Mihomo 测试会短暂启动一个本机回环控制器以确认实际组成员，以及空订阅和节点全部被筛掉时均选择 `REJECT`。

恢复时在测试客户端选回原订阅，停止候选进程，保留原基础文件、脚本及组合的配对。

## Linux 生产回归

Linux 生产模板和共享脚本保持在 `f25103c` 已验证行为，规则文件随 `main` 自动更新。以下命令复编译本仓库维护的 11 个 SRS，核对与当前版本的字节一致，并检查 U2、PT、DNS 和空地区组的策略。

```sh
python3 sing-box/规则自动更新/生成规则.py --sing-box "$COMPILER" --output "$SRS"
node test/config/check-linux-candidate.cjs "$CONFIGS" "$CORE" "$SRS"
"$CORE" check -D "$CONFIGS" -c "$CONFIGS/linux-generated.json"
"$CORE" check -D "$CONFIGS" -c "$CONFIGS/linux-partial.json"
```

`COMPILER` 使用 1.14.3，`CORE` 使用 1.14.7。Linux CI 对两份配置保留 `auto_redirect`。此前的 Linux 审查已归档在 [基线测试说明](https://github.com/chinahhy/clash-rules/blob/f25103c79471bc4d1db3f2a788dded0c9bb5fe9b/test/README.md)。
