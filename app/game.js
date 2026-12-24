/* MB Arena — LAN multiplayer top-down shooter.
   Client: lobby, input, rendering, network. Server (authoritative) lives in Dart
   inside the Flutter app; this page is served by that same Dart HTTP server. */
(function () {
'use strict';

const $ = (id) => document.getElementById(id);

/* ============================== i18n ============================== */
const STR = {
  en: {
    title: 'ARENA', joinAt: 'Join at', joinHint: 'Same Wi-Fi or phone hotspot. Friends type this address in the app.',
    players: 'Players', yourName: 'Your name', look: 'Character', team: 'Team', blue: 'Blue', red: 'Red',
    ready: 'Ready', notReady: 'Cancel ready', mode: 'Mode', start: 'Start match',
    needPlayers: 'Need {n} players ({c} connected)', allReady: 'Waiting for everyone to press Ready',
    host: 'HOST', you: 'you', wins: 'Rounds', matchOver: 'Match over', winner: 'Winner', draw: 'Draw',
    rematch: 'Rematch', waitingRematch: 'Waiting for the host to start a new match…',
    blueWins: 'Blue team wins the match', redWins: 'Red team wins the match',
    connecting: 'Connecting…', connected: 'Connected', disconnected: 'Connection lost — retrying…',
    full: 'Room is full (4 players)', killed: 'You were eliminated', respawn: 'Back in {s}',
    health: 'HP', roundOver: 'Round over', nextRound: 'Next round in {s}',
    kills: 'Kills', deaths: 'Deaths', waitPlayers: 'Waiting for players to join',
    controls: 'Drag the left side to move, drag the right side to aim and fire',
    roundN: 'Round {n}', roundWins: 'Wins {a}–{b}', timeLeft: '{m}:{s}', youWon: 'You win!', youLost: 'You lose',
    drawRound: 'Round drawn', noOne: 'nobody', hitBy: 'Eliminated by {n}', elim: 'You eliminated {n}'
  },
  ar: {
    title: 'ساحة', joinAt: 'انضم عبر', joinHint: 'نفس شبكة الواي فاي أو نقطة الاتصال. يكتب أصدقاؤك هذا العنوان داخل التطبيق.',
    players: 'اللاعبون', yourName: 'اسمك', look: 'الشخصية', team: 'الفريق', blue: 'الأزرق', red: 'الأحمر',
    ready: 'جاهز', notReady: 'إلغاء الجاهزية', mode: 'الوضع', start: 'ابدأ المباراة',
    needPlayers: 'يلزم {n} لاعبين (متصل الآن {c})', allReady: 'بانتظار أن يضغط الجميع «جاهز»',
    host: 'المضيف', you: 'أنت', wins: 'الجولات', matchOver: 'انتهت المباراة', winner: 'الفائز', draw: 'تعادل',
    rematch: 'مباراة أخرى', waitingRematch: 'بانتظار المضيف لبدء مباراة جديدة…',
    blueWins: 'فاز الفريق الأزرق بالمباراة', redWins: 'فاز الفريق الأحمر بالمباراة',
    connecting: 'جارٍ الاتصال…', connected: 'متصل', disconnected: 'انقطع الاتصال — إعادة المحاولة…',
    full: 'الغرفة ممتلئة (٤ لاعبين)', killed: 'تم القضاء عليك', respawn: 'عودة خلال {s}',
    health: 'الصحة', roundOver: 'انتهت الجولة', nextRound: 'الجولة التالية خلال {s}',
    kills: 'قتل', deaths: 'موت', waitPlayers: 'بانتظار انضمام اللاعبين',
    controls: 'اسحب يسار الشاشة للحركة، ويمينها للتصويب والإطلاق',
    roundN: 'الجولة {n}', roundWins: 'الجولات {a}–{b}', timeLeft: '{m}:{s}', youWon: 'فزت!', youLost: 'خسرت',
    drawRound: 'جولة متعادلة', noOne: 'لا أحد', hitBy: 'قضى عليك {n}', elim: 'قضيت على {n}'
  }
};
let lang = localStorage.getItem('arena_lang') || 'ar';
if (!STR[lang]) lang = 'ar';
function t(k, vars) {
  let s = (STR[lang] && STR[lang][k]) || (STR.en[k] || k);
  if (vars) for (const key in vars) s = s.replace('{' + key + '}', vars[key]);
  return s;
}
function applyLang() {
  const rtl = lang === 'ar';
  document.documentElement.lang = lang;
  document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  $('langBtn').textContent = rtl ? 'EN' : 'ع';
  document.querySelectorAll('[data-i]').forEach((el) => { el.textContent = t(el.dataset.i); });
  $('nameInput').placeholder = rtl ? 'لاعب' : 'Player';
  $('readyBtn').textContent = myReady ? t('notReady') : t('ready');
  buildLooks();
  renderLobby(true);
  renderResult();
}

/* ============================== characters ============================== */
const LOOKS = [
  { id: 'scout', body: '#4aa3ff', accent: '#0a2440', hat: 'cap' },
  { id: 'heavy', body: '#f5a623', accent: '#3a2400', hat: 'helmet' },
  { id: 'ninja', body: '#8b7bff', accent: '#191033', hat: 'hood' },
  { id: 'medic', body: '#2ec27e', accent: '#06251a', hat: 'cross' },
  { id: 'sniper', body: '#dfe8f2', accent: '#2b3a4b', hat: 'visor' },
  { id: 'tank', body: '#ff5f74', accent: '#3a1018', hat: 'mohawk' }
];
function lookById(id) { return LOOKS.find((l) => l.id === id) || LOOKS[0]; }

/* Draw one character facing up-ish. r = body radius in px. */
function drawChar(ctx, look, cx, cy, r, angle) {
  const L = lookById(look);
  ctx.save();
  ctx.translate(cx, cy);
  // shadow
  ctx.beginPath();
  ctx.ellipse(0, r * 0.55, r * 0.95, r * 0.42, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fill();
  ctx.rotate(angle || 0);
  // gun
  ctx.fillStyle = '#2b374a';
  ctx.fillRect(r * 0.3, -r * 0.19, r * 1.35, r * 0.38);
  ctx.fillStyle = '#0d131c';
  ctx.fillRect(r * 0.3, -r * 0.19, r * 0.45, r * 0.38);
  ctx.fillStyle = '#8fa6bd';
  ctx.fillRect(r * 1.45, -r * 0.12, r * 0.2, r * 0.24);
  // body
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = L.body;
  ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.18);
  ctx.strokeStyle = L.accent;
  ctx.stroke();
  // chest highlight so the body reads at small sizes
  ctx.beginPath();
  ctx.arc(-r * 0.22, -r * 0.22, r * 0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fill();
  // hat / accessory
  ctx.fillStyle = L.accent;
  if (L.hat === 'cap') {
    ctx.beginPath(); ctx.arc(0, 0, r * 0.62, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillRect(r * 0.1, -r * 0.72, r * 0.85, r * 0.22);
  } else if (L.hat === 'helmet') {
    ctx.beginPath(); ctx.arc(0, 0, r * 0.78, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
    ctx.fillStyle = L.body;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.5, Math.PI * 1.15, Math.PI * 1.85); ctx.fill();
  } else if (L.hat === 'hood') {
    ctx.beginPath(); ctx.arc(0, 0, r * 0.85, Math.PI * 0.9, Math.PI * 2.1); ctx.fill();
    ctx.fillStyle = L.body;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.42, Math.PI, Math.PI * 2); ctx.fill();
  } else if (L.hat === 'cross') {
    ctx.fillRect(-r * 0.12, -r * 0.55, r * 0.24, r * 0.7);
    ctx.fillRect(-r * 0.35, -r * 0.32, r * 0.7, r * 0.24);
  } else if (L.hat === 'visor') {
    ctx.fillStyle = '#0d1b2a';
    ctx.fillRect(-r * 0.1, -r * 0.34, r * 0.95, r * 0.3);
    ctx.fillStyle = '#6fe3ff';
    ctx.fillRect(r * 0.15, -r * 0.28, r * 0.55, r * 0.14);
  } else if (L.hat === 'mohawk') {
    ctx.beginPath();
    ctx.moveTo(-r * 0.5, -r * 0.1); ctx.lineTo(0, -r * 0.95); ctx.lineTo(r * 0.5, -r * 0.1);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function buildLooks() {
  const grid = $('lookGrid');
  grid.innerHTML = '';
  LOOKS.forEach((L) => {
    const cell = document.createElement('button');
    cell.className = 'lookcell' + (myLook === L.id ? ' sel' : '');
    cell.type = 'button';
    const cv = document.createElement('canvas');
    cv.width = 56; cv.height = 56;
    const ctx = cv.getContext('2d');
    drawChar(ctx, L.id, 28, 30, 15, -Math.PI / 2);
    cell.appendChild(cv);
    cell.onclick = () => { myLook = L.id; send({ t: 'look', look: myLook }); buildLooks(); };
    grid.appendChild(cell);
  });
}

/* ============================== state ============================== */
const qs = new URLSearchParams(location.search);
const isHost = qs.get('host') === '1';
const hostIp = qs.get('ip') || location.hostname;
const hostPort = qs.get('port') || location.port;
const MAX_PLAYERS = 4;

let myId = null;
let myName = (localStorage.getItem('arena_name') || (qs.get('name') || '')).slice(0, 12);
let myLook = localStorage.getItem('arena_look') || 'scout';
let myTeam = 0;
let myReady = false;
let state = null;
let world = { w: 1400, h: 720 };
let walls = [];
let connected = false;
let roomFull = false;
let ws = null;
let lastStateAt = 0;
let netLag = 0;

// local prediction for own player
let pred = { x: 0, y: 0, active: false };
let particles = [];
let shake = 0;
let prevPhase = '';
let prevHp = 100;
let toastTimer = 0;

/* ============================== network ============================== */
function send(o) {
  if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(o)); } catch (e) {} }
}
function connect() {
  if (roomFull) return;
  const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
  const url = proto + location.host + '/ws' + (isHost ? '?host=1' : '');
  try { ws = new WebSocket(url); } catch (e) { setTimeout(connect, 1500); return; }
  ws.onopen = () => {
    connected = true;
    setLobbyMsg('');
    send({ t: 'join', name: myName || (lang === 'ar' ? 'لاعب' : 'Player'), look: myLook });
    if (myName) send({ t: 'name', name: myName });
  };
  ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; } handle(m); };
  ws.onclose = () => {
    connected = false;
    if (!roomFull) setTimeout(connect, 1200);
  };
  ws.onerror = () => {};
}

