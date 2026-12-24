// Headless protocol + gameplay test against the real Dart server.
// Usage: node test/net.mjs [port]
const PORT = process.argv[2] || '8099';
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);

function client(name, host) {
  const url = `ws://127.0.0.1:${PORT}/ws${host ? '?host=1' : ''}`;
  const c = { name, id: null, state: null, hits: [], ws: new WebSocket(url), connected: false };
  c.ws.onopen = () => { c.connected = true; c.send({ t: 'join', name, look: 'scout' }); };
  c.ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.t === 'welcome') c.id = m.id;
    else if (m.t === 's') c.state = m;
    else if (m.t === 'hit') c.hits.push(m);
  };
  c.send = (o) => { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(o)); };
  c.me = () => (c.state ? c.state.players.find((p) => p.id === c.id) : null);
  return c;
}

async function waitFor(fn, ms, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(80); }
  throw new Error('timeout waiting for ' + label);
}

// drive a player toward a world point using the same input channel the game uses
async function walkTo(c, x, y, maxMs = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const me = c.me();
    if (!me) { await sleep(80); continue; }
    const dx = x - me.x, dy = y - me.y;
    if (Math.hypot(dx, dy) < 22) { c.send({ t: 'in', mx: 0, my: 0, aim: 0, fire: 0 }); return true; }
    let mx = 0, my = 0;
    if (Math.abs(dy) > 14) my = Math.sign(dy); else mx = Math.sign(dx);
    c.send({ t: 'in', mx, my, aim: 0, fire: 0 });
    await sleep(80);
  }
  const me = c.me();
  throw new Error(`${c.name} stuck at ${me && me.x},${me && me.y} heading to ${x},${y}`);
}

