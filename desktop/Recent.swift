import Cocoa
import UniformTypeIdentifiers

struct Record:Decodable,Equatable {
    let id:String
    let title:String
    let name:String
    let kind:String
    let text:String?
}

typealias ExportFile = (String,URL,@escaping (Error?)->Void)->Void

final class RecentRow:NSView,NSDraggingSource,NSFilePromiseProviderDelegate {
    let label = NSTextField(labelWithString:"")
    let symbol = NSImageView()
    let handle = NSImageView()
    let record:Record
    let export:ExportFile
    init(_ item:Record, export:@escaping ExportFile) {
        record = item
        self.export = export
        super.init(frame:.zero)
        label.font = .systemFont(ofSize:12)
        label.lineBreakMode = .byTruncatingMiddle
        label.stringValue = item.title.components(separatedBy:.newlines).joined(separator:" ")
        symbol.image = NSImage(systemSymbolName:item.kind == "text" ? "text.alignleft" : (item.kind == "folder" ? "folder" : "doc"),accessibilityDescription:item.kind)
        handle.image = NSImage(systemSymbolName:"circle.grid.2x3.fill",accessibilityDescription:tr("拖出","Drag out"))
        handle.contentTintColor = .tertiaryLabelColor
        for view:NSView in [label,symbol,handle] {addSubview(view)}
        toolTip = label.stringValue
    }
    required init?(coder:NSCoder){fatalError()}
    override func layout(){
        super.layout()
        let y = (bounds.height-16)/2
        symbol.frame = NSRect(x:1,y:y,width:16,height:16)
        label.frame = NSRect(x:23,y:y,width:max(0,bounds.width-43),height:16)
        handle.frame = NSRect(x:bounds.width-14,y:y,width:12,height:16)
    }
    override func hitTest(_ point:NSPoint)->NSView? { super.hitTest(point) == nil ? nil : self }
    override func resetCursorRects(){addCursorRect(bounds,cursor:.openHand)}
    override func mouseDown(with event:NSEvent) {}
    override func mouseDragged(with event:NSEvent) {
        let writer:NSPasteboardWriting
        if let text = record.text {writer = text as NSString}
        else {
            let ext = (record.name as NSString).pathExtension
            let type = UTType(filenameExtension:ext) ?? .data
            writer = NSFilePromiseProvider(fileType:type.identifier,delegate:self)
        }
        let drag = NSDraggingItem(pasteboardWriter:writer)
        let image = NSImage(size:bounds.size)
        image.lockFocus()
        NSColor.windowBackgroundColor.setFill()
        NSBezierPath(roundedRect:bounds,xRadius:6,yRadius:6).fill()
        label.stringValue.draw(in:bounds.insetBy(dx:6,dy:3),withAttributes:[.foregroundColor:NSColor.labelColor,.font:NSFont.systemFont(ofSize:12)])
        image.unlockFocus()
        drag.setDraggingFrame(bounds,contents:image)
        beginDraggingSession(with:[drag],event:event,source:self)
    }
    func draggingSession(_ session:NSDraggingSession,sourceOperationMaskFor context:NSDraggingContext)->NSDragOperation {.copy}
    func filePromiseProvider(_ provider:NSFilePromiseProvider,fileNameForType fileType:String)->String {
        let name = record.name.replacingOccurrences(of:"/",with:"_").replacingOccurrences(of:":",with:"_")
        return name.isEmpty || name.hasPrefix(".") ? "ZSend-"+name : name
    }
    func filePromiseProvider(_ provider:NSFilePromiseProvider,writePromiseTo url:URL,completionHandler done:@escaping(Error?)->Void){
        DispatchQueue.main.async {self.export(self.record.id,url,done)}
    }
}