function handle(m) {
  if (m.t === 'welcome') {
    myId = m.id;
    if (m.world) world = m.world;
    if (m.walls) walls = m.walls;
    if (typeof m.team === 'number') myTeam = m.team;
    if (m.name) myName = m.name;
    if (m.look) myLook = m.look;
  } else if (m.t === 's') {
    const now = performance.now();
    if (lastStateAt) netLag = now - lastStateAt;
    lastStateAt = now;
    state = m;
    onState();
  } else if (m.t === 'full') {
    roomFull = true;
    setLobbyMsg(t('full'));
  } else if (m.t === 'hit') {
    if (m.by === myId) showToast(t('elim', { n: m.name || '?' }));
    else if (m.on === myId) { shake = 8; showToast(t('hitBy', { n: m.name || '?' })); }
  }
}

function me() {
  if (!state || !state.players) return null;
  return state.players.find((p) => p.id === myId) || null;
}
function byId(id) { return state && state.players ? state.players.find((p) => p.id === id) : null; }

/* ============================== lobby UI ============================== */
let lobbySig = '';
function setLobbyMsg(s) { $('lobbyMsg').textContent = s || ''; }

function renderLobby(force) {
  if (!state) return;
  const meP = me();
  if (meP) { myTeam = meP.team; myReady = meP.ready; }
  const sig = JSON.stringify([state.phase, state.mode, state.players, myId, lang, myReady, myLook, state.hostId]);
  if (!force && sig === lobbySig) return;
  lobbySig = sig;

  const cap = state.mode === 1 ? 2 : 4;
  $('playerCount').textContent = state.players.length + '/' + cap;

  const list = $('playerList');
  list.innerHTML = '';
  for (let i = 0; i < cap; i++) {
    const p = state.players[i];
    const row = document.createElement('div');
    row.className = 'prow' + (p ? '' : ' empty');
    if (p) {
      const cv = document.createElement('canvas');
      cv.className = 'avatar'; cv.width = 52; cv.height = 52;
      drawChar(cv.getContext('2d'), p.look, 26, 28, 14, -Math.PI / 2);
      row.appendChild(cv);
      const nm = document.createElement('div');
      nm.className = 'pname';
      nm.textContent = p.name + (p.id === myId ? ' (' + t('you') + ')' : '');
      row.appendChild(nm);
      const tb = document.createElement('span');
      tb.className = 'tag ' + (p.team === 0 ? 'b' : 'r');
      tb.textContent = p.team === 0 ? t('blue') : t('red');
      row.appendChild(tb);
      if (p.host) { const h = document.createElement('span'); h.className = 'tag host'; h.textContent = t('host'); row.appendChild(h); }
      const st = document.createElement('span');
      st.className = 'tag ' + (p.ready ? 'ready' : 'wait');
      st.textContent = p.ready ? '✓' : '…';
      row.appendChild(st);
    } else {
      const nm = document.createElement('div');
      nm.className = 'pname';
      nm.textContent = t('waitPlayers');
      row.appendChild(nm);
    }
    list.appendChild(row);
  }

  $('joinBox').classList.toggle('hidden', !isHost);
  $('joinUrl').textContent = 'http://' + hostIp + (hostPort ? ':' + hostPort : '');
  $('hostBox').classList.toggle('hidden', !isHost);
  $('startBtn').classList.toggle('hidden', !isHost);
  $('readyBtn').textContent = myReady ? t('notReady') : t('ready');
  $('readyBtn').classList.toggle('off', false);
  $('teamBlue').classList.toggle('sel', myTeam === 0);
  $('teamRed').classList.toggle('sel', myTeam === 1);
  $('mode1').classList.toggle('sel', state.mode === 1);
  $('mode2').classList.toggle('sel', state.mode === 2);
  if (document.activeElement !== $('nameInput') && $('nameInput').value !== (myName || '')) $('nameInput').value = myName || '';

  if (isHost) {
    const need = state.mode === 1 ? 2 : 4;
    const allReady = state.players.length === need && state.players.every((p) => p.ready);
    $('startBtn').classList.toggle('off', !allReady);
    $('startHint').textContent = allReady ? '' : (state.players.length < need
      ? t('needPlayers', { n: need, c: state.players.length }) : t('allReady'));
  }
  if (!connected) setLobbyMsg(t('disconnected'));
}

