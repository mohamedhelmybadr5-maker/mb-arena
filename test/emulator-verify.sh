#!/usr/bin/env bash
# Runs on the CI runner against a booted Android emulator: installs the APK,
# drives the app to hosting, checks the in-app HTTP server and WebSocket relay
# from outside the app, and saves a screenshot of every stage.
set -uo pipefail

APK="${1:-flutter_app/build/app/outputs/flutter-apk/app-release.apk}"
PKG=com.mohamedbadr.mbarena
say() { echo; echo "=== $*"; }

say "install $APK"
adb install -r "$APK" || { echo "FAIL: adb install failed"; exit 1; }
adb shell pm list packages | grep -q mbarena && echo "PASS: package installed on the device"

SIZE=$(adb shell wm size | tr -d '\r' | awk -F': ' '{print $2}' | tail -1)
W=${SIZE%x*}; H=${SIZE#*x}
echo "screen: $W x $H"
cx=$((W / 2))
say "device network"
adb shell ip -4 addr show 2>/dev/null | grep -E "inet " || true

adb logcat -c
say "launch the app"
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
sleep 10
adb exec-out screencap -p > /tmp/01-home.png
adb shell dumpsys window | grep -E "mCurrentFocus" || true

say "tap Host a room"
# the host card sits just above the middle of the home screen
adb shell input tap "$cx" $((H * 46 / 100))
sleep 6
adb exec-out screencap -p > /tmp/02-host-screen.png
adb shell dumpsys window | grep -E "mCurrentFocus" || true

say "in-app HTTP server, seen from outside the app"
adb forward tcp:8080 tcp:8080
ok=0
for i in 1 2 3 4 5 6 7 8; do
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

say "open the game view"
# the primary button is below the address/QR card: sweep the lower part of the screen
for p in 62 68 74 80; do
  adb shell input tap "$cx" $((H * p / 100))
  sleep 2
done
sleep 8
adb exec-out screencap -p > /tmp/03-game-view.png
echo "--- lobby state after the host page loaded"
curl -sS --max-time 5 http://127.0.0.1:8080/stats; echo

say "a guest joins over the device WebSocket relay"
node test/ws-check.mjs 8080 || { echo "FAIL: device WebSocket relay"; adb exec-out screencap -p > /tmp/00-fail-ws.png; exit 1; }
sleep 2
adb exec-out screencap -p > /tmp/04-lobby-two-players.png
echo "--- lobby state with the guest in it"
curl -sS --max-time 5 http://127.0.0.1:8080/stats; echo

say "home screen: icon and label"
adb shell input keyevent KEYCODE_HOME
sleep 4
adb exec-out screencap -p > /tmp/05-launcher.png
adb shell dumpsys window | grep -E "mCurrentFocus" || true

say "logs"
adb logcat -d > /tmp/logcat.txt || true
if grep -qi "FATAL EXCEPTION" /tmp/logcat.txt; then echo "FAIL: app crashed"; exit 1; fi
if grep -qi "CLEARTEXT_NOT_PERMITTED" /tmp/logcat.txt; then echo "FAIL: cleartext blocked"; exit 1; fi
grep -iE "flutter" /tmp/logcat.txt | tail -8 || true
echo "EMULATOR VERIFICATION DONE"
