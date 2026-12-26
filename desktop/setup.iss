[Setup]
AppId=io.github.zchang592.ZSend
AppName=ZSend
AppVersion={#Version}
VersionInfoVersion={#Version}.0
DefaultDirName={localappdata}\Programs\ZSend
PrivilegesRequired=lowest
ArchitecturesAllowed=x64
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\ZSend.exe
OutputDir=..\dist
OutputBaseFilename=ZSend-{#Version}-Windows-x64-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ChangesAssociations=yes
[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
[Files]
Source: "..\build\win\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
[Icons]
Name: "{userprograms}\ZSend"; Filename: "{app}\ZSend.exe"
[Registry]
Root: HKCU; Subkey: "Software\Classes\*\shell\ZSendUpload"; ValueType: string; ValueData: "ZSend · 上传到云端 / Upload to Cloud"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\*\shell\ZSendUpload"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\ZSend.exe"
Root: HKCU; Subkey: "Software\Classes\*\shell\ZSendUpload\command"; ValueType: string; ValueData: """{app}\ZSend.exe"" --upload ""%1"""
Root: HKCU; Subkey: "Software\Classes\*\shell\ZSendDevice"; ValueType: string; ValueData: "ZSend · 局域网发送 / Send via LAN"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\*\shell\ZSendDevice"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\ZSend.exe"
Root: HKCU; Subkey: "Software\Classes\*\shell\ZSendDevice\command"; ValueType: string; ValueData: """{app}\ZSend.exe"" --send ""%1"""
[Run]
Filename: "{app}\ZSend.exe"; Description: "Launch ZSend"; Flags: postinstall nowait skipifsilent
