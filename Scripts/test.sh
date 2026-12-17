#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
for file in Web/*.js; do node --check "$file"; done
node --test Tests/*.test.js
work=$(mktemp -d "$PWD/.build/tests.XXXXXX")
trap 'rm -rf "$work"' EXIT
audio=(Sources/ComputerAudio.swift Sources/LectureSpeech.swift)
swiftc "${audio[@]}" Tests/AudioCheck.swift -o "$work/audio-check"
"$work/audio-check"
swiftc "${audio[@]}" Sources/Continuation.swift Tests/ContinuationCheck.swift -o "$work/resume"
"$work/resume"
swiftc "${audio[@]}" Sources/Provider.swift Sources/CodexText.swift Tests/Custom.swift -o "$work/custom"
python3 Tests/mock.py "$work/port" &
server=$!
for _ in {1..50}; do [[ ! -s "$work/port" ]] || break; sleep .1; done
"$work/custom" "$(cat "$work/port")" || { kill "$server" 2>/dev/null || true; exit 1; }
wait "$server"
say -v Samantha -r 148 -o "$work/lecture.aiff" "Today we study velocity and displacement. Imagine a train moving at two meters per second. The train accelerates at three meters per second squared for four seconds. The final velocity is two plus three times four, which equals fourteen meters per second. Displacement is the area under the velocity curve. The total displacement is thirty two meters. The slope of the line gives the acceleration."
swiftc "${audio[@]}" Tests/SpeechCheck.swift -o "$work/check"
"$work/check" "$work/lecture.aiff"
swiftc "${audio[@]}" Tests/StreamCheck.swift -o "$work/stream"
"$work/stream" "$work/lecture.aiff"
if [[ "$*" == *window* ]]; then
  Scripts/build.sh test
  NOTE_THEME_TEST=1 NOTE_TEST="$work/themes" .build/NotetakerTest.app/Contents/MacOS/Notetaker
  NOTE_DESK=1 NOTE_TEST="$work/desk" .build/NotetakerTest.app/Contents/MacOS/Notetaker
  NOTE_LONG=1 NOTE_TEST="$work/long" .build/NotetakerTest.app/Contents/MacOS/Notetaker
  NOTE_DOCUMENT=1 NOTE_TEST="$work/document" .build/NotetakerTest.app/Contents/MacOS/Notetaker
  NOTE_FEATURE=workspace NOTE_TEST="$work/workspace" .build/NotetakerTest.app/Contents/MacOS/Notetaker
  export NOTE_TEST="$work/notes" NOTE_AUDIO="$work/lecture.aiff"
  .build/NotetakerTest.app/Contents/MacOS/Notetaker
fi
