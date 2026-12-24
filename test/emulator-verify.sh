#!/usr/bin/env bash
# Runs on the CI runner against a booted Android emulator.
#
# It reproduces the real situation the game is built for: the phone has NO
# internet at all (every packet to a public address is dropped, exactly like a
# hotspot with no data connection), and only local-network traffic works.
# Then it drives the app to hosting, checks the in-app HTTP server and the
# WebSocket relay from outside the app, and screenshots every stage.
set -uo pipefail

APK="${1:-flutter_app/build/app/outputs/flutter-apk/app-release.apk}"
PKG=com.mohamedbadr.mbarena
say() { echo; echo "=== $*"; }

say "install $APK"
adb install -r "$APK" || { echo "FAIL: adb install failed"; exit 1; }
adb shell pm list packages | grep -q mbarena && echo "PASS: package installed on the device"

SIZE=$(adb shell wm size | tr -d '\r' | awk -F': ' '{print $2}' | tail -1)
W=${SIZE%x*}; H=${SIZE#*x}
cx=$((W / 2))
echo "screen: $W x $H"

say "device network"
adb shell ip -4 addr show 2>/dev/null | grep -E "inet " || true

say "cut the internet, keep the local network (this is the hotspot case)"
adb root >/dev/null 2>&1
sleep 3
adb wait-for-device
adb shell 'iptables -I OUTPUT 1 ! -d 127.0.0.0/8 ! -d 10.0.0.0/8 ! -d 172.16.0.0/12 ! -d 192.168.0.0/16 -j DROP' \
  && echo "no-internet rule installed" || echo "WARN: could not install the no-internet rule"
adb forward tcp:8080 tcp:8080
sleep 2
if adb shell 'ping -c 1 -W 3 8.8.8.8' >/dev/null 2>&1; then
  echo "WARN: device still reaches the internet (rule not effective)"
else
  echo "PASS: the device has no internet"
fi

adb logcat -c
say "launch the app"
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
sleep 10
adb exec-out screencap -p > /tmp/01-home.png
adb shell dumpsys window | grep -E "mCurrentFocus" || true

say "tap Host a room"
adb shell input tap "$cx" $((H * 46 / 100))
sleep 6
adb exec-out screencap -p > /tmp/02-host-screen.png
adb shell dumpsys window | grep -E "mCurrentFocus" || true

say "in-app HTTP server, seen from outside the app"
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
echo "PASS: in-app HTTP server answered /ping with no internet"
curl -sS --max-time 5 http://127.0.0.1:8080/stats; echo
curl -sS --max-time 5 http://127.0.0.1:8080/ | head -3

say "open the game view"
for p in 62 68 74 80; do
  adb shell input tap "$cx" $((H * p / 100))
  sleep 2
done
sleep 8
adb exec-out screencap -p > /tmp/03-game-view.png
echo "--- lobby state after the host page loaded"
curl -sS --max-time 5 http://127.0.0.1:8080/stats; echo

say "a guest joins over the device WebSocket relay"
node test/ws-check.mjs 8080 > /tmp/wscheck.log 2>&1 &
WSPID=$!
sleep 4
adb exec-out screencap -p > /tmp/04-lobby-two-players.png
echo "--- lobby state with the guest in it"
curl -sS --max-time 5 http://127.0.0.1:8080/stats; echo

say "try to start a match on the device (best effort, not a hard failure)"
adb shell input tap "$cx" $((H * 755 / 1000))     # host presses Ready
sleep 3
adb shell input swipe "$cx" $((H * 70 / 100)) "$cx" $((H * 45 / 100)) 300
sleep 2
adb shell input tap "$cx" $((H * 85 / 100))       # Start match
sleep 4
adb exec-out screencap -p > /tmp/06-arena.png
curl -sS --max-time 5 http://127.0.0.1:8080/stats; echo

wait $WSPID
cat /tmp/wscheck.log
grep -q "PASS device WebSocket welcome" /tmp/wscheck.log || { echo "FAIL: device WebSocket relay"; exit 1; }

say "home screen: icon and label"
adb shell input keyevent KEYCODE_HOME
sleep 3
adb shell input swipe "$cx" $((H * 80 / 100)) "$cx" $((H * 25 / 100)) 300   # open the app drawer
sleep 3
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
adb shell cat /sdcard/ui.xml 2>/dev/null | tr ">" "\n" | grep -o 'text="[^"]*"' | sort -u | head -40 || true
if adb shell cat /sdcard/ui.xml 2>/dev/null | grep -q "Multi-fight"; then
  echo "PASS: launcher shows the label Multi-fight"
else
  echo "WARN: Multi-fight not found in the launcher dump"
fi
adb exec-out screencap -p > /tmp/05-launcher.png
adb shell dumpsys window | grep -E "mCurrentFocus" || true

say "restore the network and check the logs"
adb shell 'iptables -D OUTPUT 1' >/dev/null 2>&1 || true
adb logcat -d > /tmp/logcat.txt || true
if grep -qi "FATAL EXCEPTION" /tmp/logcat.txt; then echo "FAIL: app crashed"; exit 1; fi
if grep -qi "CLEARTEXT_NOT_PERMITTED" /tmp/logcat.txt; then echo "FAIL: cleartext blocked"; exit 1; fi
echo "--- Wi-Fi network binding (guest traffic must not go over mobile data)"
grep -i "MBFIGHT" /tmp/logcat.txt | tail -5 || echo "WARN: no MBFIGHT line in logcat"
grep -iE "flutter" /tmp/logcat.txt | tail -6 || true
echo "EMULATOR VERIFICATION DONE"
