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

/* ---------------- drawing helpers ---------------- */
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  r = Math.min(255, Math.round(r * f));
  g = Math.min(255, Math.round(g * f));
  b = Math.min(255, Math.round(b * f));
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}
function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/* One fighter seen from above: shadow, legs, torso, arms, rifle, helmet.
   r = body radius in px, angle = facing, opt = {team, walk, firing, flash} */
function drawChar(ctx, look, cx, cy, r, angle, opt) {
  const L = lookById(look);
  const o = opt || {};
  const walk = o.walk || 0;
  const firing = o.firing || 0;
  const flash = o.flash || 0;

  ctx.save();
  ctx.translate(cx, cy);

  // soft ground shadow
  const sh = ctx.createRadialGradient(0, r * 0.5, r * 0.1, 0, r * 0.5, r * 1.3);
  sh.addColorStop(0, 'rgba(0,0,0,0.55)');
  sh.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.5, r * 1.15, r * 0.62, 0, 0, 6.2832);
  ctx.fill();

  ctx.rotate(angle || 0);

  // legs behind the body
  const swing = Math.sin(walk) * r * 0.16;
  ctx.fillStyle = '#111823';
  roundRect(ctx, -r * 0.86, -r * 0.56 + swing, r * 0.62, r * 0.34, r * 0.16); ctx.fill();
  roundRect(ctx, -r * 0.86, r * 0.22 - swing, r * 0.62, r * 0.34, r * 0.16); ctx.fill();

  // shoulders: wide across the facing direction
  const tg = ctx.createLinearGradient(-r * 0.6, 0, r * 0.6, 0);
  tg.addColorStop(0, shade(L.body, 0.55));
  tg.addColorStop(0.55, L.body);
  tg.addColorStop(1, shade(L.body, 1.35));
  ctx.fillStyle = tg;
  roundRect(ctx, -r * 0.62, -r * 0.82, r * 1.16, r * 1.64, r * 0.44);
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, r * 0.08);
  ctx.strokeStyle = shade(L.accent, 0.95);
  ctx.stroke();

  // shoulder pads in the team colour
  const pad = (o.team === 0) ? '#3d86e8' : (o.team === 1 ? '#e8485f' : shade(L.accent, 1.2));
  ctx.fillStyle = pad;
  roundRect(ctx, -r * 0.5, -r * 0.92, r * 0.72, r * 0.42, r * 0.2); ctx.fill();
  roundRect(ctx, -r * 0.5, r * 0.5, r * 0.72, r * 0.42, r * 0.2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  roundRect(ctx, -r * 0.46, -r * 0.88, r * 0.5, r * 0.1, r * 0.05); ctx.fill();
  roundRect(ctx, -r * 0.46, r * 0.54, r * 0.5, r * 0.1, r * 0.05); ctx.fill();

  // rifle over the body so it always reads
  ctx.fillStyle = '#232d3d';
  roundRect(ctx, r * 0.3, -r * 0.13, r * 1.6, r * 0.26, r * 0.06); ctx.fill();
  ctx.fillStyle = 'rgba(200,230,255,0.5)';
  roundRect(ctx, r * 0.3, -r * 0.13, r * 1.6, r * 0.07, r * 0.03); ctx.fill();
  ctx.fillStyle = '#3d4d64';
  roundRect(ctx, r * 0.42, r * 0.1, r * 0.18, r * 0.3, r * 0.06); ctx.fill();
  ctx.fillStyle = '#0b1017';
  roundRect(ctx, r * 1.72, -r * 0.085, r * 0.2, r * 0.17, r * 0.05); ctx.fill();

  // head, forward of the shoulders
  const hx = r * 0.34;
  const hg = ctx.createRadialGradient(hx - r * 0.16, -r * 0.2, r * 0.05, hx, 0, r * 0.56);
  hg.addColorStop(0, shade(L.body, 2.05));
  hg.addColorStop(0.55, shade(L.body, 1.15));
  hg.addColorStop(1, shade(L.body, 0.5));
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.arc(hx, 0, r * 0.43, 0, 6.2832);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = Math.max(1, r * 0.06);
  ctx.stroke();

  // no face from above: a soft brim shadow at the front of the helmet, and a
  // highlight on the crown, so the helmet reads as a dome rather than a face
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath();
  ctx.ellipse(hx + r * 0.22, 0, r * 0.18, r * 0.34, 0, 0, 6.2832);
  ctx.fill();
  const crown = ctx.createRadialGradient(hx - r * 0.14, -r * 0.18, r * 0.03, hx - r * 0.1, -r * 0.12, r * 0.34);
  crown.addColorStop(0, 'rgba(255,255,255,0.55)');
  crown.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = crown;
  ctx.beginPath();
  ctx.arc(hx - r * 0.08, -r * 0.1, r * 0.3, 0, 6.2832);
  ctx.fill();

  // look accessory on the helmet
  ctx.fillStyle = shade(L.accent, 1.3);
  if (L.hat === 'cap') {
    ctx.beginPath();
    ctx.arc(hx, 0, r * 0.43, Math.PI * 1.06, Math.PI * 1.94);
    ctx.fill();
    roundRect(ctx, hx - r * 0.1, -r * 0.54, r * 0.48, r * 0.13, r * 0.06); ctx.fill();
  } else if (L.hat === 'helmet') {
    ctx.beginPath();
    ctx.arc(hx, 0, r * 0.47, Math.PI * 0.96, Math.PI * 2.04);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    ctx.beginPath();
    ctx.arc(hx - r * 0.1, -r * 0.16, r * 0.2, Math.PI, Math.PI * 1.7);
    ctx.fill();
  } else if (L.hat === 'hood') {
    ctx.beginPath();
    ctx.arc(hx, 0, r * 0.5, Math.PI * 0.86, Math.PI * 2.14);
    ctx.fill();
  } else if (L.hat === 'cross') {
    roundRect(ctx, hx - r * 0.08, -r * 0.42, r * 0.16, r * 0.5, r * 0.05); ctx.fill();
    roundRect(ctx, hx - r * 0.25, -r * 0.26, r * 0.5, r * 0.16, r * 0.05); ctx.fill();
  } else if (L.hat === 'visor') {
    ctx.fillStyle = '#0a1119';
    roundRect(ctx, hx - r * 0.1, -r * 0.3, r * 0.62, r * 0.6, r * 0.16); ctx.fill();
    ctx.fillStyle = '#6fe3ff';
    roundRect(ctx, hx + r * 0.06, -r * 0.24, r * 0.36, r * 0.18, r * 0.07); ctx.fill();
  } else if (L.hat === 'mohawk') {
    ctx.beginPath();
    ctx.moveTo(hx - r * 0.42, 0);
    ctx.lineTo(hx, -r * 0.6);
    ctx.lineTo(hx + r * 0.42, 0);
    ctx.closePath();
    ctx.fill();
  }

  // muzzle flash at the barrel
  if (firing > 0.05) {
    const fx = r * 1.98;
    const fg = ctx.createRadialGradient(fx, 0, 0, fx, 0, r * 0.95);
    fg.addColorStop(0, 'rgba(255,255,240,' + (0.95 * firing) + ')');
    fg.addColorStop(0.3, 'rgba(255,206,110,' + (0.85 * firing) + ')');
    fg.addColorStop(1, 'rgba(255,120,20,0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(fx, 0, r * 0.95, 0, 6.2832);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,252,230,' + (0.95 * firing) + ')';
    ctx.beginPath();
    ctx.arc(fx, 0, r * 0.24, 0, 6.2832);
    ctx.fill();
  }

  // damage flash
  if (flash > 0.02) {
    ctx.globalAlpha = Math.min(0.75, flash);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.98, 0, 6.2832);
    ctx.fill();
    ctx.globalAlpha = 1;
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
function sendSize() {
  try {
    const f = document.getElementById('lobbyFooter');
    const r = f ? f.getBoundingClientRect() : null;
    send({
      t: 'size', w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio || 1,
      land: window.matchMedia('(orientation: landscape)').matches ? 1 : 0,
      ft: r ? Math.round(r.top) : -1, fb: r ? Math.round(r.bottom) : -1,
      fd: f ? getComputedStyle(f).flexDirection : '?',
    });
  } catch (e) {}
}
window.addEventListener('resize', () => { resize(); sendSize(); });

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
  $('fireBtn').classList.toggle('hidden', ph !== 'playing');
  $('result').classList.toggle('hidden', ph !== 'matchEnd');
  if (ph === 'lobby') { renderLobby(false); }
  if (ph === 'matchEnd' && prevPhase !== 'matchEnd') renderResult();
  if (ph !== prevPhase) {
    if (ph === 'playing') {
      pred.active = false; particles.length = 0;
      // drop focus and the soft keyboard when the match starts, so the first
      // BACK leaves the match instead of only closing the keyboard
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      if (!window.__hintShown && state.roundNo <= 1) {
        window.__hintShown = true;
        showCtrlHint();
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
const fireBtn = $('fireBtn');
fireBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  input.fire = true;
  fireBtn.classList.add('down');
});
const fireOff = () => { input.fire = false; fireBtn.classList.remove('down'); };
fireBtn.addEventListener('pointerup', fireOff);
fireBtn.addEventListener('pointercancel', fireOff);
fireBtn.addEventListener('pointerleave', fireOff);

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
const SPEED = 210, PR = 30;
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

const TEAM_COL = ['#4a9bff', '#ff5f74'];

/* The floor, the walls and the lighting never change, so they are painted once
   into an offscreen canvas and blitted every frame. */
let bgCanvas = null;
let bgKey = '';
function buildBackground() {
  const c = document.createElement('canvas');
  c.width = world.w;
  c.height = world.h;
  const g = c.getContext('2d');

  // base floor
  const base = g.createLinearGradient(0, 0, world.w * 0.35, world.h);
  base.addColorStop(0, '#16202c');
  base.addColorStop(0.5, '#101923');
  base.addColorStop(1, '#0a1119');
  g.fillStyle = base;
  g.fillRect(0, 0, world.w, world.h);

  // floor plates
  const T = 70;
  for (let y = 0; y < world.h; y += T) {
    for (let x = 0; x < world.w; x += T) {
      const odd = ((x / T) + (y / T)) % 2 === 0;
      g.fillStyle = odd ? 'rgba(255,255,255,0.014)' : 'rgba(0,0,0,0.10)';
      g.fillRect(x + 1, y + 1, T - 2, T - 2);
      // plate edge
      g.strokeStyle = 'rgba(120,170,220,0.05)';
      g.lineWidth = 1;
      g.strokeRect(x + 0.5, y + 0.5, T - 1, T - 1);
    }
  }

  // painted lanes
  g.fillStyle = 'rgba(90,150,220,0.05)';
  g.fillRect(0, world.h * 0.5 - 60, world.w, 120);

  // spawn zones with team glow
  const zone = (x, color) => {
    const rg = g.createRadialGradient(x, world.h / 2, 20, x, world.h / 2, 260);
    rg.addColorStop(0, color);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, world.w, world.h);
  };
  zone(60, 'rgba(60,140,255,0.20)');
  zone(world.w - 60, 'rgba(255,70,95,0.20)');

  // centre emblem
  g.save();
  g.translate(world.w / 2, world.h / 2);
  g.strokeStyle = 'rgba(150,200,255,0.10)';
  g.lineWidth = 3;
  g.beginPath(); g.arc(0, 0, 150, 0, 6.2832); g.stroke();
  g.beginPath(); g.arc(0, 0, 108, 0, 6.2832); g.stroke();
  g.strokeStyle = 'rgba(150,200,255,0.16)';
  for (let i = 0; i < 4; i++) {
    g.rotate(Math.PI / 2);
    g.beginPath(); g.moveTo(0, -108); g.lineTo(0, -150); g.stroke();
  }
  g.restore();

  // walls: shadow, side faces, top face, highlight
  for (const w of walls) {
    const d = 9;
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(w.x + d, w.y + d, w.w, w.h);
    g.fillStyle = '#0e151d';
    g.fillRect(w.x, w.y + w.h - d, w.w, d);
    g.fillRect(w.x + w.w - d, w.y, d, w.h);
    const top = g.createLinearGradient(w.x, w.y, w.x, w.y + w.h);
    top.addColorStop(0, '#5a708c');
    top.addColorStop(0.45, '#3b4f68');
    top.addColorStop(1, '#243346');
    g.fillStyle = top;
    g.fillRect(w.x, w.y, w.w - d, w.h - d);
    g.fillStyle = 'rgba(180,225,255,0.35)';
    g.fillRect(w.x, w.y, w.w - d, 2);
    g.fillStyle = 'rgba(120,200,255,0.10)';
    g.fillRect(w.x, w.y, 2, w.h - d);
    g.strokeStyle = 'rgba(6,10,16,0.9)';
    g.lineWidth = 2;
    g.strokeRect(w.x + 1, w.y + 1, w.w - d - 2, w.h - d - 2);
  }

  // ambient light and vignette
  const amb = g.createRadialGradient(world.w / 2, world.h / 2, 80, world.w / 2, world.h / 2, world.w * 0.62);
  amb.addColorStop(0, 'rgba(120,180,255,0.07)');
  amb.addColorStop(1, 'rgba(0,0,0,0.55)');
  g.fillStyle = amb;
  g.fillRect(0, 0, world.w, world.h);

  bgCanvas = c;
  bgKey = world.w + 'x' + world.h + ':' + walls.length;
}

const walkState = new Map();
const hpState = new Map();
const firingUntil = new Map();

function spawnParticles(x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.2832;
    const v = (0.4 + Math.random()) * (speed || 220);
    particles.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, r: 1.6 + Math.random() * 2.2, c: color });
  }
}

