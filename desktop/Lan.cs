using System;
using System.Net;
using System.Net.Sockets;
using System.Net.NetworkInformation;
using System.Text;
using System.Collections.Generic;
using System.Windows.Forms;

sealed class Nearby {
    sealed class Link {
        public int Index;
        public IPAddress Address, Broadcast;
        public uint Mask, Network;
        public bool Contains(IPAddress address){
            return !Address.Equals(address) && !Broadcast.Equals(address) &&
                (BitConverter.ToUInt32(address.GetAddressBytes(),0)&Mask)==Network;
        }
    }
    readonly IPEndPoint group = new IPEndPoint(IPAddress.Parse("239.255.90.32"),46873);
    readonly Timer timer = new Timer { Interval=4000 };
    readonly Dictionary<string,DateTime> sources = new Dictionary<string,DateTime>();
    readonly Dictionary<string,Link> links = new Dictionary<string,Link>();
    UdpClient socket;
    string hello;
    public Action<string,string> Deliver;
    public Action<string> Addresses;
    string lastAddresses;
    public Nearby(){timer.Tick += (s,e)=>Tick();}
    public void Stop(){
        timer.Stop();
        if(socket!=null) socket.Close();
        socket=null;
        links.Clear();
        routes.Clear();
        lastAddresses=null;
        sources.Clear();
    }
    public void Start(string beacon){
        Stop();
        hello=beacon;
        Tick();
        timer.Start();
    }
    void Tick(){
        foreach(var ip in new List<string>(sources.Keys))
            if((DateTime.UtcNow-sources[ip]).TotalSeconds>20) sources.Remove(ip);
        if(socket==null){
            try {
                socket=new UdpClient(AddressFamily.InterNetwork);
                socket.Client.SetSocketOption(SocketOptionLevel.Socket,SocketOptionName.ReuseAddress,true);
                socket.EnableBroadcast=true;
                socket.Client.SetSocketOption(SocketOptionLevel.IP,SocketOptionName.MulticastTimeToLive,1);
                socket.Client.Bind(new IPEndPoint(IPAddress.Any,group.Port));
                Read(socket);
            } catch(SocketException){
                if(socket!=null) socket.Close();
                socket=null;
                Deliver("error","");
                return;
            }
        }
        var current=new Dictionary<string,Link>();
        try {
            foreach(var adapter in NetworkInterface.GetAllNetworkInterfaces()){
                var kind=adapter.NetworkInterfaceType;
                if(adapter.OperationalStatus!=OperationalStatus.Up ||
                   kind==NetworkInterfaceType.Loopback || kind==NetworkInterfaceType.Tunnel ||
                   kind==NetworkInterfaceType.Ppp || !adapter.Supports(NetworkInterfaceComponent.IPv4)) continue;
                try {
                    var props=adapter.GetIPProperties();
                    var ipv4=props.GetIPv4Properties();
                    if(ipv4==null) continue;
                    foreach(var unicast in props.UnicastAddresses){
                        var addr=unicast.Address;
                        if(addr.AddressFamily!=AddressFamily.InterNetwork || IPAddress.IsLoopback(addr) || unicast.IPv4Mask==null) continue;
                        uint mask=BitConverter.ToUInt32(unicast.IPv4Mask.GetAddressBytes(),0);
                        if(mask==0 || mask==0xffffffff || mask==0xfeffffff) continue;
                        uint network=BitConverter.ToUInt32(addr.GetAddressBytes(),0)&mask;
                        current[ipv4.Index+"/"+addr+"/"+mask]=new Link{
                            Index=ipv4.Index, Address=addr, Mask=mask, Network=network,
                            Broadcast=new IPAddress(BitConverter.GetBytes(network | ~mask))};
                    }
                } catch(NetworkInformationException){}
            }
        } catch(NetworkInformationException){return;}
        foreach(var key in new List<string>(links.Keys)){
            if(current.ContainsKey(key)) continue;
            Membership(links[key],SocketOptionName.DropMembership);
            links.Remove(key);
        }
        byte[] data=Encoding.UTF8.GetBytes(hello);
        foreach(var pair in current){
            var link=pair.Value;
            if(!links.ContainsKey(pair.Key) && Membership(link,SocketOptionName.AddMembership))
                links.Add(pair.Key,link);
            try {
                socket.Client.SetSocketOption(SocketOptionLevel.IP,SocketOptionName.MulticastInterface,link.Address.GetAddressBytes());
                socket.Send(data,data.Length,group);
            } catch(SocketException){}
            Transmit(link,link.Broadcast,data);
        }
        // Broadcast still works on interfaces without multicast support.
        routes=current;
        var addresses=new List<string>();
        foreach(var link in current.Values) addresses.Add(link.Address.ToString());
        addresses.Sort();
        string next=String.Join(",",addresses.ToArray());
        if(next!=lastAddresses && Addresses!=null) Addresses(next);
        lastAddresses=next;
    }
    Dictionary<string,Link> routes=new Dictionary<string,Link>();
    bool Membership(Link link,SocketOptionName option){
        try{
            socket.Client.SetSocketOption(SocketOptionLevel.IP,option,new MulticastOption(group.Address,link.Address));
            return true;
        } catch(SocketException){return false;}
    }
    Link Route(IPAddress address){
        Link best=null;
        foreach(var link in routes.Values)
            if(link.Contains(address) && (best==null || (link.Mask & best.Mask)==best.Mask)) best=link;
        return best;
    }
    async void Read(UdpClient client){
        while(socket==client){
            try{
                var result=await client.ReceiveAsync();
                if(socket!=client || result.Buffer.Length>16384 || result.RemoteEndPoint.Port!=group.Port ||
                   Route(result.RemoteEndPoint.Address)==null) continue;
                string packet=Encoding.UTF8.GetString(result.Buffer);
                if(packet==hello || !packet.StartsWith("ZS1 ",StringComparison.Ordinal)) continue;
                string ip=result.RemoteEndPoint.Address.ToString();
                if(sources.Count>=256 && !sources.ContainsKey(ip)) continue;
                sources[ip]=DateTime.UtcNow;
                Deliver(ip,packet);continue;
            } catch(ObjectDisposedException){return;}
              catch(SocketException){}
            await System.Threading.Tasks.Task.Delay(300);
        }
    }
    void Transmit(Link link,IPAddress ip,byte[] data){
        // Winsock IP_UNICAST_IF takes the interface index in network byte order.
        const SocketOptionName unicastIf=(SocketOptionName)31;
        try {
            socket.Client.SetSocketOption(SocketOptionLevel.IP,unicastIf,IPAddress.HostToNetworkOrder(link.Index));
            socket.Send(data,data.Length,new IPEndPoint(ip,group.Port));
        } catch(SocketException){}
    }
    public void Send(string ip,string packet){
        if(socket==null || !sources.ContainsKey(ip)) return;
        byte[] data=Encoding.UTF8.GetBytes(packet);
        var address=IPAddress.Parse(ip);
        var route=Route(address);
        if(data.Length<=16384 && route!=null) Transmit(route,address,data);
    }
}
