#!/bin/bash
# Builds 復氷.app in the project root (self-contained copy of the game).
set -e; cd "$(dirname "$0")/../.."; B="復氷.app"; rm -rf out/app; mkdir -p "out/app/$B/Contents/MacOS" "out/app/$B/Contents/Resources/game"
swiftc -O -o "out/app/$B/Contents/MacOS/fukuhyo" tools/app/main.swift -framework Cocoa -framework WebKit
cp -R index.html src public "out/app/$B/Contents/Resources/game/"; mkdir -p "out/app/$B/Contents/Resources/game/"{levels,plates}
cp levels/index.json levels/title.json levels/[0-9]*.json "out/app/$B/Contents/Resources/game/levels/"
for i in title $(node -p "JSON.parse(require('fs').readFileSync('levels/index.json')).join(' ')"); do [ -d plates/$i ] || { echo "no plate $i"; continue; }; cp -R plates/$i "out/app/$B/Contents/Resources/game/plates/"; done
cp LICENSE CREDITS.md "out/app/$B/Contents/Resources/" 2>/dev/null || true
if [ -f public/icon.png ]; then I=out/app/i.iconset; mkdir -p $I; for s in 16 32 128 256 512; do sips -z $s $s public/icon.png --out $I/icon_${s}x$s.png >/dev/null; sips -z $((s*2)) $((s*2)) public/icon.png --out $I/icon_${s}x$s@2x.png >/dev/null; done; iconutil -c icns $I -o "out/app/$B/Contents/Resources/icon.icns"; fi
cat > "out/app/$B/Contents/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>fukuhyo</string><key>CFBundleIdentifier</key><string>local.fukuhyo</string><key>CFBundleName</key><string>復氷</string><key>CFBundleDisplayName</key><string>復氷</string><key>CFBundleIconFile</key><string>icon</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>1.0</string><key>LSMinimumSystemVersion</key><string>12.0</string><key>NSHighResolutionCapable</key><true/></dict></plist>
P
codesign --force --deep -s - "out/app/$B" 2>/dev/null; rm -rf "$B"; mv "out/app/$B" .; du -sh "$B"