function draw() {
  const ctx = cv.getContext('2d');
  const dpr = view.dpr;
  const s = Math.min(view.w / world.w, view.h / world.h);
  const ox = (view.w - world.w * s) / 2;
  const oy = (view.h - world.h * s) / 2;
  view.s = s; view.ox = ox; view.oy = oy;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#05080c';
  ctx.fillRect(0, 0, view.w, view.h);

  const key = world.w + 'x' + world.h + ':' + walls.length;
  if (!bgCanvas || key !== bgKey) { buildBackground(); bgKey = key; }

  let sx = 0, sy = 0;
  if (shake > 0.2) {
    sx = (Math.random() - 0.5) * shake * dpr;
    sy = (Math.random() - 0.5) * shake * dpr;
    shake *= 0.86;
  }
  ctx.setTransform(s, 0, 0, s, ox + sx, oy + sy);
  ctx.drawImage(bgCanvas, 0, 0);

  if (!state || !state.players) return;

  // bullets: glowing tracers
  const now = performance.now();
  for (const b of state.bullets || []) {
    if (b.o) firingUntil.set(b.o, now + 110);
    const dx = Math.cos(b.a), dy = Math.sin(b.a);
    const col = (b.team === 0) ? '120,180,255' : '255,130,150';
    const grad = ctx.createLinearGradient(b.x, b.y, b.x - dx * 34, b.y - dy * 34);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.4, 'rgba(' + col + ',0.85)');
    grad.addColorStop(1, 'rgba(' + col + ',0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - dx * 34, b.y - dy * 34);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.arc(b.x, b.y, 2.4, 0, 6.2832); ctx.fill();
  }

  // particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * 0.016; p.y += p.vy * 0.016;
    p.vx *= 0.94; p.vy *= 0.94;
    p.life -= 0.028;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.c;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * p.life, 0, 6.2832); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // players, back to front
  const list = state.players.filter((p) => p.alive).slice().sort((a, b) => a.y - b.y);
  for (const p of list) {
    const mine = p.id === myId;
    let x = p.x, y = p.y;
    if (mine && pred.active) { x = pred.x; y = pred.y; }

    // walk cycle from movement
    const w = walkState.get(p.id) || { x: p.x, y: p.y, phase: 0 };
    const moved = Math.hypot(p.x - w.x, p.y - w.y);
    w.phase += Math.min(0.5, moved * 0.06);
    w.x = p.x; w.y = p.y;
    walkState.set(p.id, w);

    // damage flash
    const prev = hpState.get(p.id);
    let flash = 0;
    if (prev !== undefined && p.hp < prev) flash = 0.85;
    hpState.set(p.id, p.hp);
    if (flash > 0) spawnParticles(x, y, '255,220,150', 8, 240);

    // team glow on the floor
    const glow = ctx.createRadialGradient(x, y + 6, 2, x, y + 6, PR + 22);
    glow.addColorStop(0, p.team === 0 ? 'rgba(74,155,255,0.20)' : 'rgba(255,95,116,0.20)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(x, y + 6, PR + 22, (PR + 22) * 0.6, 0, 0, 6.2832);
    ctx.fill();
    // thin team ring under the feet
    ctx.beginPath();
    ctx.ellipse(x, y + 6, PR + 6, (PR + 6) * 0.5, 0, 0, 6.2832);
    ctx.strokeStyle = (p.team === 0 ? 'rgba(120,190,255,0.45)' : 'rgba(255,140,160,0.45)');
    ctx.lineWidth = mine ? 3 : 2;
    if (mine) ctx.strokeStyle = (p.team === 0 ? 'rgba(160,215,255,0.85)' : 'rgba(255,180,195,0.85)');
    ctx.stroke();

    drawChar(ctx, p.look, x, y, PR, p.a, {
      team: p.team,
      walk: w.phase,
      firing: firingUntil.get(p.id) > now ? 1 : 0,
      flash: flash,
    });


    // name plate, flipped under the fighter when there is no room above
    // (a player pinned against the top wall must never have their name or bar
    // clipped by the edge of the screen)
    const flip = (y - PR - 44) < 4;
    const plateTop = flip ? (y + PR + 26) : (y - PR - 44);
    ctx.font = '800 13px -apple-system,Roboto,sans-serif';
    ctx.textAlign = 'center';
    const label = p.name;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(6,10,16,0.62)';
    roundRect(ctx, x - tw / 2 - 6, plateTop, tw + 12, 18, 6);
    ctx.fill();
    ctx.fillStyle = mine ? '#ffffff' : '#d6e6f5';
    ctx.fillText(label, x, plateTop + 14);

    // health bar
    const bw = 58, bh = 7;
    const bx = x - bw / 2, by = flip ? (plateTop + 22) : (y - PR - 22);
    ctx.fillStyle = 'rgba(4,8,12,0.75)';
    roundRect(ctx, bx - 1, by - 1, bw + 2, bh + 2, 4); ctx.fill();
    const hp = Math.max(0, Math.min(100, p.hp)) / 100;
    const hpCol = hp > 0.55 ? '#3ee08f' : (hp > 0.25 ? '#ffcc4d' : '#ff5f74');
    ctx.fillStyle = hpCol;
    roundRect(ctx, bx, by, bw * hp, bh, 3); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    roundRect(ctx, bx, by, bw * hp, 2, 1); ctx.fill();
  }
}

