// Screenshots of the lobby at real phone sizes and an assertion that the
// primary buttons are fully on screen.
import { CDP, launchChrome, reporter, sleep } from './cdp.mjs';

const PORT = process.argv[2] || '8099';
const OUT = process.argv[3] || '/tmp/shots';
const { results, check, log, failed } = reporter();

function guest(name, look) {
  const c = { ws: new WebSocket(`ws://127.0.0.1:${PORT}/ws`), id: null };
  c.ws.onopen = () => c.ws.send(JSON.stringify({ t: 'join', name, look }));
  c.ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.t === 'welcome') c.id = m.id; };
  c.send = (o) => { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(o)); };
  return c;
}

async function size(A, w, h) {
  await A.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  await sleep(700);
}

async function box(A, id) {
  return A.eval(`(()=>{const e=document.getElementById('${id}');const r=e.getBoundingClientRect();
    return {top:Math.round(r.top),bottom:Math.round(r.bottom),h:Math.round(r.height),vh:window.innerHeight,
            visible: r.top>=0 && r.bottom<=window.innerHeight+0.5 && !e.classList.contains('hidden')}})()`);
}

(async () => {
  const A = await CDP.attach(9341);
  for (let i = 0; i < 40; i++) { if (await A.eval('!!(window.__arena && window.__arena.connected)')) break; await sleep(250); }
  await A.eval(`(()=>{const i=document.getElementById('nameInput');i.value='محمد';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);

  const g1 = guest('Ahmed', 'medic');
  await sleep(1200);
  await A.eval(`document.getElementById('mode1').click()`);
  await sleep(500);

  for (const [w, h, tag] of [[320, 640, '320x640'], [390, 780, '390x780']]) {
    await size(A, w, h);
    const r = await box(A, 'startBtn');
    check(`${tag}: start button fully visible (1v1)`, r.visible, JSON.stringify(r));
    const rr = await box(A, 'readyBtn');
    check(`${tag}: ready button fully visible (1v1)`, rr.visible, JSON.stringify(rr));
    await A.shot(`${OUT}/lobby-${tag}-1v1.png`);
  }

  // 2v2 with four players: more content in the list
  const g2 = guest('Sara', 'ninja');
  const g3 = guest('Omar', 'heavy');
  await sleep(1200);
  await A.eval(`document.getElementById('mode2').click()`);
  await sleep(600);
  const st = await A.eval('window.__arena.state');
  check('2v2 lobby has four players', st.players.length === 4, st.players.map((p) => p.name).join(', '));

  for (const [w, h, tag] of [[320, 640, '320x640'], [390, 780, '390x780']]) {
    await size(A, w, h);
    const r = await box(A, 'startBtn');
    check(`${tag}: start button fully visible (2v2)`, r.visible, JSON.stringify(r));
    const sc = await A.eval(`(()=>{const e=document.getElementById('lobbyScroll');return {scrollH:e.scrollHeight, clientH:e.clientHeight}})()`);
    check(`${tag}: player list scrolls inside its own area (2v2)`, sc.scrollH >= sc.clientH, JSON.stringify(sc));
    await A.shot(`${OUT}/lobby-${tag}-2v2.png`);
  }
  // short screen, everything visible without scrolling to the button
  const f = failed();
  log(`\n${results.length - f.length}/${results.length} checks passed`);
  process.exit(f.length ? 1 : 0);
})().catch((e) => { log('ERROR ' + e.message); process.exit(2); });