/* ============================== screen flow ============================== */
function onState() {
  if (!state) return;
  const ph = state.phase;
  $('lobby').classList.toggle('hidden', ph !== 'lobby');
  $('hud').classList.toggle('hidden', ph === 'lobby' || ph === 'matchEnd');
  $('result').classList.toggle('hidden', ph !== 'matchEnd');
  if (ph === 'lobby') { renderLobby(false); }
  if (ph === 'matchEnd' && prevPhase !== 'matchEnd') renderResult();
  if (ph !== prevPhase) {
    if (ph === 'playing') {
      pred.active = false; particles.length = 0;
      if (!window.__hintShown && state.roundNo <= 1) {
        window.__hintShown = true;
        showToast(t('controls'), 6000);
      }
    }
    if (ph === 'roundEnd' || ph === 'matchEnd') { input.fire = false; input.mx = 0; input.my = 0; }
    prevPhase = ph;
  }
  const m = me();
  if (m && m.hp < prevHp) shake = Math.min(10, shake + 4);
  prevHp = m ? m.hp : 100;
}

function renderResult() {
  if (!state) return;
  const meP = me();
  const blueWin = state.roundWins[0] > state.roundWins[1];
  const tie = state.roundWins[0] === state.roundWins[1];
  let title;
  if (tie) title = t('draw');
  else title = blueWin ? t('blueWins') : t('redWins');
  $('resTitle').textContent = title;
  const rows = state.players.slice().sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  const tb = $('resTable');
  tb.innerHTML = '';
  rows.forEach((p) => {
    const r = document.createElement('div');
    r.className = 'rrow';
    const cv = document.createElement('canvas');
    cv.width = 40; cv.height = 40;
    drawChar(cv.getContext('2d'), p.look, 20, 22, 12, -Math.PI / 2);
    r.appendChild(cv);
    const nm = document.createElement('div');
    nm.className = 'rn';
    nm.textContent = p.name + (p.id === myId ? ' (' + t('you') + ')' : '');
    r.appendChild(nm);
    const k = document.createElement('div'); k.className = 'rk'; k.textContent = p.kills + ' ' + t('kills'); r.appendChild(k);
    const d = document.createElement('div'); d.className = 'rd'; d.textContent = p.deaths + ' ' + t('deaths'); r.appendChild(d);
    tb.appendChild(r);
  });
  $('againBtn').classList.toggle('hidden', !isHost);
  $('resWait').textContent = isHost ? '' : t('waitingRematch');
}