/* ============================== HUD ============================== */
function fmtTime(sec) {
  sec = Math.max(0, Math.ceil(sec));
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
}
let ctrlHintTimer = 0;
function showCtrlHint() {
  const el = $('ctrlHint');
  if (!el) return;
  el.textContent = t('controls');
  el.style.opacity = '1';
  clearTimeout(ctrlHintTimer);
  ctrlHintTimer = setTimeout(hideCtrlHint, 5200);
}
function hideCtrlHint() {
  const el = $('ctrlHint');
  if (el) el.style.opacity = '0';
  clearTimeout(ctrlHintTimer);
}
window.addEventListener('pointerdown', hideCtrlHint, { passive: true });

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
sendSize();
setInterval(sendSize, 4000);
requestAnimationFrame(frame);

// test hook (used by the automated play test)
window.__arena = {
  get state() { return state; },
  get myId() { return myId; },
  get isHost() { return isHost; },
  get connected() { return connected; },
  get input() { return input; },
  get walls() { return walls; },
  get world() { return world; },
  send: send,
  setInput: (o) => { Object.assign(input, o); },
  setKeys: (k, v) => { keys[k] = v; },
  aimAt: (wx, wy) => { const m = me(); if (m) input.aim = Math.atan2(wy - m.y, wx - m.x); }
};
})();
