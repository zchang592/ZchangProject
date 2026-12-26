using System;
using System.Collections.Generic;
using System.Globalization;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.VisualBasic.ApplicationServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly:System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.8")]

class SingleApp : WindowsFormsApplicationBase {
    SingleApp() { IsSingleInstance = true; }
    [STAThread]
    static void Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        new SingleApp().Run(args);
    }
    protected override void OnCreateMainForm() {
        var agent = new Agent();
        MainForm = agent;
        agent.Enqueue(CommandLineArgs);
    }
    protected override void OnStartupNextInstance(StartupNextInstanceEventArgs e) {
        ((Agent)MainForm).Enqueue(e.CommandLine);
    }
}
class Agent : Form {
    const string Home = "https://zsend.invalid/index.html";
    readonly WebView2 view = new WebView2();
    readonly NotifyIcon tray = new NotifyIcon();
    readonly Queue<Tuple<string,string>> pending = new Queue<Tuple<string,string>>();
    bool ready, sending, quitting;
    static string T(string zh,string en) {
        return CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "zh" ? zh : en;
    }
    readonly Nearby nearby = new Nearby();
    const string Prefs = @"HKEY_CURRENT_USER\Software\ZSend";
    string Folder {
        get {
            string downloads = Microsoft.Win32.Registry.GetValue(
                @"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders",
                "{374DE290-123F-4565-9164-39C4925E467B}",null) as string;
            return Microsoft.Win32.Registry.GetValue(Prefs,"Folder",null) as string ??
                downloads ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),"Downloads");
        }
    }
    void Post(params string[] args){
        if(ready && !IsDisposed) view.CoreWebView2.PostWebMessageAsString(new JavaScriptSerializer().Serialize(args));
    }
    string saving;
    void Download(object sender, CoreWebView2DownloadStartingEventArgs e){
        if(saving==null || !e.DownloadOperation.Uri.StartsWith("blob:")) return;
        string token=saving;
        saving=null;
        try{
            Directory.CreateDirectory(Folder);
            string name=Path.GetFileName(e.ResultFilePath);
            if(name.IndexOfAny(Path.GetInvalidFileNameChars())>=0 || String.IsNullOrWhiteSpace(name)) throw new IOException();
            string path=Path.Combine(Folder,name);
            if(File.Exists(path) || Directory.Exists(path))
                path=Path.Combine(Folder,Guid.NewGuid().ToString("N")+"-"+name);
            e.ResultFilePath=path;
            e.Handled=true;
            var op=e.DownloadOperation;
            op.StateChanged+=(o,a)=>{
                if(op.State==CoreWebView2DownloadState.Completed) Post("saved",token);
                if(op.State==CoreWebView2DownloadState.Interrupted) Post("failed",token);
            };
        } catch(Exception){e.Cancel=true;Post("failed",token);}
    }
    bool Command(string cmd){
        if(cmd.StartsWith("beacon:")) nearby.Start(cmd.Substring(7));
        else if(cmd=="offline") nearby.Stop();
        else if(cmd.StartsWith("udp:")){
            var pair=cmd.Substring(4).Split(new[]{' '},2);
            if(pair.Length==2) nearby.Send(pair[0],pair[1]);
        }
        else if(cmd.StartsWith("save:")) saving=cmd.Substring(5);
        else if(cmd=="trayOff") tray.Visible=false;
        else if(cmd=="trayOn") tray.Visible=true;
        else if(cmd=="hide") Close();
        else if(cmd=="quit"){quitting=true;Close();}
        else if(cmd=="folder" || cmd=="resetFolder" || cmd=="prefs"){
            if(cmd=="folder") using(var dlg=new FolderBrowserDialog()){
                dlg.SelectedPath=Folder;
                if(dlg.ShowDialog(this)==DialogResult.OK) Microsoft.Win32.Registry.SetValue(Prefs,"Folder",dlg.SelectedPath);
            }
            if(cmd=="resetFolder") using(var key=Microsoft.Win32.Registry.CurrentUser.CreateSubKey(@"Software\ZSend")) key.DeleteValue("Folder",false);
            Post("folder",Folder);
        }
        else return false;
        return true;
    }
    bool expanded;
    static int Pixels(int logical, int dpi) {
        return (int)Math.Round(logical * dpi / 96.0,MidpointRounding.AwayFromZero);
    }
    void FitWindow() {
        if(IsDisposed || WindowState!=FormWindowState.Normal) return;
        int dpi=DeviceDpi;
        var work=Screen.FromControl(this).WorkingArea;
        var chrome=Size-ClientSize;
        ClientSize=new Size(Math.Min(Pixels(420,dpi),Math.Max(1,work.Width-chrome.Width)),
            Math.Min(Pixels(expanded?720:490,dpi),Math.Max(1,work.Height-chrome.Height)));
        Left=Math.Max(work.Left,Math.Min(Left,work.Right-Width));
        Top=Math.Max(work.Top,Math.Min(Top,work.Bottom-Height));
    }
    public Agent() {
        Text = "ZSend";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        AutoScaleMode=AutoScaleMode.None;
        ClientSize = new Size(Pixels(420,DeviceDpi),Pixels(490,DeviceDpi));
        Load += (s,e)=>FitWindow();
        DpiChanged += (s,e)=>BeginInvoke(new Action(FitWindow));
        tray.Text = "ZSend";
        tray.Icon = Icon;
        tray.ContextMenuStrip = new ContextMenuStrip();
        tray.ContextMenuStrip.Items.Add(T("打开 ZSend","Open ZSend"), null, (s,e)=>Restore());
        tray.ContextMenuStrip.Items.Add(T("退出","Quit"), null, (s,e)=>{ quitting = true; Close(); });
        tray.MouseClick += (s,e)=>{ if(e.Button == MouseButtons.Left) Restore(); };
        tray.Visible = true;
        FormClosing += (s,e)=>{
            if (!quitting && e.CloseReason == CloseReason.UserClosing) {
                e.Cancel = true;
                Hide();
                if (view.CoreWebView2 != null)
                    view.CoreWebView2.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Low;
            }
        };
        FormClosed += (s,e)=>{nearby.Stop();tray.Dispose();};
        view.Dock = DockStyle.Fill;
        Controls.Add(view);
        Shown += async (s,e)=>{
            try {
                var data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"ZSend","Profile");
                var env = await CoreWebView2Environment.CreateAsync(null,data);
                await view.EnsureCoreWebView2Async(env);
                var core = view.CoreWebView2;
                core.Settings.AreDevToolsEnabled = false;
                core.Settings.IsZoomControlEnabled = false;
                core.SetVirtualHostNameToFolderMapping("zsend.invalid",Path.Combine(Application.StartupPath,"web"),CoreWebView2HostResourceAccessKind.DenyCors);
                core.NavigationStarting += (sender,a)=>{ if (a.Uri != Home) a.Cancel = true; else ready = false; };
                core.NewWindowRequested += (sender,a)=>a.Handled = true;
                nearby.Addresses=ips=>Post("addresses",ips);
                nearby.Deliver=(ip,packet)=>Post("packet",ip,packet);
                core.DownloadStarting+=Download;
                core.WebMessageReceived += (sender,a)=>{
                    if(a.Source != Home) return;
                    var cmd = a.TryGetWebMessageAsString();
                    if(Command(cmd)) return;
                    if(cmd=="identified") {
                        if(Environment.GetEnvironmentVariable("ZSEND_BUILD_TEST")=="1") view.ExecuteScriptAsync("void window.ztest()");
                        return;
                    }
                    if(cmd=="tested"){Text="ZSend ready";return;}
                    if(cmd == "incoming") {
                        if(!tray.Visible && !Visible) view.ExecuteScriptAsync("document.getElementById('incoming').close()");
                        else Restore();
                        return;
                    }
                    if(cmd == "ready") {
                        ready = true; Drain();

                    }
                    else if(cmd=="compact" || cmd=="expand") {
                        expanded=cmd=="expand";
                        FitWindow();
                    }
                };
                core.Navigate(Home);
            } catch(Exception ex) {
                MessageBox.Show(T("需要 Microsoft Edge WebView2 运行时。","Microsoft Edge WebView2 Runtime required.")+"\n"+ex.Message,"ZSend");
                quitting = true; Close();
            }
        };
    }
    void Restore() {
        if(view.CoreWebView2 != null) view.CoreWebView2.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Normal;
        Show(); WindowState = FormWindowState.Normal; FitWindow(); Activate();
    }
    public void Enqueue(IList<string> args) {
        if (Visible || ready) Restore();
        if (args.Count == 2 && (args[0]=="--upload" || args[0]=="--send") && File.Exists(args[1]))
            pending.Enqueue(Tuple.Create(args[0].Substring(2),args[1]));
        Drain();
    }
    Task<string> Bridge(string cmd, string value) {
        return view.ExecuteScriptAsync("window.zsend('"+cmd+"',"+new JavaScriptSerializer().Serialize(value)+")");
    }
    async void Drain() {
        if(!ready || sending) return;
        sending = true;
        try {
            while (pending.Count > 0 && ready) {
                var item = pending.Dequeue();
                bool failed = false;
                try {
                    using(var stream = File.OpenRead(item.Item2)) {
                        var bytes = new byte[196608];
                        int n;
                        await Bridge("start","");
                        while((n = await stream.ReadAsync(bytes,0,bytes.Length)) > 0)
                            await Bridge("chunk",Convert.ToBase64String(bytes,0,n));
                        await Bridge(item.Item1,Path.GetFileName(item.Item2));
                    }
                } catch(Exception) {failed = true;}
                if(failed && !IsDisposed && ready) await Bridge("error","");
            }
        } finally { sending = false; }
    }
}
