// Disposable GitHub macOS runner only. Decline only the first-run local network prompt.
import Cocoa
import Vision
guard CGPreflightPostEventAccess(), CGPreflightScreenCaptureAccess(), let screen = NSScreen.main else {
    print("Gallery UI unavailable: runner lacks event or screen access")
    exit(0)
}
func click(_ p:CGPoint, right:Bool=false) {
    CGEvent(mouseEventSource:nil,mouseType:.mouseMoved,mouseCursorPosition:p,mouseButton:.left)?.post(tap:.cghidEventTap)
    usleep(350000)
    for type:CGEventType in (right ? [.rightMouseDown,.rightMouseUp] : [.leftMouseDown,.leftMouseUp]) {
        CGEvent(mouseEventSource:nil,mouseType:type,mouseCursorPosition:p,mouseButton:right ? .right : .left)?.post(tap:.cghidEventTap)
        usleep(100000)
    }
    sleep(3)
}
func locate(_ term:String) -> CGPoint? {
    let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString+".png")
    defer {try? FileManager.default.removeItem(at:url)}
    let capture = Process()
    capture.executableURL = URL(fileURLWithPath:"/usr/sbin/screencapture")
    capture.arguments = ["-xm",url.path]
    do {try capture.run()} catch {return nil}
    capture.waitUntilExit()
    guard let image = NSImage(contentsOf:url)?.cgImage(forProposedRect:nil,context:nil,hints:nil) else {return nil}
    let request = VNRecognizeTextRequest()
    try? VNImageRequestHandler(cgImage:image).perform([request])
    for item in request.results ?? [] {
        guard let text = item.topCandidates(1).first?.string else {continue}
        print("OCR", text, Int(item.boundingBox.midX*screen.frame.width), Int((1-item.boundingBox.midY)*screen.frame.height))
        guard term == "LAN" ? text.contains("LAN") : text.localizedCaseInsensitiveContains(term) else {continue}
        return CGPoint(x:item.boundingBox.midX*screen.frame.width,y:(1-item.boundingBox.midY)*screen.frame.height)
    }
    return nil
}
if locate("local networks") != nil, let deny = locate("Don't Allow") ?? locate("Don’t Allow") { click(deny) }
click(CGPoint(x:30,y:120),right:true)
guard let edit = locate("Edit Widgets") else {print("No Edit Widgets menu detected");exit(0)}
click(edit)
print("Clicked Edit Widgets",edit)
sleep(55)
var field = locate("Search")
if field == nil {
    click(CGPoint(x:screen.frame.width - 40,y:14))
    if let edit = locate("Edit Widgets") { click(edit); sleep(4) }
    field = locate("Search")
}
if let search = field { click(search) }
else { print("Attempting keyboard search in focused gallery") }
for key:CGKeyCode in [6,1,14,45,2] {
    for down in [true,false] {CGEvent(keyboardEventSource:nil,virtualKey:key,keyDown:down)?.post(tap:.cghidEventTap)}
}
sleep(8)
_ = locate("ZSend gallery diagnostic")
guard let lan = locate("LAN"), locate("Cloud") != nil else {print("No ZSend preview confirmed");exit(0)}
print("Found LAN and Cloud in gallery search")
click(lan)
sleep(8)
_ = locate("ZSend gallery diagnostic")
_ = locate("XYZnever")
