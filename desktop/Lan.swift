import Cocoa

// One IPv4 multicast hop for discovery. Replies use the observed datagram source.
final class Nearby {
    private var fd:Int32 = -1
    private var reader:DispatchSourceRead?
    private var timer:Timer?
    private var group = sockaddr_in()
    private var hello = ""
    var deliver:((String,String)->Void)?
    private var sources = [String:Date]()
    func start(_ beacon:String) {
        stop()
        hello = beacon
        group.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        group.sin_family = sa_family_t(AF_INET)
        group.sin_port = UInt16(46873).bigEndian
        group.sin_addr.s_addr = inet_addr("239.255.90.32")
        fd = socket(AF_INET,SOCK_DGRAM,0)
        guard fd >= 0 else {return}
        var yes:Int32 = 1
        for opt in [SO_REUSEADDR,SO_REUSEPORT] {setsockopt(fd,SOL_SOCKET,opt,&yes,4)}
        var ttl:UInt8 = 1
        setsockopt(fd,IPPROTO_IP,IP_MULTICAST_TTL,&ttl,1)
        var local = group
        local.sin_addr.s_addr = INADDR_ANY
        var member = ip_mreq(imr_multiaddr:group.sin_addr,imr_interface:local.sin_addr)
        let ok = withUnsafePointer(to:&local) { p in
            p.withMemoryRebound(to:sockaddr.self,capacity:1) { Darwin.bind(fd,$0,socklen_t(MemoryLayout<sockaddr_in>.size)) }
        }
        guard ok == 0, setsockopt(fd,IPPROTO_IP,IP_ADD_MEMBERSHIP,&member,socklen_t(MemoryLayout<ip_mreq>.size)) == 0 else {
            stop(); deliver?("error","");return
        }
        _ = fcntl(fd,F_SETFL,O_NONBLOCK)
        let source = DispatchSource.makeReadSource(fileDescriptor:fd,queue:.main)
        source.setEventHandler { [weak self] in self?.read() }
        reader = source
        source.resume()
        send("",hello)
        timer = Timer.scheduledTimer(withTimeInterval:4,repeats:true) { [weak self] _ in
            guard let self else {return}
            self.sources = self.sources.filter { $0.value.timeIntervalSinceNow > -20 }
            self.send("",self.hello)
        }
    }
    func stop() {
        timer?.invalidate()
        reader?.cancel()
        reader = nil
        if fd >= 0 {Darwin.close(fd);fd = -1}
        sources.removeAll()
    }
    func read() {
        var bytes = [UInt8](repeating:0,count:16385)
        var addr = sockaddr_in()
        var len = socklen_t(MemoryLayout<sockaddr_in>.size)
        let n = withUnsafeMutablePointer(to:&addr) { p in
            p.withMemoryRebound(to:sockaddr.self,capacity:1) {recvfrom(fd,&bytes,16385,0,$0,&len)}
        }
        guard n > 0,n <= 16384,addr.sin_port == group.sin_port,
              let packet = String(bytes:bytes.prefix(n),encoding:.utf8),packet != hello,packet.hasPrefix("ZS1 ") else {return}
        let ip = String(cString:inet_ntoa(addr.sin_addr))
        guard sources.count < 256 || sources[ip] != nil else {return}
        sources[ip] = Date()
        deliver?(ip,packet)
    }
    func send(_ ip:String,_ packet:String) {
        guard fd >= 0,packet.utf8.count <= 16384 else {return}
        var dest = group
        if !ip.isEmpty {
            guard sources[ip] != nil else {return}
            dest.sin_addr.s_addr = inet_addr(ip)
        }
        let data = Data(packet.utf8)
        _ = withUnsafePointer(to:&dest) { p in
            p.withMemoryRebound(to:sockaddr.self,capacity:1) { address in
                data.withUnsafeBytes { sendto(fd,$0.baseAddress,$0.count,0,address,socklen_t(MemoryLayout<sockaddr_in>.size)) }
            }
        }
    }
}
