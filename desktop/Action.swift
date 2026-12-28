import Cocoa

// Shell entry point for Shortcuts and Finder workflows. File URLs stay on a
// unique local pasteboard. Only a user-invoked macOS Service reads them.
let args = CommandLine.arguments
guard args.count > 2,["cloud","lan"].contains(args[1]) else {
    fputs("Usage: zsend-action cloud|lan file ...\n",stderr)
    exit(64)
}
let files = args.dropFirst(2).map { URL(fileURLWithPath:$0) }
guard files.allSatisfy({ url in
    guard let values = try? url.resourceValues(forKeys:[.isRegularFileKey,.isDirectoryKey,.isSymbolicLinkKey]),
          values.isSymbolicLink != true else {return false}
    return values.isRegularFile == true || values.isDirectory == true
}) else {
    fputs("Choose files or folders without symbolic links.\n",stderr)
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
