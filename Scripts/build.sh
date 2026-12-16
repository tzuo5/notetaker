#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build dist
if [[ ! -d node_modules/katex/dist ]]; then npm ci --ignore-scripts --no-audit --no-fund; fi
mode=$(echo "$@" | cut -d' ' -f1)
bundle="dist/Notetaker.app"
if [[ "$mode" == test ]]; then bundle=".build/NotetakerTest.app"; set -- -D TESTING Tests/Integration.swift; else set -- -O; fi
work="$(mktemp -d "$PWD/.build/bundle.XXXXXX")"
trap 'rm -rf "$work"' EXIT
app="$work/Notetaker.app"
res="$app/Contents/Resources"
mkdir -p "$app/Contents/MacOS" "$res/Web/katex"
cp Info.plist "$app/Contents/"
if [[ "$mode" == test ]]; then plutil -replace CFBundleIdentifier -string io.github.tzuo5.notetaker.test "$app/Contents/Info.plist"; fi
cp Web/* "$res/Web/"
cp node_modules/katex/{LICENSE,dist/katex.min.js,dist/katex.min.css} "$res/Web/katex/"
cp -R node_modules/katex/dist/fonts "$res/Web/katex/"
if [[ ! -f .build/Notetaker.icns || Scripts/icon.swift -nt .build/Notetaker.icns ]]; then
  swift Scripts/icon.swift .build/Notetaker.iconset
  iconutil -c icns .build/Notetaker.iconset -o .build/Notetaker.icns
fi
cp .build/Notetaker.icns "$res/"
swiftc -swift-version 5 -target arm64-apple-macos26.0 -module-name Notetaker "$@" Sources/*.swift -o "$app/Contents/MacOS/Notetaker"
codesign --force --sign - --timestamp=none "$app"
codesign --verify --strict --verbose "$app"
if [[ -e "$bundle" ]]; then mv "$bundle" "$work/old.app"; fi
mv "$app" "$bundle"
echo "$bundle"
