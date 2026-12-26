import Cocoa

enum QuickSize: String, CaseIterable {
    case small, medium, large
    var title: String {
        switch self {
        case .small: return tr("小","Small")
        case .medium: return tr("中","Medium")
        case .large: return tr("大","Large")
        }
    }
    var dimensions: NSSize {
        switch self {
        case .small: return NSSize(width:224,height:208)
        case .medium: return NSSize(width:350,height:246)
        case .large: return NSSize(width:350,height:366)
        }
    }
}

final class UploadZone: NSButton {
    var accept: (([URL])->Void)?
    var hovering = false { didSet {needsDisplay = true} }
    override init(frame:NSRect) {
        super.init(frame:frame)
        isBordered = false
        image = NSImage(systemSymbolName:"folder.badge.plus",accessibilityDescription:nil)
        imagePosition = .imageLeading
        title = tr("  选文件或拖入上传","  Pick or drop to upload")
        font = .systemFont(ofSize:12,weight:.medium)
        registerForDraggedTypes([.fileURL])
    }
    required init?(coder:NSCoder) {fatalError()}
    override func draw(_ rect:NSRect) {
        let path = NSBezierPath(roundedRect:bounds.insetBy(dx:1,dy:1),xRadius:10,yRadius:10)
        NSColor.labelColor.withAlphaComponent(hovering ? 0.16 : 0.045).setFill()
        path.fill()
        NSColor.labelColor.withAlphaComponent(hovering ? 0.9 : 0.35).setStroke()
        path.setLineDash([4,3],count:2,phase:0)
        path.stroke()
        super.draw(rect)
    }
    override func draggingEntered(_ sender:NSDraggingInfo)->NSDragOperation {
        hovering = isEnabled && sender.draggingPasteboard.availableType(from:[.fileURL]) != nil
        return hovering ? .copy : []
    }
    override func draggingUpdated(_ sender:NSDraggingInfo)->NSDragOperation { hovering ? .copy : [] }
    override func draggingExited(_ sender:NSDraggingInfo?) {hovering = false}
    override func prepareForDragOperation(_ sender:NSDraggingInfo)->Bool {hovering && isEnabled}
    override func performDragOperation(_ sender:NSDraggingInfo)->Bool {
        hovering = false
        guard isEnabled, let files = sender.draggingPasteboard.readObjects(forClasses:[NSURL.self],
            options:[.urlReadingFileURLsOnly:true]) as? [URL], !files.isEmpty else {return false}
        accept?(files)
        return true
    }
}

final class DesktopCard: NSPanel {
    override var canBecomeKey:Bool {true}
    override func performKeyEquivalent(with event:NSEvent)->Bool {
        if attachedSheet == nil && isCommandW(event) {quick?.dismiss();return true}
        if event.modifierFlags.intersection(.deviceIndependentFlagsMask) == .command,
           let editor = firstResponder as? NSTextView {
            switch event.charactersIgnoringModifiers {
            case "v": editor.pasteAsPlainText(nil);return true
            case "a": editor.selectAll(nil);return true
            case "c": editor.copy(nil);return true
            case "x": editor.cut(nil);return true
            case "s": quick?.save();return true
            default: break
            }
        }
        return super.performKeyEquivalent(with:event)
    }
    weak var quick:QuickPanel?
}

final class QuickPanel: NSObject {
    let panel = DesktopCard(contentRect:.zero,styleMask:[.borderless],backing:.buffered,defer:false)
    let editor = NSTextView()
    let scroll = NSScrollView()
    let zone = UploadZone(frame:.zero)
    let lan = UploadZone(frame:.zero)
    let heading = NSTextField(labelWithString:"")
    var rows:[RecentRow] = []
    var send:(([URL])->Void)?
    var visibility:((Bool)->Void)?
    var export:ExportFile?
    var records:[Record] = []
    func display(_ items:[Record],_ state:String) {
        heading.stringValue = state
        if records == items {return}
        records = items
        for row in rows {row.removeFromSuperview()}
        rows = items.map {item in
            let row = RecentRow(item) { [weak self] id,url,done in
                guard let handler = self?.export else {done(CocoaError(.fileReadUnknown));return}
                handler(id,url,done)
            }
            panel.contentView?.addSubview(row)
            return row
        }
        placeRows()
    }
    func placeRows(){
        let count = size == .small ? 1 : size == .medium ? 3 : 8
        for (index,row) in rows.enumerated(){
            row.isHidden = index >= count
            row.frame = NSRect(x:13,y:size.dimensions.height-162-CGFloat(index)*24,width:size.dimensions.width-26,height:23)
        }
    }
    let status = NSTextField(labelWithString:"")
    let brand = NSTextField(labelWithString:"ZSend")
    let sizes = NSPopUpButton()
    let paste = NSButton()
    let saveButton = NSButton()
    let hide = NSButton()
    var submit: ((String?,[URL])->Void)?
    private(set) var size = QuickSize.medium
    private var snapshot:String?
    private var total = 0
    private var remaining = 0
    private var failed = 0
    private var needsLogin = false

