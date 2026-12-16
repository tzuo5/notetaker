#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
Scripts/build.sh
version=$(plutil -extract CFBundleShortVersionString raw Info.plist)
base="Notetaker-$version-macOS-arm64"
stage="$(mktemp -d "$PWD/.build/image.XXXXXX")"
trap 'rm -rf "$stage"' EXIT
ditto dist/Notetaker.app "$stage/Notetaker.app"
ln -s /Applications "$stage/Applications"
hdiutil create -volname "Notetaker $version" -srcfolder "$stage" -ov -format UDZO "dist/$base.dmg"
cd dist
ditto -c -k --sequesterRsrc --keepParent Notetaker.app "$base.zip"
shasum -a 256 "$base.dmg" "$base.zip" > SHA256SUMS
hdiutil verify "$base.dmg"
shasum -a 256 -c SHA256SUMS
