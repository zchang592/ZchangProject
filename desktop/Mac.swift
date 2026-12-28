import Cocoa
import WebKit
import WidgetKit

let chinese = Locale.preferredLanguages.first?.hasPrefix("zh") == true
func tr(_ zh: String,_ en: String) -> String { chinese ? zh : en }

func commandKey(_ event:NSEvent)->String {
    let flags = event.modifierFlags.intersection([.command,.control,.option,.shift])
    guard event.type == .keyDown,flags == .command else {return ""}
    return event.charactersIgnoringModifiers?.lowercased() ?? ""
}

func handleWindowCommand(_ event:NSEvent,_ window:NSWindow)->Bool {
    switch commandKey(event) {
    case "q": NSApp.terminate(nil);return true
    case "w","m":
        guard window.attachedSheet == nil else {return false}
        if let panel = window as? DesktopCard {panel.quick?.dismiss()}
        else if (window.delegate as? Agent)?.tray?.isVisible == false {window.orderOut(nil)}
        else {window.miniaturize(nil)}
        return true
    default:return false
    }
}

final class ZSendWindow:NSWindow {
    override func performKeyEquivalent(with event:NSEvent)->Bool {
        if handleWindowCommand(event,self) {return true}
        return super.performKeyEquivalent(with:event)
    }
}

