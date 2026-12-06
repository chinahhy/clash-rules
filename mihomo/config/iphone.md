# ClashMi iOS 专用覆写（v0.1 候选）

使用 Sub-Store 新建一个 mihomo 配置，名称 mihomo-iphone，来源组合订阅 singbox_all。文件操作 → 脚本操作 → 远程链接指向 mihomo/config/iphone.yaml；启用、关闭缓存，保持 TLS 证书校验。不要直接在 ClashMi 导入此覆写文件：复制 Sub-Store 生成的完整订阅链接，预览应存在非空 proxies。

与全家福独立。保留原规则源，合并低频业务组；ChatGPT/Gemini/AI、YouTube、Telegram、Twitter、Microsoft、Apple、GiffGaff、PT 独立。地区与全部节点仍可选；地区空组 REJECT；AI 默认美国，未加入香港及全局自动组。Steam、Speedtest、PT 默认直连；与旧版相比 Steam、Speedtest 不再提供独立手动选择。

自动测速 600 秒、地区 900 秒，lazy true，100ms 容差。仅为降低周期探测的配置目标，不代表已实测续航或每组一定停止探测。未知流量默认代理，无 DIRECT 自动降级。IPv6 保持旧配置的 false（不保证 iOS 系统层不泄漏）。国内及 Apple CN 真实 DNS、其他域名按 Fake-IP 与代理 DoH 处理；节点解析使用直连国内 DoH，启动时仍需要本地解析 DNS 服务域名。局域网 IP 直连，私有主机名解析取决于客户端/本地 DNS，未承诺全域解析。自建规则与外部规则通过代理组下载，首次需要可用节点。

ClashMi 负责 VPN/TUN，不配置 Linux auto-redirect、不打开 LAN 控制接口或 WebUI。客户端可能覆写 DNS/TUN；导入后先检查有效配置，不强行禁用 App 必需的 TUN 覆写。

验收：先保留全家福，导入新订阅，使用 Wi-Fi 和蜂窝网络各验证国内网站、Apple 推送、ChatGPT、Gemini、Telegram、YouTube、切网恢复、后台连接及日志。失败切回全家福。不能从模板推断真实节点可用性或耗电改善。实际 ClashMi 版本的内核与 iOS 行为仍需实机验收。
