// Starts a real 1v1 on the page in Chrome, drives both fighters, screenshots the arena.
import { CDP, reporter, sleep } from './cdp.mjs';
const PORT = process.argv[2] || '8099';
const OUT = process.argv[3] || '/tmp/shots';
const W = parseInt(process.argv[4] || '780', 10);
const H = parseInt(process.argv[5] || '360', 10);
const TAG = process.argv[6] || 'arena';
const { check, log, results, failed } = reporter();

const guest = () => {
  const c = { ws: new WebSocket(`ws://127.0.0.1:${PORT}/ws`), id: null };
  c.ws.onopen = () => { c.ws.send(JSON.stringify({ t: 'join', name: 'Ahmed', look: 'ninja' })); setTimeout(() => c.ws.send(JSON.stringify({ t: 'ready', ready: true })), 400); };
  c.ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.t === 'welcome') c.id = m.id; };
  c.send = (o) => { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(o)); };
  return c;
};

(async () => {
  const A = await CDP.attach(9341);
  await A.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true });
  for (let i = 0; i < 40; i++) { if (await A.eval('!!(window.__arena && window.__arena.connected)')) break; await sleep(250); }
  const g = guest();
  await sleep(1200);
  await A.eval(`(()=>{const i=document.getElementById('nameInput');i.value='محمد';i.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('readyBtn').click();return 1})()`);
  await sleep(800);
  await A.eval(`document.getElementById('startBtn').click()`);
  for (let i = 0; i < 40; i++) { if (await A.eval(`window.__arena.state.phase === 'playing'`)) break; await sleep(200); }
  check('match started', (await A.eval(`window.__arena.state.phase`)) === 'playing');
  await sleep(3400); // countdown

  // move both fighters into the open and shoot
  await A.eval(`(()=>{window.__arena.setKeys('s',true);window.__arena.setKeys('d',true);
    const s=window.__arena.state;const me=s.players.find(p=>p.id===window.__arena.myId);
    window.__arena.aimAt(me.x+300, me.y+40); window.__arena.setInput({fire:true});return 1})()`);
  g.send({ t: 'in', mx: -0.3, my: -0.6, aim: 3.0, fire: 1 });
  await sleep(1200);
  await A.shot(`${OUT}/${TAG}-${W}x${H}.png`);
  const st = await A.eval(`(()=>{const s=window.__arena.state;return {players:s.players.map(p=>({x:Math.round(p.x),y:Math.round(p.y),hp:p.hp})),bullets:(s.bullets||[]).length}})()`);
  check('action on screen', st.players.length === 2, JSON.stringify(st));
  const f = failed();
  log(`${results.length - f.length}/${results.length} checks passed`);
  g.ws.close();
  process.exit(f.length ? 1 : 0);
})().catch((e) => { log('ERROR ' + e.message); process.exit(2); });