/* ============================== input ============================== */
const input = { mx: 0, my: 0, aim: 0, fire: false };
const sticks = { move: null, aim: null };
const keys = {};
let mouseAim = null;

function stickEl(which) { return which === 'move' ? $('stickL') : $('stickR'); }

function placeStick(which, x, y) {
  const el = stickEl(which);
  el.classList.remove('hidden');
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  const knob = el.querySelector('.knob');
  knob.style.margin = '-22px 0 0 -22px';
  knob.style.left = '50%';
  knob.style.top = '50%';
}

function moveKnob(which, dx, dy) {
  const el = stickEl(which);
  const knob = el.querySelector('.knob');
  const max = 34;
  const d = Math.hypot(dx, dy);
  const k = d > max ? max / d : 1;
  knob.style.left = 'calc(50% + ' + (dx * k) + 'px)';
  knob.style.top = 'calc(50% + ' + (dy * k) + 'px)';
}

function hideStick(which) { stickEl(which).classList.add('hidden'); }

const cv = $('game');

function onDown(e) {
  if (!state || state.phase !== 'playing') return;
  const rect = cv.getBoundingClientRect();
  const x = e.clientX - rect.left, y = e.clientY - rect.top;
  const which = x < rect.width * 0.5 ? 'move' : 'aim';
  if (sticks[which]) return;
  sticks[which] = { id: e.pointerId, ox: x, oy: y };
  placeStick(which, x, y);
  if (which === 'aim') input.fire = true;
  e.preventDefault();
}
function onMove(e) {
  for (const which in sticks) {
    const s = sticks[which];
    if (s && s.id === e.pointerId) {
      const rect = cv.getBoundingClientRect();
      const x = e.clientX - rect.left, y = e.clientY - rect.top;
      const dx = x - s.ox, dy = y - s.oy;
      moveKnob(which, dx, dy);
      const d = Math.hypot(dx, dy) || 1;
      if (which === 'move') {
        const mag = Math.min(1, d / 44);
        input.mx = (dx / d) * mag; input.my = (dy / d) * mag;
      } else {
        input.aim = Math.atan2(dy, dx);
        input.fire = true;
      }
      e.preventDefault();
      return;
    }
  }
  if (e.pointerType === 'mouse' && state && state.phase === 'playing') {
    const rect = cv.getBoundingClientRect();
    mouseAim = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
}
function onUp(e) {
  for (const which in sticks) {
    const s = sticks[which];
    if (s && s.id === e.pointerId) {
      sticks[which] = null;
      hideStick(which);
      if (which === 'move') { input.mx = 0; input.my = 0; }
      else input.fire = false;
    }
  }
}
cv.addEventListener('pointerdown', onDown, { passive: false });
cv.addEventListener('pointermove', onMove, { passive: false });
cv.addEventListener('pointerup', onUp);
cv.addEventListener('pointercancel', onUp);
cv.addEventListener('pointerleave', onUp);
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('mousedown', (e) => { if (e.button === 0 && state && state.phase === 'playing') input.fire = true; });
window.addEventListener('mouseup', () => { if (!sticks.aim) input.fire = false; });

window.addEventListener('keydown', (e) => {
  keys[e.key.toLowerCase()] = true;
  if (e.key === ' ') { input.fire = true; e.preventDefault(); }
});
window.addEventListener('keyup', (e) => {
  keys[e.key.toLowerCase()] = false;
  if (e.key === ' ') input.fire = false;
});

function applyKeys(dt) {
  let mx = 0, my = 0;
  if (keys['a'] || keys['arrowleft']) mx -= 1;
  if (keys['d'] || keys['arrowright']) mx += 1;
  if (keys['w'] || keys['arrowup']) my -= 1;
  if (keys['s'] || keys['arrowdown']) my += 1;
  if (mx || my) {
    const d = Math.hypot(mx, my);
    input.mx = mx / d; input.my = my / d;
  } else if (!sticks.move) { input.mx = 0; input.my = 0; }
  const m = me();
  if (m && mouseAim) {
    const p = screenToWorld(mouseAim.x, mouseAim.y);
    input.aim = Math.atan2(p.y - m.y, p.x - m.x);
  }
}

/* ============================== prediction ============================== */
const SPEED = 200, PR = 18;
function blocked(x, y, r) {
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (x + r > w.x && x - r < w.x + w.w && y + r > w.y && y - r < w.y + w.h) return true;
  }
  return false;
}
function moveWithWalls(p, dx, dy, r) {
  if (!blocked(p.x + dx, p.y, r)) p.x += dx;
  if (!blocked(p.x, p.y + dy, r)) p.y += dy;
}
function stepLocal(dt) {
  const m = me();
  if (!m) return;
  if (!pred.active || !m.alive) { pred.x = m.x; pred.y = m.y; pred.active = true; return; }
  const sp = SPEED * dt;
  moveWithWalls(pred, input.mx * sp, input.my * sp, PR);
  const dx = m.x - pred.x, dy = m.y - pred.y;
  const d = Math.hypot(dx, dy);
  if (d > 110) { pred.x = m.x; pred.y = m.y; }
  else { pred.x += dx * 0.22; pred.y += dy * 0.22; }
}

