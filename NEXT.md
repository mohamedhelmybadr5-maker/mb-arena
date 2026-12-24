# Next steps (updated 2026-12-24 16:53 EET)

Pushed: commit 42c2aed "Landscape arena, painted floor and shaded fighters, wall map, round-start hold"
(https://github.com/mohamedhelmybadr5-maker/mb-arena). CI had not picked it up yet when this was written.

## Verified this session
- test/net.mjs on the new 1100x560 map: 24/24. Test script was rewritten with a grid BFS path
  finder (`findPath`, `walkPath`, `hasLOS`) because the old hardcoded waypoints were outside the
  new arena. Movement target (680,500); wall check pushes into the bottom wall and expects y<=516.
- test/teams.mjs: 10/11. Failing: "shooting works in 2v2" — input.fire true, phase playing, alive,
  but state.bullets stays empty. Not yet explained. Investigate: does the server's snapshot reach the
  host page with bullets in 2v2, and does the page's 50ms input interval actually carry fire in that
  state. Compare with browser.mjs "bullets render on the wire", which passes.
- teams.mjs needed: `mkdir -p OUT` before running; chrome must be launched externally on 9333;
  the server holds players still 5s at round start (kHold), so wait ~6.2s after start before
  measuring movement; inputs must be resent on an interval (hold), a single send moves one tick.
- app/game.js now exposes `walls` and `world` on window.__arena for tests.

## Open
1. Wait for the CI build of 42c2aed, download the artifact, then dispatch verify-apk.yml with that
   run_id. Read the emulator log for: no-internet (Wi-Fi cut) run, /ping OK, ws-check PASS, arena
   screenshot, launcher label "Multi-fight", MBFIGHT bindWifi line, landscape lock, portrait restore.
2. Settle the 2v2 shooting check.
3. On-device landscape arena screenshot at a real phone landscape size + confirm orientation lock
   during the match and portrait after leaving.
4. Final honest gap list + APK link to parent.

## Test commands that work
    cd /workspace/arena
    (/tmp/dartsdk_dir/dart-sdk/bin/dart run tool/server_main.dart app 81XX > /tmp/srv.log 2>&1 &)
    node test/net.mjs 81XX
    (google-chrome --headless=new --no-sandbox --disable-dev-shm-usage --hide-scrollbars \
      --remote-debugging-port=9333 --user-data-dir=/tmp/cdp-tN --window-size=900,520 \
      --force-device-scale-factor=1 "http://127.0.0.1:81XX/?host=1&ip=192.168.43.1&port=81XX" &)
    mkdir -p /tmp/teams && node test/teams.mjs 81XX /tmp/teams
    # chrome on 9341 for lobby-shot.mjs / arena-shot.mjs
    node test/arena-shot.mjs 81XX /tmp/after 780 360 after

Do NOT run `pkill -f server_main.dart` in the same bash call: the pattern matches the shell's own
command line and kills the call. Use a fresh port per run instead.

## Push
    cd /workspace/arena && rsync -a --exclude .git --exclude build --exclude .dart_tool ./ /workspace/mb-arena-push/
    cd /workspace/mb-arena-push && git add -A && git -c user.name=mohamedhelmybadr5-maker \
      -c user.email=mohamedhelmybadr5@gmail.com commit -m "..." && \
      git push "https://x-access-token:$(cat /home/sandbox/.vault/github-token-albader-e2d19f/password)@github.com/mohamedhelmybadr5-maker/mb-arena.git" HEAD:main
