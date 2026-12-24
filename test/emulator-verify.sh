#!/usr/bin/env bash
# Runs on the CI runner against a booted Android emulator: installs the APK,
# launches hosting, checks the in-app HTTP server and WebSocket relay from
# outside the app, and saves screenshots of every stage.
set -uo pipefail

APK="${1:-flutter_app/build/app/outputs/flutter-apk/app-release.apk}"
PKG=com.mohamedbadr.mbarena
say() { echo; echo "=== $*"; }

say "install $APK"
adb install -r "$APK" || { echo "FAIL: adb install failed"; exit 1; }
adb shell pm list packages | grep -q mbarena && echo "PASS: package installed on the device"

say "device network"
adb shell ip -4 addr show 2>/dev/null | grep -E "inet " || true

say "screen"
adb shell wm size 1080x1920
adb shell wm density 440
adb shell wm size
sleep 2

adb logcat -c
say "launch hosting through the deep link"
adb shell am start -W -a android.intent.action.VIEW -d "mbarena://host" -p "$PKG"
sleep 18
adb exec-out screencap -p > /tmp/01-host-screen.png

say "in-app HTTP server, seen from outside the app"
adb forward tcp:8080 tcp:8080
ok=0
for i in 1 2 3 4 5 6; do
  if curl -sS --max-time 4 http://127.0.0.1:8080/ping | grep -q ok; then ok=1; break; fi
  echo "waiting for the server... ($i)"
  sleep 3
done
if [ "$ok" != "1" ]; then
  echo "FAIL: in-app HTTP server not reachable from the runner"
  adb exec-out screencap -p > /tmp/00-fail.png
  adb logcat -d > /tmp/logcat.txt || true
  exit 1
fi
echo "PASS: in-app HTTP server answered /ping"
curl -sS --max-time 5 http://127.0.0.1:8080/stats; echo
curl -sS --max-time 5 http://127.0.0.1:8080/ | head -3

say "open the game view (sweep the lower half so a layout shift cannot make the tap miss)"
for y in 1050 1200 1350 1500; do
  adb shell input tap 540 "$y"
  sleep 2
done
sleep 6
adb exec-out screencap -p > /tmp/02-game-view.png
echo "--- lobby state after the host page loaded"
curl -sS --max-time 5 http://127.0.0.1:8080/stats; echo

say "a guest joins over the device WebSocket relay"
node test/ws-check.mjs 8080 || { echo "FAIL: device WebSocket relay"; adb exec-out screencap -p > /tmp/00-fail-ws.png; exit 1; }
sleep 2
adb exec-out screencap -p > /tmp/03-lobby-two-players.png
echo "--- lobby state with the guest in it"
curl -sS --max-time 5 http://127.0.0.1:8080/stats; echo

say "home screen: icon and label"
adb shell input keyevent KEYCODE_HOME
sleep 4
adb exec-out screencap -p > /tmp/04-launcher.png
adb shell dumpsys window | grep -E "mCurrentFocus" || true

say "logs"
adb logcat -d > /tmp/logcat.txt || true
if grep -qi "FATAL EXCEPTION" /tmp/logcat.txt; then echo "FAIL: app crashed"; exit 1; fi
if grep -qi "CLEARTEXT_NOT_PERMITTED" /tmp/logcat.txt; then echo "FAIL: cleartext blocked"; exit 1; fi
grep -iE "mbarena|flutter" /tmp/logcat.txt | tail -10 || true
echo "EMULATOR VERIFICATION DONE"