/* ============================== view / render ============================== */
let view = { s: 1, ox: 0, oy: 0, dpr: 1, w: 0, h: 0 };
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.floor(window.innerWidth * dpr);
  cv.height = Math.floor(window.innerHeight * dpr);
  cv.style.width = window.innerWidth + 'px';
  cv.style.height = window.innerHeight + 'px';
  view.dpr = dpr; view.w = cv.width; view.h = cv.height;
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 120));

function screenToWorld(x, y) {
  const dpr = view.dpr;
  return { x: (x * dpr - view.ox) / view.s, y: (y * dpr - view.oy) / view.s };
}

const TEAM_COL = ['#3f8cff', '#ff5f74'];
const TEAM_COL_DIM = ['#173055', '#4a1a24'];

function draw() {
  const ctx = cv.getContext('2d');
  const dpr = view.dpr;
  const s = Math.min(view.w / world.w, view.h / world.h);
  const ox = (view.w - world.w * s) / 2;
  const oy = (view.h - world.h * s) / 2;
  view.s = s; view.ox = ox; view.oy = oy;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#070b10';
  ctx.fillRect(0, 0, view.w, view.h);

  let sx = 0, sy = 0;
  if (shake > 0.2) { sx = (Math.random() - 0.5) * shake * dpr; sy = (Math.random() - 0.5) * shake * dpr; shake *= 0.86; }
  ctx.setTransform(s, 0, 0, s, ox + sx, oy + sy);

  // floor
  const g = ctx.createLinearGradient(0, 0, 0, world.h);
  g.addColorStop(0, '#121b26'); g.addColorStop(1, '#0d141d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, world.w, world.h);
  ctx.strokeStyle = 'rgba(70,110,150,0.13)';
  ctx.lineWidth = 1 / s;
  ctx.beginPath();
  for (let x = 0; x <= world.w; x += 70) { ctx.moveTo(x, 0); ctx.lineTo(x, world.h); }
  for (let y = 0; y <= world.h; y += 70) { ctx.moveTo(0, y); ctx.lineTo(world.w, y); }
  ctx.stroke();

  // team spawn tints
  ctx.fillStyle = 'rgba(63,140,255,0.06)';
  ctx.fillRect(0, 0, 150, world.h);
  ctx.fillStyle = 'rgba(255,95,116,0.06)';
  ctx.fillRect(world.w - 150, 0, 150, world.h);

  // walls
  for (const w of walls) {
    ctx.fillStyle = '#1b2836';
    ctx.fillRect(w.x, w.y, w.w, w.h);
    ctx.fillStyle = '#2a3d51';
    ctx.fillRect(w.x, w.y, w.w, Math.min(6, w.h));
    ctx.strokeStyle = '#0a1017';
    ctx.lineWidth = 2 / s;
    ctx.strokeRect(w.x, w.y, w.w, w.h);
  }

  if (!state || !state.players) return;

  // bullets
  for (const b of state.bullets || []) {
    const dx = Math.cos(b.a), dy = Math.sin(b.a);
    ctx.strokeStyle = b.team === 0 ? '#9ccbff' : '#ffb3bd';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - dx * 26, b.y - dy * 26);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(b.x, b.y, 2.6, 0, 6.2832); ctx.fill();
  }

  // particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * 0.016; p.y += p.vy * 0.016; p.life -= 0.03;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.c;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
    ctx.globalAlpha = 1;
  }

  // players
  const meP = me();
  for (const p of state.players) {
    if (!p.alive) continue;
    const mine = p.id === myId;
    let x = p.x, y = p.y;
    if (mine && pred.active) { x = pred.x; y = pred.y; }
    // team ring
    ctx.beginPath();
    ctx.arc(x, y, PR + 5, 0, 6.2832);
    ctx.strokeStyle = TEAM_COL[p.team] || '#888';
    ctx.lineWidth = 3;
    ctx.stroke();
    drawChar(ctx, p.look, x, y, PR, p.a);
    if (mine) {
      ctx.beginPath();
      ctx.arc(x, y, PR + 10, 0, 6.2832);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    // name
    ctx.font = '800 15px -apple-system,Roboto,sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = mine ? '#ffffff' : '#c8d8e8';
    ctx.fillText(p.name, x, y - PR - 22);
    // hp bar
    const bw = 48, bh = 6;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x - bw / 2, y - PR - 18, bw, bh);
    const hp = Math.max(0, Math.min(100, p.hp)) / 100;
    ctx.fillStyle = hp > 0.55 ? '#38d68b' : (hp > 0.25 ? '#ffcc4d' : '#ff5f74');
    ctx.fillRect(x - bw / 2, y - PR - 18, bw * hp, bh);
  }
}

