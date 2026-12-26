## ZSend v1.2.4

- **Mac 快捷键**　⌘W 或 ⌘M 最小化主窗口，⌘Q 完全退出。菜单栏 Z↑ → 快捷键，或点击主窗口问号查看快捷键。隐藏菜单栏图标时直接转入后台。在桌面快传面板按 ⌘W 或 ⌘M 收起面板，保留当前草稿。
- **VPN 兼容性**　桌面端在各个直连 IPv4 局域网使用组播和子网广播发现设备，网络变化后自动更新网卡。VPN 或防火墙若禁止本地通信，直传仍可能不可用。没有修改系统路由或 VPN 设置。
- **设备列表**　每行可点星标收藏或设置本机昵称。局域网设备可查看 IP 地址。账号配对的收藏和昵称按浏览器或客户端保存在本机，临时链接配对仅限本次身份。星标不会自动授予免确认权限。
- **局域网直传**　Mac 和 Windows 打开 ZSend 就会在同一局域网发现彼此，无需账号或互联网。请允许本地网络访问。访客 Wi-Fi 隔离、禁用组播或防火墙限制可能导致无法发现。可在设置中关闭局域网可见。
- **收藏与免确认**　点设备行右侧的星标收藏。首次接收时请核对对方屏幕的设备编号，可勾选以后自动接收。仅对自己信任的设备开启。在设置中随时撤销。双向免确认需双方分别授权。
- **保存与常驻**　直传默认写入系统下载目录，可在设置中修改。关闭窗口继续运行。勾选隐藏菜单栏或托盘图标，再点转入后台。重新启动 ZSend 调回窗口，设置中可退出。
- **网页**　在桌面设置中选择与网页配对，或在网页创建免登录链接。只把链接分享给可信设备。链接配对需要联网。配对后即刻发起的请求最多等待 5 秒，以便对方同步设备列表。建立直连时，若系统用 .local 隐藏地址，桌面端会通过配对频道提供本机私网 IPv4 地址，避免依赖名称解析。文件通过 WebRTC 直接传输。云端保存仍需登录。大文件和文件夹会临时增加内存占用。
- **Mac 快传**　菜单栏 Z↑ → 桌面快传。小、中、大面板分别显示最近 1、3、8 条同账号记录。点击或拖入“局域网”选择设备，拖入“云端”直接上传。粘贴文字后点击存云端。将文件拖到 Finder 下载，将文本拖入编辑器。超过 1 MiB 的文字或暂时无法预读的记录按 TXT 文件拖出。面板可见时监听更新，每 6 秒核对一次。系统小组件是打开面板的入口，不能直接编辑或接收拖放。
- **安装**　macOS 14+ 通用 DMG 拖入应用程序。Windows 10/11 x64 安装 EXE，需 WebView2 和 .NET Framework 4.8。支持 Finder 服务和资源管理器右键发送单个文件。macOS 本地签名，未经公证，Windows 安装程序未签名。系统可能提示或拦截应用、小组件。可用 SHA256SUMS.txt 核对文件。

## English

On Mac, Command-W or Command-M minimizes the main window or hides the current quick panel without quitting. Command-Q quits. See the help panel or tray shortcut guide.

Install the universal DMG on macOS 14+ or the per-user EXE on x64 Windows 10/11 with WebView2 and .NET Framework 4.8. The Mac app is ad-hoc signed and not notarized. Windows setup is unsigned. Security controls may prevent opening the app or loading the widget.

Desktop discovery uses per-interface IPv4 multicast and subnet broadcast without an account. VPN or firewall rules blocking LAN traffic still apply. Star or rename peers in the device list. Labels are local. Temporary link identities may change when reconnected. Allow local network access. Star a device to favorite it. Verify the sender ID on both screens before enabling automatic acceptance on each receiver. Manage trusted devices, Downloads or another destination, and tray visibility in Settings. Relaunch to restore a hidden window. Quit from Settings.

Browser links require internet for signaling. When WebRTC masks host addresses, the desktop app can include local private IPv4 addresses in the paired signaling channel to reduce reliance on mDNS. Share only with trusted recipients. Files travel directly over WebRTC. Cloud uploads require sign-in. All three Mac widget sizes open compact native panels. Choose LAN or Cloud by clicking or dropping files. The panels show 1, 3 or 8 recent uploads for the same account. Drag files to Finder and text to an editor. Text over 1 MiB or unavailable for preview exports as TXT. Panels listen for changes and check every 6 seconds while visible. Large transfers can temporarily increase memory usage.
