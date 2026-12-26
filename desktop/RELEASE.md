## ZSend v1.3.1

### 传输和界面

- Windows 已启用 PerMonitorV2，窗口按显示器 DPI 调整尺寸。明暗主题改用细磨砂和轻微漆面高光。
- Windows now uses PerMonitorV2 for sharper text on scaled displays. Both themes use a finer satin finish.
- 直传列表记录本次发送和接收，可单条移除或点「清除记录」。清除不会删除电脑上的文件，也不会操作云端。网页收到的文件须先下载，移除后不能再下载。
- 云端文本、文件、文件夹入口合并。搜索框旁的「•••」展开筛选和云端清空操作。
- 网页配对后仍不能直连时，点对方设备的「编辑」，填对方 Wi-Fi 或有线网络的私网 IPv4 再试。该地址仅用于当前页面中的这个设备，不上传。可处理部分 VPN 影响本地名称解析的情况。若浏览器没有提供本地地址或 VPN 禁止局域网通信，直连仍可能不可用。
- 桌面端同一局域网自动发现，无需账号。网页链接配对需要网络，链接只分享给可信的人。配对时桌面端可能通过信令频道提供私网地址。文件通过 WebRTC 直传。云端保存需要登录。

### macOS 14+（Apple Silicon / Intel）

1. 退出旧版，打开 DMG，把 ZSend 拖入「应用程序」并从那里打开。默认显示程序坞图标。如曾开启隐藏图标，请在设置里取消。⌘0 打开主窗口，⌘1 打开桌面快传，⌘W / ⌘M 收起，⌘Q 退出。
2. 在 ZSend 应用菜单或菜单栏 Z↑ 中选择「检查小组件」，然后右键桌面，选择「编辑小组件」并搜索 ZSend。系统组件打开小、中、大快传面板。若系统不显示组件，⌘1 仍可使用。
3. 在 Finder 选择普通文件，右键「服务」选择 ZSend - Upload to Cloud 或 ZSend - Send via LAN。若需「快速操作」，双击 DMG 内 Quick Actions 目录里的两个 .workflow 分别安装，按系统提示启用。文件夹请在主窗口选择。
4. 自建快捷指令时，接收 Finder 文件，在「运行 Shell 脚本」中选择「传递输入作为自变量」，使用以下两行中的一行。第一行直接上传到已登录账号，第二行打开局域网设备选择。

```sh
/Applications/ZSend.app/Contents/Helpers/zsend-action cloud "$@"
/Applications/ZSend.app/Contents/Helpers/zsend-action lan "$@"
```

### Windows 10 / 11 x64

运行安装程序，需 WebView2 和 .NET Framework 4.8。文件右键选 ZSend 上传到云端或局域网发送。Windows 11 可在「显示更多选项」找到这两个命令。

Mac 为本地签名，未经 Apple 公证，Windows 未签名。系统可能拦截应用、工作流程或组件。可用 SHA256SUMS.txt 核对安装包。

### English

Dismiss one transfer or clear this session without deleting local or cloud files. Download browser transfers first. Cloud search and management are under the search bar and ••• menu. For browser pairing affected by VPN or mDNS, choose Edit and enter the other device’s private Wi-Fi or Ethernet IPv4. LAN access must be allowed.

On macOS 14+, quit the old build and drag ZSend to Applications. Launch it there. Use Check Widget or ⌘1 for the quick panel. Finder Services offers cloud upload and LAN send. Install the two optional workflows in Quick Actions for Finder integration. The commands above take files as shell arguments in Shortcuts. On x64 Windows 10/11, use the file context menu (Show more options). Requires WebView2 and .NET Framework 4.8. The Mac app is ad-hoc signed and not notarized. Windows setup is unsigned.