/* ============================== HUD ============================== */
function fmtTime(sec) {
  sec = Math.max(0, Math.ceil(sec));
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
}
function showToast(s, ms) {
  const el = $('killMsg');
  el.textContent = s;
  el.style.opacity = '1';
  toastTimer = performance.now() + (ms || 2200);
}
function updateHud() {
  if (!state) return;
  const m = me();
  $('scoreBlue').textContent = state.roundWins[0];
  $('scoreRed').textContent = state.roundWins[1];
  const rk = state.roundKills || [0, 0];
  $('roundInfo').textContent = t('roundN', { n: state.roundNo }) + ' · ' + rk[0] + '-' + rk[1] + ' · ' + fmtTime(state.timeLeft);
  const hp = m ? Math.max(0, m.hp) : 0;
  $('hpBar').style.width = hp + '%';
  $('hpBar').style.background = hp > 55 ? 'linear-gradient(90deg,#38d68b,#1fa968)'
    : (hp > 25 ? 'linear-gradient(90deg,#ffcc4d,#f5a623)' : 'linear-gradient(90deg,#ff5f74,#e03a52)');
  $('hpText').textContent = Math.round(hp);
  const dead = $('deadMsg');
  if (m && !m.alive && state.phase === 'playing') {
    dead.classList.remove('hidden');
    dead.textContent = t('killed') + ' · ' + t('respawn', { s: Math.max(0, Math.ceil(m.rs || 0)) });
  } else dead.classList.add('hidden');

  const banner = $('banner');
  if (state.phase === 'roundEnd') {
    banner.classList.remove('hidden');
    const who = state.lastWinner === 0 ? t('blueWins').replace(/ .*/, '') : (state.lastWinner === 1 ? t('redWins').replace(/ .*/, '') : t('drawRound'));
    const label = state.lastWinner === 0 ? t('blue') : (state.lastWinner === 1 ? t('red') : '');
    banner.textContent = (state.lastWinner >= 0 ? label + ' · ' : '') + t('nextRound', { s: Math.max(0, Math.ceil(state.holdLeft)) });
  } else if (state.phase === 'playing' && state.holdLeft > 0) {
    banner.classList.remove('hidden');
    banner.textContent = String(Math.ceil(state.holdLeft));
  } else banner.classList.add('hidden');

  if (toastTimer && performance.now() > toastTimer) { $('killMsg').style.opacity = '0'; toastTimer = 0; }
}

