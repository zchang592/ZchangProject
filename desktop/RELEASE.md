## ZSend v1.0.0

- **macOS 14+** · Apple Silicon 和 Intel 通用 DMG。将 ZSend 拖入“应用程序”后运行。点击菜单栏 Z↑ 打开或退出。在 Finder 中右键单个文件 → 服务 → ZSend。小组件提供小、中、大三种尺寸，打开直传、云端或文本速记。系统可能因本地签名而不显示小组件。
- **Windows 10/11 x64** · 运行 Setup.exe，按当前用户安装。需 Edge WebView2 Runtime 和 .NET Framework 4.8。右键单个文件选择 ZSend，Windows 11 可能需要先点“显示更多选项”。托盘右键退出。
- **签名说明** · macOS 为本地签名，未经 Apple 公证。Windows 安装程序没有发行商签名。系统可能提示或拦截。SHA256SUMS.txt 可核对下载完整性。
- 云端上传会把选中的文件保存到当前登录账号。直传需要两端联网登录同一账号、处于同一局域网并由接收端确认。文件夹请在窗口内选择。关闭窗口仍会常驻，完全退出请用菜单。大文件和文件夹打包时会临时增加内存占用。

## English

Install the universal DMG on macOS 14+ or the per-user EXE on x64 Windows 10/11 with WebView2 and .NET Framework 4.8. The Mac app is ad-hoc signed and not notarized. The Windows installer is unsigned. OS security controls may prevent opening the app or loading the widget.

Use Finder Services or Explorer’s context menu for a single file. Upload saves to the signed-in account. For direct transfer, sign in online on both devices on the same LAN and accept on the receiver. Use the app for folders. Closing the window keeps ZSend running. Quit from the menu bar or tray.
