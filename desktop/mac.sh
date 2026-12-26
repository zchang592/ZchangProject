set -eu
v=$(cat desktop/VERSION)
root=build/Mac
app=$root/ZSend.app
ext=$app/Contents/PlugIns/ZSendWidget.appex
mkdir -p "$app/Contents/"{MacOS,Resources,Helpers} "$ext/Contents/MacOS" dist
cp -R desktop/web "$app/Contents/Resources/"
python3 - "$app" "$ext" "$v" <<'PY'
import sys,plistlib
app,ext,v=sys.argv[1:]
base=dict(CFBundleSupportedPlatforms=["MacOSX"],CFBundleDevelopmentRegion="en",CFBundleShortVersionString=v,CFBundleVersion=v,CFBundleInfoDictionaryVersion="6.0",LSMinimumSystemVersion="14.0")
for path,name,suffix,kind in [(app,"ZSend","","APPL"),(ext,"ZSendWidget",".widget","XPC!")]:
 d=dict(base,CFBundleName=name,CFBundleDisplayName="ZSend",CFBundleExecutable=name,CFBundlePackageType=kind,CFBundleIdentifier="io.github.zchang592.zsend"+suffix)
 if suffix:d["NSExtension"]=dict(NSExtensionPointIdentifier="com.apple.widgetkit-extension")
 else:
  d.update(LSUIElement=False,NSPrincipalClass="NSApplication",LSApplicationCategoryType="public.app-category.utilities",CFBundleIconFile="ZSend",NSLocalNetworkUsageDescription="Connect directly to your ZSend devices.",CFBundleURLTypes=[dict(CFBundleURLSchemes=["zsend"])],
   NSServices=[dict(NSMenuItem={"default":label},NSMessage="zsendFiles",NSPortName="ZSend",NSSendTypes=["public.file-url","NSFilenamesPboardType"],NSUserData=action) for label,action in [("ZSend - Upload to Cloud","upload"),("ZSend - Send via LAN","send")]])
 plistlib.dump(d,open(path+"/Contents/Info.plist","wb"))
PY
cat desktop/Recent.swift desktop/Lan.swift desktop/Quick.swift desktop/Mac.swift > build/main.swift
for arch in arm64 x86_64; do
 swiftc -O -target "$arch-apple-macos14.0" desktop/Action.swift -o "build/action-$arch"
 swiftc -O -target "$arch-apple-macos14.0" build/main.swift -o "build/app-$arch"
 swiftc -O -target "$arch-apple-macos14.0" -parse-as-library -application-extension desktop/Widget.swift -o "build/widget-$arch"
done
lipo -create build/action-* -output "$app/Contents/Helpers/zsend-action"
codesign --force -s - "$app/Contents/Helpers/zsend-action"
python3 desktop/actions.py "$root/Quick Actions"
lipo -create build/app-* -output "$app/Contents/MacOS/ZSend"
lipo -create build/widget-* -output "$ext/Contents/MacOS/ZSendWidget"
mkdir build/ZSend.iconset
for n in 16 32 128 256 512; do
 sips -z $n $n desktop/icon.png --out "build/ZSend.iconset/icon_${n}x${n}.png"
 sips -z $((2*n)) $((2*n)) desktop/icon.png --out "build/ZSend.iconset/icon_${n}x${n}@2x.png"
done
iconutil -c icns build/ZSend.iconset -o "$app/Contents/Resources/ZSend.icns"
printf '<plist version="1.0"><dict><key>com.apple.security.app-sandbox</key><true/></dict></plist>' > build/widget.plist
codesign --force -s - --entitlements build/widget.plist "$ext"
codesign --force -s - "$app"
codesign --verify --deep --strict "$app"
plutil -lint "$app/Contents/Info.plist" "$ext/Contents/Info.plist"
for f in "$root"/Quick\ Actions/*.workflow/Contents/document.wflow; do plutil -lint "$f"; done
/usr/bin/pluginkit -a "$PWD/$ext" || true
/usr/bin/pluginkit -m -A -D -i io.github.zchang592.zsend.widget || true
python3 desktop/check-actions.py "$root/Quick Actions"
ZSEND_BUILD_TEST=1 "$app/Contents/MacOS/ZSend"
ln -s /Applications "$root/Applications"
hdiutil create -volname "ZSend $v" -srcfolder "$root" -format UDZO "dist/ZSend-$v-macOS-universal.dmg"
hdiutil verify dist/*.dmg
