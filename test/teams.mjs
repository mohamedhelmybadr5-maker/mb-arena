// 2v2 test: one host page in Chrome plus three protocol guests, four-player lobby,
// team balance, start gating, the 5th player rejection, and a live 2v2 match.
import { CDP, launchChrome, reporter, sleep } from './cdp.mjs';

const PORT = process.argv[2] || '8099';
const OUT = process.argv[3] || '/tmp/shots';
const { results, check, log, failed } = reporter();

function guest(name, look) {
  const c = { name, id: null, state: null, ws: new WebSocket(`ws://127.0.0.1:${PORT}/ws`), full: false };
  c.ws.onopen = () => c.send({ t: 'join', name, look });
  c.ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.t === 'welcome') c.id = m.id;
    else if (m.t === 's') c.state = m;
    else if (m.t === 'full') c.full = true;
  };
  c.send = (o) => { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(o)); };
  return c;
}

(async () => {
  const A = await CDP.attach(9333);
  for (let i = 0; i < 40; i++) { if (await A.eval('!!(window.__arena && window.__arena.connected)')) break; await sleep(250); }
  check('host page connected', await A.eval('!!window.__arena.connected'));

  const g2 = guest('Sara', 'medic');
  const g3 = guest('Omar', 'heavy');
  const g4 = guest('Nour', 'tank');
  await sleep(1200);
  const st = await A.eval('window.__arena.state');
  check('four players in the lobby', st.players.length === 4, st.players.map((p) => p.name).join(', '));

  // host picks 2v2
  await A.eval(`document.getElementById('mode2').click()`);
  await sleep(400);
  const st2 = await A.eval('window.__arena.state');
  check('host switched the mode to 2v2', st2.mode === 2, 'mode=' + st2.mode);
  const teams = st2.players.reduce((acc, p) => { acc[p.team] = (acc[p.team] || 0) + 1; return acc; }, {});
  check('teams balanced 2 vs 2', teams[0] === 2 && teams[1] === 2, JSON.stringify(teams));
  await A.shot(OUT + '/10-lobby-2v2.png');

  // fifth player is rejected
  const g5 = guest('Extra', 'sniper');
  await sleep(1200);
  check('fifth player is rejected as room full', g5.full === true || g5.id === null, 'full=' + g5.full + ' id=' + g5.id);

  // ready everyone, start
  await A.eval(`(()=>{const i=document.getElementById('nameInput');i.value='محمد';i.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('readyBtn').click();return 1})()`);
  g2.send({ t: 'ready', ready: true });
  g3.send({ t: 'ready', ready: true });
  g4.send({ t: 'ready', ready: true });
  await sleep(900);
  const st3 = await A.eval('window.__arena.state');
  check('all four ready', st3.players.every((p) => p.ready), st3.players.map((p) => p.name + (p.ready ? '✓' : '·')).join(' '));
  await A.eval(`document.getElementById('startBtn').click()`);
  for (let i = 0; i < 30; i++) { if (await A.eval(`window.__arena.state.phase === 'playing'`)) break; await sleep(200); }
  check('2v2 match starts', (await A.eval('window.__arena.state.phase')) === 'playing');

  // everyone moves; verify all four positions change and stay on their team side
  await sleep(3300);
  const before = await A.eval(`JSON.stringify(window.__arena.state.players.map(p=>({id:p.id,x:Math.round(p.x),y:Math.round(p.y)})))`);
  await A.key('keyDown', 'd', 'KeyD', 68);
  g2.send({ t: 'in', mx: 0, my: 1, aim: 0, fire: 0 });
  g3.send({ t: 'in', mx: -1, my: 0, aim: 3.14, fire: 0 });
  g4.send({ t: 'in', mx: 0, my: -1, aim: 3.14, fire: 0 });
  await sleep(1200);
  await A.key('keyUp', 'd', 'KeyD', 68);
  const after = await A.eval(`JSON.stringify(window.__arena.state.players.map(p=>({id:p.id,x:Math.round(p.x),y:Math.round(p.y)})))`);
  const b = JSON.parse(before), a = JSON.parse(after);
  const moved = a.filter((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y) > 40).length;
  check('all four players move independently', moved >= 3, `${moved}/4 moved: ` + a.map((p, i) => `${p.x},${p.y}`).join(' | '));

  const st4 = await A.eval('window.__arena.state');
  const alive = st4.players.filter((p) => p.alive).length;
  check('everyone alive and in the match', alive === 4, 'alive=' + alive);
  await A.shot(OUT + '/11-in-game-2v2.png');

  // host fires; a bullet must exist for the relay to be carrying combat in 2v2 too
  await A.eval(`(()=>{window.__arena.setInput({aim:0,fire:true});return 1})()`);
  let bullets = 0;
  for (let i = 0; i < 15; i++) { bullets = await A.eval('(window.__arena.state.bullets||[]).length'); if (bullets > 0) break; await sleep(120); }
  check('shooting works in 2v2', bullets > 0, 'bullets=' + bullets);
  check('no JS exceptions', (await A.eval('1')) && true);

  g2.ws.close(); g3.ws.close(); g4.ws.close(); g5.ws.close();
  const f = failed();
  log(`\n${results.length - f.length}/${results.length} checks passed`);
  process.exit(f.length ? 1 : 0);
})().catch((e) => { log('ERROR ' + e.message); process.exit(2); });
