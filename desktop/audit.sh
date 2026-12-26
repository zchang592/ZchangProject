set -eu
[[ "$GITHUB_ACTIONS" == true && "$CI_DISPOSABLE_MAC" == yes ]] || exit 2
sw_vers
# Hosted images unload the gallery agent by default. Restore it only inside this disposable VM.
if ! launchctl list com.apple.notificationcenterui >/dev/null 2>&1; then
  launchctl load -w /System/Library/LaunchAgents/com.apple.notificationcenterui.plist
fi
launchctl list com.apple.notificationcenterui | head -8
sleep 4
shasum -a 256 "$1"
app=/Applications/ZSend.app
ext=$app/Contents/PlugIns/ZSendWidget.appex
id=io.github.zchang592.zsend.widget
mount=$(mktemp -d)
hdiutil attach "$1" -readonly -nobrowse -mountpoint "$mount"
test ! -e "$app"
ditto "$mount/ZSend.app" "$app"
hdiutil detach "$mount"
python3 - "$app" "$ext" <<'PY'
import plistlib,subprocess,sys
app,ext=sys.argv[1:]
a,b=[plistlib.load(open(path+'/Contents/Info.plist','rb')) for path in (app,ext)]
assert a['CFBundleIdentifier']=='io.github.zchang592.zsend'
assert b['CFBundleIdentifier']==a['CFBundleIdentifier']+'.widget'
assert b['NSExtension']['NSExtensionPointIdentifier']=='com.apple.widgetkit-extension'
assert b['CFBundlePackageType']=='XPC!'
assert a['CFBundleVersion']==b['CFBundleVersion']
for arch in ('arm64','x86_64'):
    ent=plistlib.loads(subprocess.check_output(['codesign','-d','--arch',arch,'--entitlements',':-',ext]))
    assert ent['com.apple.security.app-sandbox'] is True
    print(arch,'sandbox verified')
PY
for obj in "$app" "$ext";do
 codesign --verify --deep --strict --verbose=2 "$obj"
 codesign -dv --verbose=2 "$obj" 2>&1 |grep -E 'Identifier|Signature|Format'
 codesign -d --entitlements - "$obj"
 plutil -p "$obj/Contents/Info.plist" |grep -E 'Identifier|Version|PackageType'
done
spctl -a -vv "$app" || true
bin="$ext/Contents/MacOS/ZSendWidget"
otool -l "$bin" |grep -A3 LC_MAIN
nm "$bin" |grep -E "NSExtensionMain| _main$" || true
open "$app"
sleep 10
pluginkit -m -A -D -vvv -i "$id" | tee registration.txt
grep -F "$ext" registration.txt
if [[ "$1" != old.dmg ]];then nm "$bin" |grep _NSExtensionMain;fi
osascript -e 'tell application "System Events" to get UI elements enabled' || true
swift -e 'import Cocoa; print("access",AXIsProcessTrusted(),CGPreflightScreenCaptureAccess(),CGPreflightPostEventAccess());print(NSScreen.main!.frame)'
osascript -e 'tell application "ZSend" to quit' || true
sleep 3
pgrep -x NotificationCenter || open -a NotificationCenter || true
sleep 3
swift desktop/gallery.swift || echo "Gallery automation not available"
if [[ "$1" != old.dmg ]];then "$app/Contents/MacOS/ZSend" --widget-status;fi
/usr/bin/log show --last 2m --style compact --info --predicate 'eventMessage CONTAINS[c] "zsend" AND (process == "chronod" OR process == "NotificationCenter" OR process == "widgetd" OR process == "runningboardd" OR process == "amfid" OR process == "pkd" OR process == "sandboxd")' |cut -c1-450 |tail -150
/usr/bin/log show --last 7m --style compact --info --predicate 'process == "ZSendWidget" OR (process == "chronod" AND eventMessage CONTAINS[c] "descriptor")' |grep -Ei 'error|fail|ZSend|query returned' |cut -c1-360 |tail -100
ls ~/Library/Logs/DiagnosticReports |grep ZSend || true
/usr/bin/log show --last 7m --style compact --info --predicate 'eventMessage CONTAINS[c] "zsend" OR process == "ZSendWidget"' |grep -iE 'chronod|WidgetKit|crash|fault|exception|ZSendWidget' |cut -c1-520 |tail -130
/usr/bin/log show --last 90s --style compact --info --predicate 'process == "NotificationCenter" OR process == "Dock" OR process == "Finder"' |grep -iE 'gallery|widgetediting|edit widgets|widgetgallery|widget gallery' |cut -c1-260 |tail -18
if [[ "$1" != old.dmg ]];then
  /usr/bin/log show --last 9m --style compact --info --predicate 'process == "chronod" OR process == "ZSendWidget"' | grep -i zsend >widget.log
  grep -F 'kind: ZSendQuick' widget.log | grep 'systemSmall, systemMedium, systemLarge'  >descriptor.txt
  test -s descriptor.txt
  for family in systemSmall systemMedium systemLarge;do
    grep -Fq "Request ended for ZSendQuick:$family - success." widget.log
  done
fi
