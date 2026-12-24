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
    if (m.t === 'welcome') { c.id = m.id; c.world = m.world; c.walls = m.walls; }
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

// Grid BFS over the arena so the scripted fighter can walk around walls
// instead of jamming into them. The walls come from the live state message.
function findPath(walls, world, from, to, radius = 30) {
  const CELL = 20;
  const cols = Math.ceil(world.w / CELL), rows = Math.ceil(world.h / CELL);
  const blocked = (cx, cy) => {
    const x = cx * CELL + CELL / 2, y = cy * CELL + CELL / 2;
    for (const w of walls) {
      if (x > w.x - radius && x < w.x + w.w + radius && y > w.y - radius && y < w.y + w.h + radius) return true;
    }
    return false;
  };
  const cell = (x, y) => [Math.max(0, Math.min(cols - 1, Math.floor(x / CELL))), Math.max(0, Math.min(rows - 1, Math.floor(y / CELL)))];
  let start = cell(from.x, from.y), goal = cell(to.x, to.y);
  const snap = (c) => {
    if (!blocked(c[0], c[1])) return c;
    for (let r = 1; r <= 8; r++) {
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
        const n = [c[0] + dx, c[1] + dy];
        if (n[0] < 0 || n[1] < 0 || n[0] >= cols || n[1] >= rows) continue;
        if (!blocked(n[0], n[1])) return n;
      }
    }
    return c;
  };
  start = snap(start); goal = snap(goal);
  const key = (c) => c[1] * cols + c[0];
  const prev = new Map(), seen = new Set([key(start)]);
  const q = [start];
  let found = false;
  while (q.length) {
    const cur = q.shift();
    if (cur[0] === goal[0] && cur[1] === goal[1]) { found = true; break; }
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
      const n = [cur[0] + dx, cur[1] + dy];
      if (n[0] < 0 || n[1] < 0 || n[0] >= cols || n[1] >= rows) continue;
      if (seen.has(key(n)) || blocked(n[0], n[1])) continue;
      seen.add(key(n)); prev.set(key(n), cur); q.push(n);
    }
  }
  if (!found) return null;
  const path = [];
  let cur = goal;
  while (cur) { path.push({ x: cur[0] * CELL + CELL / 2, y: cur[1] * CELL + CELL / 2 }); cur = prev.get(key(cur)); }
  path.reverse();
  path.push({ x: to.x, y: to.y });
  return path;
}

async function walkPath(c, to, maxMs = 20000) {
  const me = c.me();
  const path = findPath(c.walls, c.world, me, to);
  if (!path) throw new Error(`${c.name}: no path from ${me.x.toFixed(0)},${me.y.toFixed(0)} to ${to.x},${to.y}`);
  const t0 = Date.now();
  let i = 0;
  while (i < path.length && Date.now() - t0 < maxMs) {
    const p = c.me();
    const wp = path[i];
    const dx = wp.x - p.x, dy = wp.y - p.y;
    if (Math.hypot(dx, dy) < 16) { i++; continue; }
    const mx = Math.abs(dx) > 6 ? Math.sign(dx) : 0;
    const my = Math.abs(dy) > 6 ? Math.sign(dy) : 0;
    c.send({ t: 'in', mx, my, aim: 0, fire: 0 });
    await sleep(70);
  }
  c.send({ t: 'in', mx: 0, my: 0, aim: 0, fire: 0 });
  const p = c.me();
  return Math.hypot(p.x - to.x, p.y - to.y) < 40;
}

// straight-line sight test against the real walls
function hasLOS(walls, a, b) {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 6);
  for (let i = 1; i < n; i++) {
    const x = a.x + (b.x - a.x) * (i / n), y = a.y + (b.y - a.y) * (i / n);
    for (const w of walls) {
      if (x > w.x && x < w.x + w.w && y > w.y && y < w.y + w.h) return false;
    }
  }
  return true;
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
  await walkPath(p1, { x: 680, y: 500 });
  const after = { ...p1.me() };
  check('movement moves the player on the server', Math.hypot(after.x - before.x, after.y - before.y) > 300,
    `(${before.x.toFixed(0)},${before.y.toFixed(0)}) -> (${after.x.toFixed(0)},${after.y.toFixed(0)})`);
  // push straight into the bottom wall for a moment: the server must stop the player
  for (let i = 0; i < 18; i++) { p1.send({ t: 'in', mx: 0, my: 1, aim: 0, fire: 0 }); await sleep(70); }
  p1.send({ t: 'in', mx: 0, my: 0, aim: 0, fire: 0 });
  await sleep(200);
  const walled = p1.me();
  check('walls block movement', walled.y <= 516, 'y=' + walled.y.toFixed(1) + ' (wall face at 544, radius 30)');

  // ---- play rounds: walk to a clear firing lane, then shoot until the round ends
  async function engage() {
    const t = p2.me();
    const cands = [];
    for (const dx of [-240, 240, -180, 180, -130, 130]) {
      for (const dy of [0, -40, 40, -80, 80]) {
        cands.push({
          x: Math.max(70, Math.min(1030, t.x + dx)),
          y: Math.max(70, Math.min(490, t.y + dy)),
        });
      }
    }
    let ok = false;
    for (const c of cands) {
      try { await walkPath(p1, c, 9000); } catch (e) { continue; }
      if (hasLOS(p1.walls, p1.me(), p2.me())) { ok = true; break; }
    }
    const t2 = p2.me(), m1 = p1.me();
    const aim = Math.atan2(t2.y - m1.y, t2.x - m1.x);
    check('players are in line of sight', ok,
      `me ${m1.x.toFixed(0)},${m1.y.toFixed(0)} vs ${t2.x.toFixed(0)},${t2.y.toFixed(0)} dist ${Math.hypot(t2.x - m1.x, t2.y - m1.y).toFixed(0)}`);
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