    override init() {
        super.init()
        panel.quick = self
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.isMovableByWindowBackground = true
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.collectionBehavior = [.canJoinAllSpaces,.fullScreenAuxiliary]
        let root = NSVisualEffectView()
        root.material = .hudWindow
        root.state = .active
        root.wantsLayer = true
        root.layer?.cornerRadius = 17
        root.layer?.masksToBounds = true
        panel.contentView = root
        for view:NSView in [brand,sizes,hide,scroll,paste,saveButton,zone,lan,heading,status] {root.addSubview(view)}
        brand.font = .systemFont(ofSize:16,weight:.semibold)
        sizes.addItems(withTitles:QuickSize.allCases.map{$0.title})
        sizes.controlSize = .small
        sizes.target = self
        sizes.action = #selector(resize)
        hide.image = NSImage(systemSymbolName:"xmark",accessibilityDescription:tr("隐藏","Hide"))
        hide.isBordered = false
        hide.target = self
        hide.action = #selector(dismiss)
        paste.title = tr("粘贴","Paste")
        saveButton.title = tr("存云端","Save")
        for btn in [paste,saveButton] {
            btn.bezelStyle = .rounded
            btn.controlSize = .small
            btn.target = self
        }
        paste.action = #selector(pasteText)
        saveButton.action = #selector(save)
        editor.isRichText = false
        editor.importsGraphics = false
        editor.allowsUndo = true
        editor.font = .systemFont(ofSize:13)
        editor.textContainerInset = NSSize(width:4,height:5)
        editor.isVerticallyResizable = true
        editor.isHorizontallyResizable = false
        editor.autoresizingMask = [.width]
        editor.textContainer?.widthTracksTextView = true
        editor.setAccessibilityLabel(tr("文本速记","Quick note"))
        scroll.documentView = editor
        scroll.hasVerticalScroller = true
        scroll.autohidesScrollers = true
        scroll.wantsLayer = true
        scroll.layer?.cornerRadius = 8
        scroll.layer?.masksToBounds = true
        heading.font = .systemFont(ofSize:11,weight:.medium)
        heading.textColor = .secondaryLabelColor
        heading.stringValue = tr("最近云端","Recent uploads")
        lan.title = tr(" 局域网"," LAN")
        lan.image = NSImage(systemSymbolName:"wifi",accessibilityDescription:nil)
        zone.title = tr(" 云端"," Cloud")
        zone.image = NSImage(systemSymbolName:"icloud.and.arrow.up",accessibilityDescription:nil)
        lan.target = self
        lan.action = #selector(chooseLAN)
        lan.accept = { [weak self] urls in self?.send?(urls) }
        zone.target = self
        zone.action = #selector(choose)
        zone.accept = { [weak self] urls in self?.files(urls) }
        status.font = .systemFont(ofSize:11)
        status.textColor = .secondaryLabelColor
        status.lineBreakMode = .byTruncatingTail
        status.stringValue = tr("拖入上方入口 · 拖出记录","Drop above · Drag out below")
        layout(QuickSize(rawValue:UserDefaults.standard.string(forKey:"cardSize") ?? "") ?? .medium)
        panel.center()
        panel.setFrameAutosaveName("ZSendQuickPanel")
    }