const results = [];
function check(name, ok, detail) { results.push({ name, ok, detail }); log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`); }

(async () => {
  // ---- HTTP surface
  const page = await (await fetch(BASE + '/')).text();
  check('HTTP serves the game page', page.includes('id="game"') && page.includes('game.js'), `${page.length} bytes`);
  const css = await fetch(BASE + '/styles.css');
  check('HTTP serves styles.css', css.status === 200 && (await css.text()).includes('.screen'));
  const js = await fetch(BASE + '/game.js');
  const jsText = await js.text();
  check('HTTP serves game.js', js.status === 200 && jsText.length > 5000, `${jsText.length} bytes`);
  const stats0 = await (await fetch(BASE + '/stats')).json();
  check('HTTP /stats reports lobby', stats0.phase === 'lobby', JSON.stringify(stats0));

  // ---- two clients connect
  const p1 = client('HostPlayer', true);
  const p2 = client('GuestPlayer', false);
  await waitFor(() => p1.id && p2.id, 6000, 'both clients welcome');
  check('two WebSocket clients get ids', !!p1.id && !!p2.id, `${p1.id} / ${p2.id}`);
  await waitFor(() => p1.state && p1.state.players.length === 2, 6000, 'lobby shows 2 players');
  check('lobby lists both players', p1.state.players.length === 2,
    p1.state.players.map((p) => p.name + ':' + (p.team === 0 ? 'blue' : 'red')).join(', '));
  check('teams auto-assigned 1v1', p1.state.players[0].team !== p1.state.players[1].team);
  check('host flag set on first client', p1.state.hostId === p1.id, p1.state.hostId);

  // ---- start blocked until ready
  p1.send({ t: 'mode', mode: 1 });
  p1.send({ t: 'start' });
  await sleep(300);
  check('start refused while not ready', p1.state.phase === 'lobby', 'phase=' + p1.state.phase);

  // ---- ready + start
  p1.send({ t: 'ready', ready: true });
  p2.send({ t: 'ready', ready: true });
  await waitFor(() => p1.state.players.every((p) => p.ready), 4000, 'both ready');
  p1.send({ t: 'start' });
  await waitFor(() => p1.state.phase === 'playing', 5000, 'phase playing');
  check('match starts after both ready', p1.state.phase === 'playing', 'round ' + p1.state.roundNo);

  // ---- movement
  const before = { ...p1.me() };
  await walkTo(p1, 700, 650);
  const after = { ...p1.me() };
  check('movement moves the player on the server', Math.hypot(after.x - before.x, after.y - before.y) > 300,
    `(${before.x.toFixed(0)},${before.y.toFixed(0)}) -> (${after.x.toFixed(0)},${after.y.toFixed(0)})`);
  check('walls block movement', after.y <= 660 && after.y >= 620, 'y=' + after.y.toFixed(0));

  // ---- play rounds: walk to a clear firing lane, then shoot until the round ends
  async function engage() {
    await walkTo(p1, 900, 650);
    await walkTo(p1, 900, 60);
    await walkTo(p1, 1200, 60);
    await walkTo(p1, 1200, 200);
    const t2 = p2.me(), m1 = p1.me();
    const aim = Math.atan2(t2.y - m1.y, t2.x - m1.x);
    check('players are in line of sight', Math.abs(t2.y - m1.y) < 40 && Math.abs(t2.x - m1.x) < 300,
      `me ${m1.x.toFixed(0)},${m1.y.toFixed(0)} vs ${t2.x.toFixed(0)},${t2.y.toFixed(0)}`);
    return setInterval(() => p1.send({ t: 'in', mx: 0, my: 0, aim, fire: 1 }), 50);
  }

  let fireTimer = await engage();
  const hp0 = p2.me().hp;
  await waitFor(() => p2.me() && p2.me().hp < hp0, 6000, 'damage');
  check('bullets damage the enemy', p2.me().hp < hp0, `hp ${hp0} -> ${p2.me().hp}`);
  await waitFor(() => p1.state.roundKills[0] > 0, 8000, 'first kill');
  check('a kill is scored', p1.state.roundKills[0] >= 1, 'roundKills=' + JSON.stringify(p1.state.roundKills));
  check('kill event delivered', p1.hits.length > 0 || p2.hits.length > 0,
    JSON.stringify(p1.hits[0] || p2.hits[0] || {}));
  check('respawn puts the victim back alive', await (async () => {
    await waitFor(() => p2.me() && p2.me().alive, 6000, 'respawn');
    return p2.me().alive;
  })(), 'hp=' + p2.me().hp);

  await waitFor(() => p1.state.phase === 'roundEnd' || p1.state.roundWins[0] >= 1, 40000, 'round 1 end');
  check('round ends at the kill target', p1.state.roundWins[0] === 1,
    `phase=${p1.state.phase} wins=${JSON.stringify(p1.state.roundWins)} lastWinner=${p1.state.lastWinner}`);
  clearInterval(fireTimer);

  await waitFor(() => p1.state.phase === 'playing', 12000, 'round 2 starts');
  check('next round starts automatically', p1.state.phase === 'playing', 'round ' + p1.state.roundNo);
  fireTimer = await engage();
  await waitFor(() => p1.state.phase === 'matchEnd', 60000, 'match end');
  clearInterval(fireTimer);
  const st = p1.state;
  check('match ends at 2 round wins', st.roundWins[0] === 2, JSON.stringify(st.roundWins));
  check('scoreboard has kills and deaths', st.players.every((p) => typeof p.kills === 'number' && typeof p.deaths === 'number'),
    st.players.map((p) => `${p.name} k${p.kills} d${p.deaths}`).join(' | '));

  // ---- rematch back to lobby
  p1.send({ t: 'rematch' });
  await waitFor(() => p1.state.phase === 'lobby', 5000, 'lobby after rematch');
  check('host can return to the lobby', p1.state.phase === 'lobby' && p1.state.roundWins[0] === 0);

  // ---- disconnect handling
  p2.ws.close();
  await waitFor(() => p1.state.players.length === 1, 5000, 'player leaves');
  check('disconnect removes the player', p1.state.players.length === 1);

  const failed = results.filter((r) => !r.ok);
  log(`\n${results.length - failed.length}/${results.length} checks passed`);
  p1.ws.close();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { log('ERROR ' + e.message); process.exit(2); });
