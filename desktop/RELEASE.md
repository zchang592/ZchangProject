## ZSend v1.4.0 · 上传队列、移动端与直连修复

- 云端文件逐项显示进度；全局最多同时上传 3 个文件；上传中可取消，排队任务可取消，取消会清理已创建的对象。
- Web 界面加入轻微的液态玻璃质感；手机端左右滑动可切换云端与局域网传输。
- 局域网文件块增至 64 KiB，并提高 WebRTC 数据通道缓冲阈值，减少高带宽局域网往返等待。
- 发送方收到接收端完成确认后显示明确成功状态。
- 浏览器端仍可免登录通过配对链接进行局域网传输。VPN/Safari 场景可在设备编辑中填入对端可路由的局域网或 VPN IPv4，重试直连；VPN 必须允许设备间路由和 WebRTC UDP。不同 VPN 的网络隔离策略无法由网页绕过。

## ZSend v1.4.0 · Upload queue, mobile and direct connection fixes

- Cloud uploads show per-file progress, run up to three at once and can be canceled. Queued jobs can also be canceled; cancellation attempts to remove any partially created object.
- Added a restrained Liquid Glass finish and left/right mobile swipes between Cloud and Direct.
- Increased LAN data chunks to 64 KiB and raised the WebRTC data channel buffer threshold to reduce per-chunk waiting on fast local links.
- The sender now reports success only after the receiver confirms completion.
- Browser LAN transfer remains available without sign-in through a pairing link. For VPN/Safari cases, edit the peer and enter its reachable LAN or VPN IPv4 address before retrying. The VPN must permit peer routing and WebRTC UDP; a webpage cannot bypass VPN isolation policy.

## ZSend v1.3.2 · macOS 14+ · Universal

修正 WidgetKit 扩展的 Mach-O 启动入口。在 macOS 15 的实际组件查询中，1.3.1 在 getAllDescriptors 阶段退出并返回 4099。1.3.2 返回 ZSendQuick 及小、中、大三种尺寸，系统成功生成三份占位视图。界面、快传、云端和局域网传输保持不变。

1. 用 ⌘Q 退出原版，将 DMG 内的 ZSend.app 拖入「应用程序」并替换旧版。推出磁盘映像。
2. 从「应用程序」启动一次 ZSend。右键桌面选择「编辑小组件」，搜索 ZSend，点选尺寸添加。
3. 在 ZSend 菜单选「检查小组件」可区分扩展登记和实际添加。终端也可运行 `/Applications/ZSend.app/Contents/MacOS/ZSend --widget-status` 查询已添加项。

应用与扩展采用 ad hoc 签名，无 Apple Developer ID 和公证。Gatekeeper 可能拦截。请核对 SHA256SUMS.txt。无需删除用户数据或重置系统图库。

[macOS 15 新旧版本安装对照](https://github.com/zchang592/ZchangProject/actions/runs/51958294283) · [Windows 仍使用 v1.3.1](https://github.com/zchang592/ZchangProject/releases/tag/zsend-v1.3.1)

Corrects the WidgetKit extension entry point. Quit the previous app, replace it in Applications, eject the disk image and launch ZSend once. Choose Edit Widgets on the desktop and search for ZSend. Ad hoc signed and not notarized. This update is macOS only.

## ZSend v1.3.3 · macOS 快速操作

Finder 的「上传到云端」和「局域网发送」现在接受文件夹。发送前由 ZSend 本机临时打包为 ZIP，原目录不修改，发送完成后删除临时包。为避免读取选中目录之外的内容，含符号链接的目录会被拒绝。文件和文件夹仍由用户在 Finder 明确选择。

macOS Finder Quick Actions accept folders. ZSend packages a selected folder as a temporary ZIP, leaves the original untouched and removes the archive after transfer. Folders containing symbolic links are rejected.