/* ============================== main loop ============================== */
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state && state.phase === 'playing') {
    applyKeys(dt);
    stepLocal(dt);
    updateHud();
  } else if (state) {
    updateHud();
  }
  draw();
  requestAnimationFrame(frame);
}

/* ============================== wire UI ============================== */
$('langBtn').onclick = () => {
  lang = lang === 'ar' ? 'en' : 'ar';
  localStorage.setItem('arena_lang', lang);
  applyLang();
};
let nameTimer = null;
$('nameInput').addEventListener('input', (e) => {
  myName = e.target.value.slice(0, 12);
  localStorage.setItem('arena_name', myName);
  clearTimeout(nameTimer);
  nameTimer = setTimeout(() => send({ t: 'name', name: myName || (lang === 'ar' ? 'لاعب' : 'Player') }), 250);
});
$('teamBlue').onclick = () => send({ t: 'team', team: 0 });
$('teamRed').onclick = () => send({ t: 'team', team: 1 });
$('readyBtn').onclick = () => send({ t: 'ready', ready: !myReady });
$('mode1').onclick = () => send({ t: 'mode', mode: 1 });
$('mode2').onclick = () => send({ t: 'mode', mode: 2 });
$('startBtn').onclick = () => { if (!$('startBtn').classList.contains('off')) send({ t: 'start' }); };
$('againBtn').onclick = () => send({ t: 'rematch' });

setInterval(() => {
  if (!state || state.phase !== 'playing') return;
  send({ t: 'in', mx: input.mx, my: input.my, aim: input.aim, fire: input.fire ? 1 : 0 });
}, 50);

/* ============================== boot ============================== */
resize();
applyLang();
$('nameInput').value = myName;
connect();
requestAnimationFrame(frame);

// test hook (used by the automated play test)
window.__arena = {
  get state() { return state; },
  get myId() { return myId; },
  get isHost() { return isHost; },
  get connected() { return connected; },
  get input() { return input; },
  send: send,
  setInput: (o) => { Object.assign(input, o); },
  setKeys: (k, v) => { keys[k] = v; },
  aimAt: (wx, wy) => { const m = me(); if (m) input.aim = Math.atan2(wy - m.y, wx - m.x); }
};
})();
