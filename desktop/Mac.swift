import Cocoa
import WebKit

let chinese = Locale.preferredLanguages.first?.hasPrefix("zh") == true
func tr(_ zh: String,_ en: String) -> String { chinese ? zh : en }

final class Agent: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, NSWindowDelegate {
    var window: NSWindow!
    var web: WKWebView!
    var tray: NSStatusItem!
    var ready = false
    var queue: [(String,URL?)] = []
    var sending = false
    var current: FileHandle?
    lazy var card = QuickPanel()
    var deferredQuick: (QuickSize,Bool)?
    var quickText: String?
    var page: URL { Bundle.main.resourceURL!.appendingPathComponent("web/index.html") }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WKWebViewConfiguration()
        config.userContentController.add(self,name:"zsend")
        web = WKWebView(frame:.zero,configuration:config)
        web.navigationDelegate = self
        web.uiDelegate = self
        window = NSWindow(contentRect:NSRect(x:0,y:0,width:420,height:490),
                          styleMask:[.titled,.closable,.miniaturizable],backing:.buffered,defer:false)
        window.title = "ZSend"
        window.delegate = self
        window.isReleasedWhenClosed = false
        window.contentView = web
        window.center()
        tray = NSStatusBar.system.statusItem(withLength:NSStatusItem.variableLength)
        tray.button?.title = "Z↑"
        let menu = NSMenu()
        menu.addItem(withTitle:tr("打开 ZSend","Open ZSend"),action:#selector(show),keyEquivalent:"").target = self
        menu.addItem(withTitle:tr("桌面快传","Desktop panel"),action:#selector(openCard),keyEquivalent:"").target = self
        menu.addItem(withTitle:tr("退出","Quit"),action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        tray.menu = menu
        card.submit = { [weak self] text,files in
            guard let self else {return}
            if let text {
                self.quickText = text
                self.queue.append(("quickText",nil))
            }
            for file in files {self.queue.append(("quickFile",file))}
            self.flush()
        }
        NSApp.servicesProvider = self
        NSUpdateDynamicServices()
        if ProcessInfo.processInfo.environment["ZSEND_BUILD_TEST"] == "1" {
            DispatchQueue.main.asyncAfter(deadline:.now()+15) {
                self.web.evaluateJavaScript("typeof window.zsend") { value, _ in
                    print("Native bridge ready: \(self.ready), page: \(String(describing:value))")
                    guard self.ready else {exit(1)}
                    self.testCard()
                }
            }
        }
        load()
        if let (size,files) = deferredQuick { activateCard(size,files) }
        else {
            show()
            if UserDefaults.standard.bool(forKey:"cardVisible") {card.open()}
        }
    }

    @objc func openCard() {card.open()}
    func activateCard(_ size:QuickSize,_ files:Bool) {
        guard web != nil else {deferredQuick = (size,files);return}
        card.open(size,focus:!files)
        if files {card.choose()}
    }
    func testCard() {
        for size in QuickSize.allCases {
            card.open(size)
            precondition(card.panel.contentView!.bounds.size == size.dimensions)
            precondition(!card.scroll.frame.intersects(card.zone.frame))
            precondition(card.zone.isEnabled && card.editor.isEditable)
            print("Quick panel layout checked: ",size.rawValue)
        }
        web.evaluateJavaScript("typeof window.zsend") { result, _ in
            exit(result as? String == "function" ? 0 : 1)
        }
    }
    func load() { ready = false; web.loadFileURL(page,allowingReadAccessTo:page.deletingLastPathComponent()) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load() }
    @objc func show() {
        guard let window = window else {return}
        NSApp.activate(ignoringOtherApps:true)
        window.makeKeyAndOrderFront(nil)
    }
    func windowShouldClose(_ sender:NSWindow) -> Bool { sender.orderOut(nil); return false }
    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool) -> Bool { show();return true }
    func application(_ application:NSApplication, open urls:[URL]) {
        for url in urls {
            if url.scheme == "zsend", let key = url.host {
                for size in QuickSize.allCases {
                    if key == "quick-text-"+size.rawValue || key == "quick-files-"+size.rawValue {
                        activateCard(size,key.hasPrefix("quick-files-"))
                        return
                    }
                }
            }
            if url.isFileURL { queue.append(("send",url)) }
            else if url.scheme == "zsend", let key = url.host, ["note","cloud","direct"].contains(key) { queue.append((key,nil)) }
        }
        show(); flush()
    }
    @objc func zsendFiles(_ board:NSPasteboard,userData:String?,error:AutoreleasingUnsafeMutablePointer<NSString>) {
        guard let files = board.readObjects(forClasses:[NSURL.self],options:[.urlReadingFileURLsOnly:true]) as? [URL] else {return}
        for file in files { queue.append((userData == "upload" ? "upload" : "send",file)) }
        show(); flush()
    }
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.isFileURL == true,
              let action = message.body as? String else {return}
        if action == "incoming" { show(); return }
        if action == "ready" { ready = true; flush(); return }
        let screen = window.screen?.visibleFrame ?? NSScreen.main!.visibleFrame
        let height = min(screen.height-48,action == "expand" ? 720 : 490)
        let top = window.frame.maxY
        window.setContentSize(NSSize(width:420,height:height))
        window.setFrameTopLeftPoint(NSPoint(x:window.frame.minX,y:max(top,screen.minY+window.frame.height)))
    }
    func bridge(_ action:String,_ value:String="", _ done:@escaping ()->Void) {
        web.callAsyncJavaScript("window.zsend(action,value)",arguments:["action":action,"value":value],in:nil,in:.page) { _ in done() }
    }
    func quickSave(_ action:String,_ value:String) {
        web.callAsyncJavaScript("return await window.zsend(action,value)",arguments:["action":action,"value":value],in:nil,in:.page) { result in
            let code = (try? result.get()) as? String ?? "error"
            self.card.result(code)
            if code == "login" {self.show()}
            self.next()
        }
    }
    func flush() {
        guard ready, !sending, !queue.isEmpty else {return}
        sending = true
        let (action,url) = queue.removeFirst()
        if action == "quickText" {
            let text = quickText ?? ""
            quickText = nil
            quickSave(action,text)
            return
        }
        func readError() {
            if action == "quickFile" {card.result("error")}
            bridge("error"){self.next()}
        }
        guard let file = url else {bridge(action){ self.next() };return}
        guard (try? file.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey])).map({ $0.isRegularFile == true && $0.isSymbolicLink != true }) == true,
              let handle = try? FileHandle(forReadingFrom:file) else {readError();return}
        current = handle
        func pump() {
            do {
                if let data = try handle.read(upToCount:196608), !data.isEmpty {
                    bridge("chunk",data.base64EncodedString(),pump)
                } else if action == "quickFile" {quickSave(action,file.lastPathComponent)}
                else { bridge(action,file.lastPathComponent){self.next()} }
            } catch { readError() }
        }
        bridge("start","",pump)
    }
    func next() { try? current?.close(); current=nil; sending=false; flush() }
    func webView(_ webView:WKWebView, decidePolicyFor action:WKNavigationAction, decisionHandler:@escaping(WKNavigationActionPolicy)->Void) {
        if action.shouldPerformDownload || action.request.url?.scheme == "blob" { decisionHandler(.download) }
        else {decisionHandler(action.request.url?.standardizedFileURL == page.standardizedFileURL ? .allow : .cancel)}
    }
    func webView(_ webView:WKWebView,navigationAction:WKNavigationAction,didBecome download:WKDownload) {download.delegate=self}
    func download(_ download:WKDownload, decideDestinationUsing response:URLResponse,suggestedFilename:String,completionHandler:@escaping(URL?)->Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.beginSheetModal(for:window){ response in completionHandler(response == .OK ? panel.url : nil) }
    }
    func webView(_ webView:WKWebView,runOpenPanelWith parameters:WKOpenPanelParameters,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping([URL]?)->Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.canChooseFiles = !parameters.allowsDirectories
        panel.beginSheetModal(for:window){ result in completionHandler(result == .OK ? panel.urls : nil) }
    }
    func webView(_ webView:WKWebView,runJavaScriptConfirmPanelWithMessage message:String,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping(Bool)->Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle:tr("继续","Continue"))
        alert.addButton(withTitle:tr("取消","Cancel"))
        completionHandler(alert.runModal() == .alertFirstButtonReturn)
    }
}
let app = NSApplication.shared
let delegate = Agent()
app.delegate = delegate
app.run()