    func layout(_ next:QuickSize) {
        size = next
        sizes.selectItem(at:QuickSize.allCases.firstIndex(of:size)!)
        let w = size.dimensions.width, h = size.dimensions.height
        let top = panel.frame.maxY
        let left = panel.frame.minX
        panel.setContentSize(size.dimensions)
        let bounds = panel.screen?.visibleFrame ?? NSScreen.main?.visibleFrame ?? panel.frame
        panel.setFrameTopLeftPoint(NSPoint(x:max(bounds.minX,min(left,bounds.maxX-w)),y:min(bounds.maxY,max(top,bounds.minY+h))))
        brand.frame = NSRect(x:14,y:h-31,width:80,height:22)
        hide.frame = NSRect(x:w-34,y:h-30,width:22,height:20)
        sizes.frame = NSRect(x:w-134,y:h-33,width:96,height:24)
        let inputWidth = w-24-(size == .small ? 90 : 115)
        scroll.frame = NSRect(x:12,y:h-68,width:inputWidth,height:30)
        editor.minSize = scroll.contentSize
        editor.maxSize = NSSize(width:scroll.contentSize.width,height:CGFloat.greatestFiniteMagnitude)
        editor.setFrameSize(scroll.contentSize)
        editor.sizeToFit()
        paste.image = NSImage(systemSymbolName:"doc.on.clipboard",accessibilityDescription:tr("粘贴","Paste"))
        paste.imagePosition = size == .small ? .imageOnly : .noImage
        paste.toolTip = tr("粘贴","Paste")
        let pasteWidth:CGFloat = size == .small ? 30 : 55
        paste.frame = NSRect(x:w-69-pasteWidth,y:h-67,width:pasteWidth,height:26)
        saveButton.frame = NSRect(x:w-67,y:h-67,width:58,height:26)
        let half = (w-32)/2
        lan.frame = NSRect(x:12,y:h-111,width:half,height:35)
        zone.frame = NSRect(x:w/2+4,y:h-111,width:half,height:35)
        heading.frame = NSRect(x:13,y:h-134,width:w-26,height:17)
        placeRows()
        status.frame = NSRect(x:14,y:7,width:w-28,height:16)
    }

    func open(_ next:QuickSize? = nil, focus:Bool = true) {
        layout(next ?? size)
        UserDefaults.standard.set(size.rawValue,forKey:"cardSize")
        UserDefaults.standard.set(true,forKey:"cardVisible")
        NSApp.activate(ignoringOtherApps:true)
        panel.makeKeyAndOrderFront(nil)
        visibility?(true)
        if focus {panel.makeFirstResponder(editor)}
    }
    @objc func resize() {open(QuickSize.allCases[sizes.indexOfSelectedItem])}
    @objc func dismiss() {
        panel.orderOut(nil)
        visibility?(false)
        UserDefaults.standard.set(false,forKey:"cardVisible")
    }
    @objc func pasteText() {
        panel.makeFirstResponder(editor)
        editor.pasteAsPlainText(nil)
    }
    @objc func chooseLAN() {pick(true)}
    @objc func choose() {pick(false)}
    func pick(_ local:Bool) {
        guard remaining == 0, panel.attachedSheet == nil else {return}
        let picker = NSOpenPanel()
        picker.canChooseDirectories = false
        picker.allowsMultipleSelection = true
        picker.prompt = local ? tr("局域网发送","Send via LAN") : tr("上传","Upload")
        picker.beginSheetModal(for:panel) { result in
            if result == .OK {if local {self.send?(picker.urls)} else {self.files(picker.urls)}}
        }
    }
    @objc func save() {
        guard remaining == 0 else {return}
        guard !editor.string.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else {
            status.stringValue = tr("请先粘贴文本","Paste text first")
            return
        }
        snapshot = editor.string
        begin(1)
        submit?(snapshot,[])
    }
    private func files(_ urls:[URL]) {
        guard remaining == 0, !urls.isEmpty else {return}
        guard urls.allSatisfy({(try? $0.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile) == true}) else {
            status.stringValue = tr("文件夹请在主窗口上传","Upload folders in main window")
            return
        }
        begin(urls.count)
        submit?(nil,urls)
    }
    private func begin(_ count:Int) {
        failed = 0
        needsLogin = false
        remaining = count
        total = count
        zone.isEnabled = false
        saveButton.isEnabled = false
        status.stringValue = tr("上传中…","Uploading…")
    }
    func result(_ code:String) {
        guard remaining > 0 else {return}
        if code != "ok" {failed += 1}
        if code == "login" {needsLogin = true}
        remaining -= 1
        guard remaining == 0 else {return}
        if failed == 0 && editor.string == snapshot {editor.string = ""}
        snapshot = nil
        zone.isEnabled = true
        saveButton.isEnabled = true
        status.stringValue = needsLogin ? tr("请登录后重试","Sign in and retry") :
            failed > 0 ? tr("失败 \(failed)/\(total)，请重试","Failed \(failed)/\(total). Retry") :
            tr("已保存到云端 · \(total)","Saved to cloud · \(total)")
    }
}
