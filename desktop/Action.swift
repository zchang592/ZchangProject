import Cocoa

// Shell entry point for Shortcuts and Finder workflows. File URLs stay on a
// unique local pasteboard. Only a user-invoked macOS Service reads them.
let args = CommandLine.arguments
guard args.count > 2,["cloud","lan"].contains(args[1]) else {
    fputs("Usage: zsend-action cloud|lan file ...\n",stderr)
    exit(64)
}
let files = args.dropFirst(2).map { URL(fileURLWithPath:$0) }
guard files.allSatisfy({(try? $0.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile) == true}) else {
    fputs("Choose regular files. For folders use ZSend.\n",stderr)
    exit(66)
}
_ = NSApplication.shared
NSUpdateDynamicServices()
let board = NSPasteboard.withUniqueName()
let service = args[1] == "cloud" ? "ZSend - Upload to Cloud" : "ZSend - Send via LAN"
let sent = board.writeObjects(files as [NSURL]) && NSPerformService(service,board)
board.releaseGlobally()
if !sent {
    fputs("Open ZSend from Applications and enable its Finder services.\n",stderr)
    exit(1)
}
