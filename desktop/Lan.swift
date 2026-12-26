import Cocoa

// Bind discovery and replies to the same local interface, independent of the
// default route. Only directly attached IPv4 broadcast networks participate.
private struct LANLink:Hashable {
    let index:UInt32
    let address:UInt32
    let mask:UInt32
    var broadcast:UInt32 {address | ~mask}
    func contains(_ ip:UInt32)->Bool {
        ip != address && ip != broadcast && (ip & mask) == (address & mask)
    }
    static func current()->Set<LANLink> {
        var head:UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&head) == 0,let first = head else {return []}
        defer {freeifaddrs(first)}
        var links = Set<LANLink>()
        var node:UnsafeMutablePointer<ifaddrs>? = first
        while let p = node {
            let item = p.pointee
            node = item.ifa_next
            let flags = Int32(bitPattern:item.ifa_flags)
            guard flags & Int32(IFF_UP) != 0,flags & Int32(IFF_BROADCAST) != 0,
                  flags & Int32(IFF_LOOPBACK | IFF_POINTOPOINT) == 0,
                  let a = item.ifa_addr,let m = item.ifa_netmask,
                  a.pointee.sa_family == sa_family_t(AF_INET) else {continue}
            let index = if_nametoindex(item.ifa_name)
            let ip = a.withMemoryRebound(to:sockaddr_in.self,capacity:1){$0.pointee.sin_addr.s_addr}
            let mask = m.withMemoryRebound(to:sockaddr_in.self,capacity:1){$0.pointee.sin_addr.s_addr}
            if index != 0 && mask != 0 && mask.nonzeroBitCount < 31 {
                links.insert(LANLink(index:index,address:ip,mask:mask))
            }
        }
        return links
    }
}

final class Nearby {
    private var readers = [LANLink:DispatchSourceRead]()
    private var timer:Timer?
    private let group = inet_addr("239.255.90.32")
    private let port = UInt16(46873).bigEndian
    private var hello = ""
    var addresses:((String)->Void)?
    private var lastAddresses:String?
    var deliver:((String,String)->Void)?
    private var sources = [String:(LANLink,Date)]()

    func start(_ beacon:String) {
        stop()
        hello = beacon
        tick()
        timer = Timer.scheduledTimer(withTimeInterval:4,repeats:true){[weak self] _ in self?.tick()}
    }
    private func tick(){
        let links = LANLink.current()
        let next = links.map {String(cString:inet_ntoa(in_addr(s_addr:$0.address)))}.sorted().joined(separator:",")
        if next != lastAddresses {addresses?(next);lastAddresses = next}
        for link in Set(readers.keys).subtracting(links) {readers.removeValue(forKey:link)?.cancel()}
        for link in links where readers[link] == nil {openLink(link)}
        sources = sources.filter {links.contains($0.value.0) && $0.value.1.timeIntervalSinceNow > -20}
        for (link,reader) in readers {
            write(Int32(reader.handle),group,hello)
            write(Int32(reader.handle),link.broadcast,hello)
        }
    }
    private func openLink(_ link:LANLink){
        let fd = socket(AF_INET,SOCK_DGRAM,0)
        guard fd >= 0 else {return}
        var yes:Int32 = 1
        for opt in [SO_REUSEADDR,SO_REUSEPORT,SO_BROADCAST] {setsockopt(fd,SOL_SOCKET,opt,&yes,4)}
        var index = link.index
        var ttl:UInt8 = 1
        setsockopt(fd,IPPROTO_IP,IP_MULTICAST_TTL,&ttl,1)
        var local = endpoint(INADDR_ANY)
        let length = socklen_t(MemoryLayout<sockaddr_in>.size)
        guard setsockopt(fd,IPPROTO_IP,IP_BOUND_IF,&index,4) == 0,
              withUnsafePointer(to:&local,{ p in
                  p.withMemoryRebound(to:sockaddr.self,capacity:1){Darwin.bind(fd,$0,length)}
              }) == 0 else {Darwin.close(fd);return}
        var ip = in_addr(s_addr:link.address)
        var member = ip_mreq(imr_multiaddr:in_addr(s_addr:group),imr_interface:ip)
        setsockopt(fd,IPPROTO_IP,IP_MULTICAST_IF,&ip,4)
        setsockopt(fd,IPPROTO_IP,IP_ADD_MEMBERSHIP,&member,socklen_t(MemoryLayout<ip_mreq>.size))
        _ = fcntl(fd,F_SETFL,O_NONBLOCK)
        let source = DispatchSource.makeReadSource(fileDescriptor:fd,queue:.main)
        source.setEventHandler { [weak self] in self?.read(fd,link) }
        source.setCancelHandler {Darwin.close(fd)}
        readers[link] = source
        source.resume()
    }
    func stop(){
        lastAddresses = nil
        timer?.invalidate()
        for source in readers.values {source.cancel()}
        readers.removeAll()
        sources.removeAll()
    }
    private func endpoint(_ ip:UInt32)->sockaddr_in {
        var addr = sockaddr_in()
        addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        addr.sin_family = sa_family_t(AF_INET)
        addr.sin_port = port
        addr.sin_addr.s_addr = ip
        return addr
    }
    private func read(_ fd:Int32,_ link:LANLink){
        var bytes = [UInt8](repeating:0,count:16385)
        var addr = sockaddr_in()
        var len = socklen_t(MemoryLayout<sockaddr_in>.size)
        let n = withUnsafeMutablePointer(to:&addr) { p in
            p.withMemoryRebound(to:sockaddr.self,capacity:1) {recvfrom(fd,&bytes,16385,0,$0,&len)}
        }
        guard n > 0,n <= 16384,addr.sin_port == port,link.contains(addr.sin_addr.s_addr),
              let packet = String(bytes:bytes.prefix(n),encoding:.utf8),packet != hello,packet.hasPrefix("ZS1 ") else {return}
        let ip = String(cString:inet_ntoa(addr.sin_addr))
        guard sources.count < 256 || sources[ip] != nil else {return}
        sources[ip] = (link,Date())
        deliver?(ip,packet)
    }
    func send(_ ip:String,_ packet:String){
        guard let (link,_) = sources[ip],let reader = readers[link] else {return}
        write(Int32(reader.handle),inet_addr(ip),packet)
    }
    private func write(_ fd:Int32,_ ip:UInt32,_ packet:String){
        guard packet.utf8.count <= 16384 else {return}
        var dest = endpoint(ip)
        let data = Data(packet.utf8)
        _ = withUnsafePointer(to:&dest) { p in
            p.withMemoryRebound(to:sockaddr.self,capacity:1) { address in
                data.withUnsafeBytes { sendto(fd,$0.baseAddress,$0.count,0,address,socklen_t(MemoryLayout<sockaddr_in>.size)) }
            }
        }
    }
}
