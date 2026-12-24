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

say "helper: tap a control by its visible text"
tap_text() {   # tap_text "افتح اللعبة|Open the game"  -> taps the centre of that node
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  adb shell cat /sdcard/ui.xml 2>/dev/null > /tmp/ui.xml
  local xy
  xy=$(python3 - "$1" <<'PYX'
import re, sys
want = sys.argv[1].split("|")
xml = open("/tmp/ui.xml", encoding="utf-8", errors="ignore").read()
for node in re.findall(r"<node[^>]*>", xml):
    t = re.search(r'text="([^"]*)"', node)
    if not t or t.group(1).strip() not in want:
        continue
    b = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', node)
    if not b:
        continue
    x1, y1, x2, y2 = map(int, b.groups())
    print((x1 + x2) // 2, (y1 + y2) // 2)
    break
PYX
)
  if [ -n "$xy" ]; then echo "  tap '$1' at $xy"; adb shell input tap $xy; return 0; fi
  echo "  (text '$1' not on screen)"; return 1
}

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
RULE='iptables -w -I OUTPUT 1 ! -d 127.0.0.0/8 ! -d 10.0.0.0/8 ! -d 172.16.0.0/12 ! -d 192.168.0.0/16 -j DROP'
if adb shell "$RULE" 2>/dev/null; then
  echo "PASS: no-internet rule installed (only 127/8 and private ranges leave the phone)"
else
  echo "WARN: the emulator image would not take the iptables rule; checking whether it has internet at all instead"
fi
adb shell 'iptables -w -L OUTPUT -n' 2>/dev/null | head -4 || true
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
# Flutter renders to a canvas, so uiautomator cannot see the button text; tap the
# band where the "open the game" button sits and confirm the page actually joined
for p in 62 68 74 80 58 86; do
  adb shell input tap "$cx" $((H * p / 100))
  sleep 2
done
sleep 8
# the host page must have joined its own lobby: two players once the probe arrives,
# one right now means the page loaded and joined
for i in 1 2 3 4 5 6; do
  P=$(curl -sS --max-time 4 http://127.0.0.1:8080/stats | sed -n 's/.*"players":\([0-9]*\).*/\1/p')
  echo "players in the device lobby: ${P:-?} ($i)"
  [ -n "$P" ] && [ "$P" -ge 1 ] && break
  tap_text "افتح اللعبة|Open the game" || true
  sleep 4
done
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

# a tap can land in the name field and raise the keyboard, which covers the
# buttons. BACK closes the keyboard when it is up (and only then: with no keyboard
# BACK leaves the match on purpose), so close it conditionally.
ime_up() { adb shell dumpsys input_method 2>/dev/null | grep -q "mInputShown=true"; }
close_ime() {
  for i in 1 2 3; do
    if ime_up; then adb shell input keyevent KEYCODE_BACK; sleep 1; else return 0; fi
  done
}
LW=$H; LH=$W     # the phone is sideways now: the same screen, rotated
close_ime
adb shell input tap 6 6
sleep 2
# in landscape the lobby is a scrolling card beside the arena preview, so the
# ready and start buttons sit below the fold: scroll the card to the bottom
# start the swipe in the middle of the card: a swipe that begins on the character
# row is swallowed by that horizontal scroller and never scrolls the page
for i in 1 2 3 4; do
  adb shell input swipe $((LW * 3 / 4)) $((LH * 55 / 100)) $((LW * 3 / 4)) $((LH * 10 / 100)) 260
  sleep 1
done
sleep 1
adb exec-out screencap -p > /tmp/03c-lobby-scrolled.png
echo "keyboard up after closing: $(ime_up && echo yes || echo no)"
adb exec-out screencap -p > /tmp/03b-lobby-landscape.png
adb shell dumpsys input_method | grep -m1 -i "mInputShown" || true

say "start a match on the device"
phase() { curl -sS --max-time 4 http://127.0.0.1:8080/stats | sed -n 's/.*"phase":"\([a-z]*\)".*/\1/p'; }
echo "landscape tap grid: ${LW} x ${LH}"
for p in 72 78 84 90; do
  close_ime
  adb shell input tap $((LW * 3 / 4)) $((LH * p / 100))
  sleep 2
  ph=$(phase)
  echo "  tap ${p}% -> phase=$ph"
  [ "$ph" = "playing" ] && break
done
for p in 96 90 84 78 72; do
  close_ime
  adb shell input tap $((LW * 3 / 4)) $((LH * p / 100))
  sleep 2
  ph=$(phase)
  echo "  tap ${p}% -> phase=$ph"
  [ "$ph" = "playing" ] && break
done
sleep 3
adb exec-out screencap -p > /tmp/06-arena.png
curl -sS --max-time 5 http://127.0.0.1:8080/stats; echo

say "the match must be played sideways"
dims() { python3 -c 'import struct,sys;d=open(sys.argv[1],"rb").read(33);w,h=struct.unpack(">II",d[16:24]);print(w,h)' "$1"; }
read -r AW AH <<< "$(dims /tmp/06-arena.png)"
echo "arena screenshot: $AW x $AH"
if [ "$AW" -gt "$AH" ]; then echo "PASS: the arena is landscape ($AW x $AH)"; else echo "FAIL: arena is not landscape ($AW x $AH)"; fi
adb shell dumpsys window displays 2>/dev/null | grep -E "cur=|mCurrentRotation|mRotation" | head -3 || true

say "leaving the match must return the phone to portrait"
adb shell input keyevent KEYCODE_BACK
sleep 4
adb exec-out screencap -p > /tmp/07-after-back.png
read -r BW BH <<< "$(dims /tmp/07-after-back.png)"
echo "after back: $BW x $BH"
if [ "$BH" -gt "$BW" ]; then echo "PASS: back to portrait ($BW x $BH)"; else
  adb shell input keyevent KEYCODE_BACK
  sleep 4
  adb exec-out screencap -p > /tmp/07-after-back.png
  read -r BW BH <<< "$(dims /tmp/07-after-back.png)"
  echo "after second back: $BW x $BH"
  if [ "$BH" -gt "$BW" ]; then echo "PASS: back to portrait ($BW x $BH)"; else echo "FAIL: still landscape after leaving ($BW x $BH)"; fi
fi
adb shell dumpsys window displays 2>/dev/null | grep -E "cur=" | head -2 || true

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