final class Agent: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, NSWindowDelegate {
    var window: NSWindow!
    var web: WKWebView!
    var tray: NSStatusItem!
    let nearby = Nearby()
    var saving:String?
    var tokens = [ObjectIdentifier:String]()
    var folder:URL {
        UserDefaults.standard.url(forKey:"destination") ?? FileManager.default.urls(for:.downloadsDirectory,in:.userDomainMask)[0]
    }
    func post(_ args:String...) {
        guard ready else {return}
        web.callAsyncJavaScript("window.znative(args)",arguments:["args":args],in:nil,in:.page,completionHandler:nil)
    }
    var tested = false
    var ready = false
    var queue: [(String,URL?)] = []
    var sending = false
    var current: FileHandle?
    var currentTemporary: URL?
    var temporaryArchives = Set<URL>()
    lazy var card = QuickPanel()
    var deferredQuick: (QuickSize,String)?
    var quickText: String?
    var page: URL { Bundle.main.resourceURL!.appendingPathComponent("web/index.html") }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WKWebViewConfiguration()
        if #available(macOS 14.0, *) {config.preferences.inactiveSchedulingPolicy = .none}
        nearby.addresses = { [weak self] ips in self?.post("addresses",ips) }
        nearby.deliver = { [weak self] ip,data in self?.post("packet",ip,data) }
        config.userContentController.add(self,name:"zsend")
        web = WKWebView(frame:.zero,configuration:config)
        web.navigationDelegate = self
        web.uiDelegate = self
        window = ZSendWindow(contentRect:NSRect(x:0,y:0,width:420,height:490),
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
        menu.addItem(withTitle:tr("检查小组件","Check widget"),action:#selector(checkWidget),keyEquivalent:"").target = self
        menu.addItem(.separator())
        menu.addItem(withTitle:tr("收起窗口","Hide window"),action:#selector(collapse),keyEquivalent:"w").target = self
        menu.addItem(withTitle:tr("最小化","Minimize"),action:#selector(collapse),keyEquivalent:"m").target = self
        menu.addItem(withTitle:tr("快捷键","Keyboard shortcuts"),action:#selector(shortcuts),keyEquivalent:"").target = self
        menu.addItem(withTitle:tr("退出","Quit"),action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        tray.menu = menu
        // Provide a regular application menu and standard editing selectors.
        let main = NSMenu()
        let appMenu = NSMenu(title:"ZSend")
        let appItem = NSMenuItem()
        main.addItem(appItem)
        appItem.submenu = appMenu
        appMenu.addItem(withTitle:tr("打开 ZSend","Open ZSend"),action:#selector(show),keyEquivalent:"0").target = self
        appMenu.addItem(withTitle:tr("桌面快传","Desktop panel"),action:#selector(openCard),keyEquivalent:"1").target = self
        appMenu.addItem(withTitle:tr("快捷键","Keyboard shortcuts"),action:#selector(shortcuts),keyEquivalent:"").target = self
        appMenu.addItem(withTitle:tr("检查小组件","Check widget"),action:#selector(checkWidget),keyEquivalent:"").target = self
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle:tr("隐藏 ZSend","Hide ZSend"),action:#selector(NSApplication.hide(_:)),keyEquivalent:"h")
        appMenu.addItem(withTitle:tr("退出 ZSend","Quit ZSend"),action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        let edit = NSMenu(title:tr("编辑","Edit"))
        let root = NSMenuItem()
        main.addItem(root)
        root.submenu = edit
        for (label,selector,key) in [(tr("剪切","Cut"),"cut:","x"),(tr("复制","Copy"),"copy:","c"),
                                     (tr("粘贴","Paste"),"paste:","v"),(tr("全选","Select All"),"selectAll:","a"),
                                     (tr("撤销","Undo"),"undo:","z"),(tr("重做","Redo"),"redo:","Z")] {
            edit.addItem(withTitle:label,action:NSSelectorFromString(selector),keyEquivalent:key)
        }
        NSApp.mainMenu = main
        card.visibility = { [weak self] visible in
            guard let self, self.ready else {return}
            self.bridge("recent",visible ? "on" : "off"){}
        }
        card.send = { [weak self] files in
            guard let self, !files.isEmpty else {return}
            guard files.allSatisfy({(try? $0.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile) == true}) else {
                self.card.status.stringValue = tr("文件夹请在主窗口选择","Choose folders in main window")
                return
            }
            self.show()
            self.queue.append(("batchStart",nil))
            for file in files {self.queue.append(("batchFile",file))}
            self.queue.append(("batchEnd",nil))
            self.flush()
        }
        card.export = { [weak self] id,url,done in
            guard let self else {done(CocoaError(.fileReadUnknown));return}
            self.exportRecord(id,url,done)
        }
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
        WidgetCenter.shared.reloadTimelines(ofKind:"ZSendQuick")
        if ProcessInfo.processInfo.environment["ZSEND_BUILD_TEST"] == "1" {
            DispatchQueue.main.asyncAfter(deadline:.now()+15) {
                self.web.evaluateJavaScript("typeof window.zsend") { value, _ in
                    print("Native bridge ready: \(self.ready), page: \(String(describing:value))")
                    print("Native save checked: ",self.tested)
                    guard self.ready && self.tested else {exit(1)}
                    self.testCard()
                }
            }
        }
        load()
        if let (size,action) = deferredQuick { activateCard(size,action) }
        else {
            show()
            if UserDefaults.standard.bool(forKey:"cardVisible") {card.open()}
        }
    }

    func exportRecord(_ id:String,_ destination:URL,_ done:@escaping(Error?)->Void) {
        card.status.stringValue = tr("下载中…","Downloading…")
        web.callAsyncJavaScript("return await window.zsend('export',id)",arguments:["id":id],in:nil,in:.page) { result in
            guard let value = (try? result.get()) as? String, let url = URL(string:value),
                  url.scheme == "https",url.host == "skneweesbyybsuggsvyw.supabase.co",
                  self.card.records.contains(where:{$0.id == id}) else {
                self.card.status.stringValue = tr("文件不可用","Unavailable")
                done(CocoaError(.fileReadNoSuchFile));return
            }
            URLSession.shared.downloadTask(with:url){ file,response,error in
                var failure:Error?
                do {
                    guard let file,let http = response as? HTTPURLResponse,http.statusCode == 200 else {
                        throw error ?? CocoaError(.fileReadUnknown)
                    }
                    try FileManager.default.copyItem(at:file,to:destination)
                } catch {failure = error}
                let outcome = failure
                DispatchQueue.main.async {
                    self.card.status.stringValue = outcome == nil ? tr("已下载","Downloaded") : tr("下载失败","Download failed")
                    done(outcome)
                }
            }.resume()
        }
    }
    @objc func checkWidget() {
        let alert = NSAlert()
        alert.messageText = tr("ZSend 桌面小组件","ZSend desktop widget")
        guard Bundle.main.bundleURL.path.hasPrefix("/Applications/") ||
              Bundle.main.bundleURL.path.hasPrefix(NSHomeDirectory()+"/Applications/") else {
            alert.informativeText = tr("请先退出，将 ZSend 拖入应用程序，再从那里打开。","Quit and drag ZSend into Applications, then launch it from there.")
            alert.runModal()
            return
        }
        func plugin(_ args:[String])->String? {
            let process = Process()
            process.executableURL = URL(fileURLWithPath:"/usr/bin/pluginkit")
            process.arguments = args
            let output = Pipe()
            process.standardOutput = output
            do {try process.run()} catch {return nil}
            let data = output.fileHandleForReading.readDataToEndOfFile()
            process.waitUntilExit()
            return process.terminationStatus == 0 ? String(data:data,encoding:.utf8) : nil
        }
        let id = "io.github.zchang592.zsend.widget"
        let query = ["-m","-v","-i",id]
        guard let path = Bundle.main.builtInPlugInsURL?.appendingPathComponent("ZSendWidget.appex").path,
              FileManager.default.fileExists(atPath:path) else {
            alert.informativeText = tr("未找到扩展，请重新安装 ZSend。","Widget missing. Reinstall ZSend.")
            alert.runModal()
            return
        }
        if plugin(query)?.contains(path) != true {_ = plugin(["-a",path])}
        WidgetCenter.shared.reloadTimelines(ofKind:"ZSendQuick")
        let registered = plugin(query)?.contains(path) == true
        WidgetCenter.shared.getCurrentConfigurations { result in
            DispatchQueue.main.async {
                let added = (try? result.get())?.contains { $0.kind == "ZSendQuick" } == true
                if added {
                    alert.informativeText = tr("WidgetKit 已确认添加 ZSend 小组件。","WidgetKit confirms that ZSend has been added.")
                } else if registered {
                    alert.informativeText = tr("扩展已登记，尚未确认添加。请在桌面右键选择“编辑小组件”，搜索 ZSend。","Extension registered. Placement unconfirmed. Choose Edit Widgets on the desktop and search for ZSend.")
                } else {
                    alert.informativeText = tr("系统尚未识别此扩展。此版本未经公证，可先使用桌面快传。","Extension not detected. This build is not notarized. Use the desktop panel.")
                }
                alert.addButton(withTitle:tr("完成","Done"))
                alert.addButton(withTitle:tr("打开桌面快传","Open desktop panel"))
                if alert.runModal() == .alertSecondButtonReturn {self.openCard()}
            }
        }
    }
    @objc func collapse() {
        if NSApp.keyWindow === card.panel {card.dismiss()}
        else if window.attachedSheet == nil {window.miniaturize(nil)}
    }
    @objc func shortcuts() {
        show()
        if ready {bridge("shortcuts"){}}
    }
    @objc func openCard() {card.open()}
    func activateCard(_ size:QuickSize,_ action:String) {
        guard web != nil else {deferredQuick = (size,action);return}
        card.open(size,focus:action == "text")
        if action == "files" {card.choose()}
        if action == "lan" {card.chooseLAN()}
    }
    func testCard() {
        for size in QuickSize.allCases {
            card.open(size)
            let demo = ["Project brief.pdf","Meet at the north entrance","Photos.zip","Sketch.png","Revision 2 · Friday","Notes.txt","Prototype.mov","Archive.zip"]
            card.display(demo.enumerated().map { i,name in
                Record(id:String(i),title:name,name:name,kind:i == 1 || i == 4 ? "text" : (name.hasSuffix(".zip") ? "folder" : "file"),text:i == 1 ? name : nil)
            },"Recent uploads")
            let visible = card.rows.filter{!$0.isHidden}
            precondition(visible.count == (size == .small ? 1 : size == .medium ? 3 : 8))
            precondition(!card.lan.frame.intersects(card.zone.frame) && visible.last!.frame.minY >= card.status.frame.maxY)
            precondition(visible.first!.frame.maxY <= card.heading.frame.minY)
            precondition(card.panel.contentView!.bounds.size == size.dimensions)
            precondition(!card.scroll.frame.intersects(card.zone.frame))
            precondition(card.zone.isEnabled && card.editor.isEditable)
            let view = card.panel.contentView!
            view.layoutSubtreeIfNeeded()
            if let bitmap = view.bitmapImageRepForCachingDisplay(in:view.bounds) {
                view.cacheDisplay(in:view.bounds,to:bitmap)
                try? bitmap.representation(using:.png,properties:[:])?.write(to:URL(fileURLWithPath:"dist/Panel-"+size.rawValue+".png"))
            }
            print("Quick panel layout checked: ",size.rawValue)
        }
        func key(_ target:NSWindow,_ letter:String = "w")->NSEvent {
            NSEvent.keyEvent(with:.keyDown,location:.zero,modifierFlags:.command,timestamp:0,
                windowNumber:target.windowNumber,context:nil,characters:letter,charactersIgnoringModifiers:letter,
                isARepeat:false,keyCode:13)!
        }
        card.editor.string = "Draft"
        precondition(card.panel.performKeyEquivalent(with:key(card.panel)))
        precondition(!card.panel.isVisible && card.editor.string == "Draft")
        card.open()
        precondition(card.panel.performKeyEquivalent(with:key(card.panel,"m")))
        precondition(!card.panel.isVisible && card.editor.string == "Draft")
        precondition(commandKey(key(window,"q")) == "q")
        tray.isVisible = false
        precondition(window.performKeyEquivalent(with:key(window)))
        precondition(!window.isVisible)
        tray.isVisible = true
        show()
        precondition(window.performKeyEquivalent(with:key(window,"m")))
        print("Command-W/M and Q binding checked for panel, hidden mode and main window")
        web.evaluateJavaScript("typeof window.zsend") { result, _ in
            exit(result as? String == "function" ? 0 : 1)
        }
    }
    func load() { card.display([],"");ready = false; web.loadFileURL(page,allowingReadAccessTo:page.deletingLastPathComponent()) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load() }
    @objc func show() {
        guard let window = window else {return}
        NSApp.activate(ignoringOtherApps:true)
        if window.isMiniaturized {window.deminiaturize(nil)}
        window.makeKeyAndOrderFront(nil)
    }
    func windowShouldClose(_ sender:NSWindow) -> Bool { sender.orderOut(nil); return false }
    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool) -> Bool { show();return true }
    func application(_ application:NSApplication, open urls:[URL]) {
        for url in urls {
            if url.scheme == "zsend", let key = url.host {
                for size in QuickSize.allCases {
                    for action in ["lan","files","text"] where key == "quick-"+action+"-"+size.rawValue {
                        activateCard(size,action)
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
        let prepared = files.compactMap { file -> URL? in
            guard let values = try? file.resourceValues(forKeys:[.isDirectoryKey,.isRegularFileKey,.isSymbolicLinkKey]),
                  values.isSymbolicLink != true else {return nil}
            guard values.isDirectory == true else {return values.isRegularFile == true ? file : nil}
            return archiveFolder(file)
        }
        guard prepared.count == files.count else {
            NSSound.beep()
            return
        }
        if userData == "upload" {
            for file in prepared {queue.append(("upload",file))}
        } else {
            queue.append(("batchStart",nil))
            for file in prepared {queue.append(("batchFile",file))}
            queue.append(("batchEnd",nil))
        }
        show(); flush()
    }
    func archiveFolder(_ folder:URL)->URL? {
        guard let enumerator = FileManager.default.enumerator(at:folder,includingPropertiesForKeys:[.isSymbolicLinkKey,.isRegularFileKey,.isDirectoryKey],options:[],errorHandler:{_,_ in false}) else {return nil}
        for case let item as URL in enumerator {
            guard let values = try? item.resourceValues(forKeys:[.isSymbolicLinkKey,.isRegularFileKey,.isDirectoryKey]),
                  values.isSymbolicLink != true, values.isRegularFile == true || values.isDirectory == true else {return nil}
        }
        let archive = FileManager.default.temporaryDirectory.appendingPathComponent("ZSend-"+UUID().uuidString+".zip")
        let task = Process()
        task.executableURL = URL(fileURLWithPath:"/usr/bin/ditto")
        task.arguments = ["-c","-k","--keepParent",folder.path,archive.path]
        do {try task.run();task.waitUntilExit()} catch {return nil}
        guard task.terminationStatus == 0, FileManager.default.fileExists(atPath:archive.path) else {
            try? FileManager.default.removeItem(at:archive)
            return nil
        }
        temporaryArchives.insert(archive)
        return archive
    }
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.isFileURL == true,
              let action = message.body as? String else {return}
        if action.hasPrefix("beacon:") {nearby.start(String(action.dropFirst(7)));return}
        if action == "offline" {nearby.stop();return}
        if action.hasPrefix("udp:") {
            let pair = action.dropFirst(4).split(separator:" ",maxSplits:1)
            if pair.count == 2 {nearby.send(String(pair[0]),String(pair[1]))}
            return
        }
        if action.hasPrefix("save:") {saving = String(action.dropFirst(5));return}
        if action == "trayOff" || action == "trayOn" {
            tray.isVisible = action == "trayOn"
            NSApp.setActivationPolicy(tray.isVisible ? .regular : .accessory)
            return
        }
        if action == "panel" {openCard();return}
        if action == "hide" {card.dismiss();window.orderOut(nil);return}
        if action == "quit" {NSApp.terminate(nil);return}
        if ["prefs","folder","resetFolder"].contains(action) {
            if action == "folder" {
                let chooser = NSOpenPanel()
                chooser.canChooseFiles = false
                chooser.canChooseDirectories = true
                chooser.canCreateDirectories = true
                chooser.directoryURL = folder
                if chooser.runModal() == .OK {UserDefaults.standard.set(chooser.url,forKey:"destination")}
            }
            if action == "resetFolder" {UserDefaults.standard.removeObject(forKey:"destination")}
            post("folder",folder.path)
            return
        }
        if action == "identified" {
            if ProcessInfo.processInfo.environment["ZSEND_BUILD_TEST"] == "1" {
                web.evaluateJavaScript("void window.ztest()")
            }
            return
        }
        if action == "tested" {tested = true;return}
        if action == "incoming" {
            if !tray.isVisible && !window.isVisible {web.evaluateJavaScript("document.getElementById('incoming').close()")}
            else {show()}
            return
        }
        if action.hasPrefix("rows:") {
            if let items = try? JSONDecoder().decode([Record].self,from:Data(action.dropFirst(5).utf8)) {
                card.display(items,items.isEmpty ? tr("暂无云端记录","No uploads yet") : tr("最近云端 · 拖出使用","Recent uploads · Drag out"))
            }
            return
        }
        if action == "signedOut" || action == "unavailable" {
            card.display([],action == "signedOut" ? tr("登录查看云端记录","Sign in for recent uploads") : tr("云端连接中…","Connecting…"))
            return
        }
        if action == "ready" {
            ready = true
            if card.panel.isVisible {card.visibility?(true)}
            flush(); return
        }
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
        currentTemporary = temporaryArchives.contains(file) ? file : nil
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
    func next() {
        try? current?.close();current=nil
        if let archive=currentTemporary {try? FileManager.default.removeItem(at:archive);temporaryArchives.remove(archive)}
        currentTemporary=nil;sending=false;flush()
    }
    func webView(_ webView:WKWebView, decidePolicyFor action:WKNavigationAction, decisionHandler:@escaping(WKNavigationActionPolicy)->Void) {
        if action.shouldPerformDownload || action.request.url?.scheme == "blob" { decisionHandler(.download) }
        else {decisionHandler(action.request.url?.standardizedFileURL == page.standardizedFileURL ? .allow : .cancel)}
    }
    func webView(_ webView:WKWebView,navigationAction:WKNavigationAction,didBecome download:WKDownload) {download.delegate=self}
    func download(_ download:WKDownload, decideDestinationUsing response:URLResponse,suggestedFilename:String,completionHandler:@escaping(URL?)->Void) {
        if let token = saving, download.originalRequest?.url?.scheme == "blob" {
            saving = nil
            let name = (suggestedFilename as NSString).lastPathComponent
            guard !name.isEmpty, name != ".", name != "..", name != "/" else {completionHandler(nil);post("failed",token);return}
            var target = folder.appendingPathComponent(name)
            if FileManager.default.fileExists(atPath:target.path) {target = folder.appendingPathComponent(UUID().uuidString+"-"+name)}
            tokens[ObjectIdentifier(download)] = token
            completionHandler(target)
            return
        }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.beginSheetModal(for:window){ response in completionHandler(response == .OK ? panel.url : nil) }
    }
    func downloadDidFinish(_ download:WKDownload) {
        if let token = tokens.removeValue(forKey:ObjectIdentifier(download)) {post("saved",token)}
    }
    func download(_ download:WKDownload,didFailWithError error:Error,resumeData:Data?) {
        if let token = tokens.removeValue(forKey:ObjectIdentifier(download)) {post("failed",token)}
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
if CommandLine.arguments.contains("--widget-status") {
    WidgetCenter.shared.getCurrentConfigurations { result in
        do {
            let items = try result.get().filter { $0.kind == "ZSendQuick" }
            print("WidgetKit ZSendQuick placements:",items.map { $0.family.rawValue })
            exit(0)
        } catch { print("WidgetKit query failed:",error); exit(1) }
    }
    DispatchQueue.main.asyncAfter(deadline:.now()+12) {exit(2)}
    dispatchMain()
}
let delegate = Agent()
app.delegate = delegate
app.run()
