using System;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Collections.Generic;
using System.Windows.Forms;

sealed class Nearby {
    readonly IPEndPoint group = new IPEndPoint(IPAddress.Parse("239.255.90.32"),46873);
    readonly Timer timer = new Timer { Interval=4000 };
    readonly Dictionary<string,DateTime> sources = new Dictionary<string,DateTime>();
    UdpClient socket;
    string hello;
    public Action<string,string> Deliver;
    public Nearby(){
        timer.Tick += (s,e)=>{
            foreach(var ip in new List<string>(sources.Keys))
                if((DateTime.UtcNow-sources[ip]).TotalSeconds>20) sources.Remove(ip);
            Send("",hello);
        };
    }
    public void Stop(){
        timer.Stop();
        if(socket!=null) socket.Close();
        socket=null;
        sources.Clear();
    }
    public void Start(string beacon){
        Stop();
        hello=beacon;
        try {
            socket=new UdpClient(AddressFamily.InterNetwork);
            socket.Client.SetSocketOption(SocketOptionLevel.Socket,SocketOptionName.ReuseAddress,true);
            socket.Client.Bind(new IPEndPoint(IPAddress.Any,group.Port));
            socket.JoinMulticastGroup(group.Address,1);
            Read(socket);
            Send("",hello);
            timer.Start();
        } catch(SocketException){Stop();Deliver("error","");}
    }
    async void Read(UdpClient client){
        while(socket==client){
            try{
                var result=await client.ReceiveAsync();
                if(socket!=client || result.Buffer.Length>16384 || result.RemoteEndPoint.Port!=group.Port) continue;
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
    public void Send(string ip,string packet){
        if(socket==null || (ip!="" && !sources.ContainsKey(ip))) return;
        byte[] data=Encoding.UTF8.GetBytes(packet);
        if(data.Length>16384) return;
        try {socket.Send(data,data.Length,ip=="" ? group : new IPEndPoint(IPAddress.Parse(ip),group.Port));}
        catch(SocketException){}
    }
}
