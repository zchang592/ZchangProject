"""Build installable Finder Quick Actions using Automator's Run Shell Script."""
from pathlib import Path
from plistlib import dumps, loads
from uuid import uuid4
import sys

for mode, title in [('cloud','ZSend - Upload to Cloud'),('lan','ZSend - Send via LAN')]:
    root=Path(sys.argv[1],title+'.workflow','Contents')
    root.mkdir(parents=True,exist_ok=True)
    info=dict(NSServices=[dict(NSMenuItem={'default':title}, NSMessage='runWorkflowAsService',
              NSSendFileTypes=['public.item'],NSRequiredContext={'NSApplicationIdentifier':'com.apple.finder'})])
    action=dict(AMAccepts=dict(Container='List',Optional=True,Types=['com.apple.cocoa.string']),
        AMProvides=dict(Container='List',Types=['com.apple.cocoa.string']),
        AMActionVersion='2.0.3',AMApplication=['Automator'],AMBundleVersion='2.0.3',
        AMParameterProperties={k:{} for k in ('COMMAND_STRING','inputMethod','shell','source','CheckedForUserDefaultShell')},
        ActionBundlePath='/System/Library/Automator/Run Shell Script.action',
        ActionName='Run Shell Script',BundleIdentifier='com.apple.RunShellScript',
        ClassName='RunShellScriptAction',InputUUID=str(uuid4()),OutputUUID=str(uuid4()),UUID=str(uuid4()),
        isViewVisible=True,location='253.5:305',parameters=dict(
            COMMAND_STRING=f'exec /Applications/ZSend.app/Contents/Helpers/zsend-action {mode} "$@"',
            shell='/bin/zsh',inputMethod=1,source='',CheckedForUserDefaultShell=True))
    meta=dict(applicationBundleIDsByPath={'/System/Library/CoreServices/Finder.app':'com.apple.finder'},
        applicationPaths=['/System/Library/CoreServices/Finder.app'],inputTypeIdentifier='com.apple.Automator.fileSystemObject',
        outputTypeIdentifier='com.apple.Automator.nothing',serviceInputTypeIdentifier='com.apple.Automator.fileSystemObject',
        serviceOutputTypeIdentifier='com.apple.Automator.nothing',serviceApplicationBundleID='com.apple.finder',
        serviceApplicationPath='/System/Library/CoreServices/Finder.app',serviceProcessesInput=False,
        workflowTypeIdentifier='com.apple.Automator.servicesMenu',presentationMode=11)
    workflow=dict(AMApplicationBuild='523',AMApplicationVersion='2.10',AMDocumentVersion='2',
                  actions=[dict(action=action,isViewVisible=True)],connectors={},workflowMetaData=meta)
    for name,value in [('Info.plist',info),('document.wflow',workflow)]:
        (root/name).write_bytes(dumps(value))
        assert loads((root/name).read_bytes())==value
