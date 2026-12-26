$ErrorActionPreference = 'Stop'
$v = (Get-Content desktop/VERSION).Trim()
New-Item -Type Directory -Path build/win,dist -Force | Out-Null
$pkg = 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3405.78/microsoft.web.webview2.1.0.3405.78.nupkg'
Invoke-WebRequest $pkg -OutFile build/view.zip
if ((Get-FileHash build/view.zip).Hash -ne 'D035807B2AABA871E8C014759626F566E96934E6CE6F0587056EE81D5228C373') {throw 'Package checksum'}
Expand-Archive build/view.zip -DestinationPath build/view
Copy-Item build/view/lib/net462/Microsoft.Web.WebView2.Core.dll,build/view/lib/net462/Microsoft.Web.WebView2.WinForms.dll,build/view/runtimes/win-x64/native/WebView2Loader.dll build/win/
Copy-Item desktop/ZSend.exe.config build/win/
Copy-Item desktop/web build/win/web -Recurse
Set-Content build/version.cs -Value "[assembly:System.Reflection.AssemblyVersion(`"$v.0`")]"
& "$env:windir/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo /codepage:65001 /optimize+ /platform:x64 /target:winexe /win32manifest:desktop\Windows.manifest /win32icon:desktop\icon.ico /out:build\win\ZSend.exe /r:Microsoft.VisualBasic.dll /r:System.Web.Extensions.dll /r:build\win\Microsoft.Web.WebView2.Core.dll /r:build\win\Microsoft.Web.WebView2.WinForms.dll desktop\Windows.cs desktop\Lan.cs build\version.cs
if ($LASTEXITCODE) {throw 'Compile failed'}
$iscc = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
if (!(Test-Path $iscc)) {choco install innosetup -y --no-progress}
& $iscc "/DVersion=$v" desktop/setup.iss
if ($LASTEXITCODE) {throw 'Packaging failed'}
$installer = (Resolve-Path "dist/*.exe").Path
$p = Start-Process -FilePath $installer -ArgumentList '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART' -Wait -PassThru
if ($p.ExitCode) {throw 'Installation failed'}
$exe = "$env:LOCALAPPDATA\Programs\ZSend\ZSend.exe"
foreach ($item in @(@("ZSendUpload","--upload"),@("ZSendDevice","--send"))) {
  $command = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey("Software\Classes\*\shell\$($item[0])\command")
  if (!$command -or $command.GetValue("") -ne ('"{0}" {1} "%1"' -f $exe,$item[1])) {throw "Missing Explorer command $($item[0])"}
  $command.Dispose()
  Write-Host "Verified Explorer command $($item[0])"
}
$env:ZSEND_BUILD_TEST = '1'
$proc = Start-Process -FilePath $exe -PassThru
for ($i=0; $i -lt 25; $i++) {
  Start-Sleep 1
  $proc.Refresh()
  if ($proc.HasExited -or $proc.MainWindowTitle -eq 'ZSend ready') {break}
}
if ($proc.HasExited) {throw 'Startup failed'}
Get-Process -Id $proc.Id | Select-Object ProcessName,WorkingSet64,MainWindowTitle
if ($proc.MainWindowTitle -ne 'ZSend ready') {throw 'WebView did not initialize'}
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class MonitorCheck {
    [DllImport("user32.dll")] public static extern IntPtr GetWindowDpiAwarenessContext(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern bool AreDpiAwarenessContextsEqual(IntPtr a,IntPtr b);
    [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr hwnd);
}
'@
$context = [MonitorCheck]::GetWindowDpiAwarenessContext($proc.MainWindowHandle)
if (![MonitorCheck]::AreDpiAwarenessContextsEqual($context,[IntPtr](-4))) {throw 'Per-monitor V2 is not active'}
Write-Host 'Verified PerMonitorV2, window DPI' ([MonitorCheck]::GetDpiForWindow($proc.MainWindowHandle))
Stop-Process -Id $proc.Id
