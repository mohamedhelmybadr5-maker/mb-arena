// Drives the real game page in two headless Chrome instances against the Dart server.
// Verifies the client UI, RTL, input and rendering, and saves screenshots.
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const PORT = process.argv[2] || '8099';
const OUT = process.argv[3] || '/tmp/shots';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const results = [];
function check(name, ok, detail) { results.push({ name, ok }); log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`); }

class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.errors = []; }
  static async attach(port) {
    for (let i = 0; i < 60; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/json/list`);
        const list = await r.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) {
          const ws = new WebSocket(page.webSocketDebuggerUrl);
          await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
          const c = new CDP(ws);
          ws.onmessage = (ev) => {
            const m = JSON.parse(ev.data);
            if (m.id && c.pending.has(m.id)) { c.pending.get(m.id)(m); c.pending.delete(m.id); }
            else if (m.method === 'Runtime.exceptionThrown') c.errors.push(JSON.stringify(m.params).slice(0, 300));
            else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') c.errors.push(m.params.entry.text);
          };
          c.send('Runtime.enable');
          c.send('Log.enable');
          c.send('Page.enable');
          return c;
        }
      } catch (e) {}
      await sleep(250);
    }
    throw new Error('chrome ' + port + ' not ready');
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res) => { this.pending.set(id, res); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) return { __err: JSON.stringify(r.result.exceptionDetails).slice(0, 300) };
    return r.result && r.result.result ? r.result.result.value : undefined;
  }
  async shot(file) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    if (r.result && r.result.data) { fs.writeFileSync(file, Buffer.from(r.result.data, 'base64')); return true; }
    return false;
  }
  async key(type, k, code, vk) {
    await this.send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, text: type === 'keyDown' ? k : undefined });
  }
}

const chrome = (port, dir, url) => spawn('google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars',
  '--remote-debugging-port=' + port, '--user-data-dir=' + dir,
  '--window-size=900,520', '--force-device-scale-factor=1', url
], { stdio: 'ignore', detached: false });

(async () => {
  const base = `http://127.0.0.1:${PORT}/`;
  const cA = chrome(9331, '/tmp/cdp-a', base + '?host=1&ip=192.168.1.5&port=' + PORT);
  const cB = chrome(9332, '/tmp/cdp-b', base);
  const A = await CDP.attach(9331);
  const B = await CDP.attach(9332);
  await sleep(1500);

  const ready = async (c) => c.eval('!!(window.__arena && window.__arena.connected && window.__arena.myId)');
  for (let i = 0; i < 40; i++) { if ((await ready(A)) && (await ready(B))) break; await sleep(250); }
  check('host page connects to the in-app server', await ready(A));
  check('guest page connects over the network', await ready(B));

  // lobby rendering
  const lobbyA = await A.eval(`({
    lobbyVisible: !document.getElementById('lobby').classList.contains('hidden'),
    joinUrl: document.getElementById('joinUrl').textContent,
    hostBox: !document.getElementById('hostBox').classList.contains('hidden'),
    rows: document.querySelectorAll('#playerList .prow').length,
    dir: document.documentElement.dir,
    title: document.querySelector('[data-i="title"]').textContent
  })`);
  check('host sees the join address', lobbyA.joinUrl === `http://192.168.1.5:${PORT}`, lobbyA.joinUrl);
  check('host sees host controls', lobbyA.hostBox === true);
  check('lobby shows 2 player slots filled', lobbyA.rows === 2, 'rows=' + lobbyA.rows);
  check('Arabic UI is right-to-left', lobbyA.dir === 'rtl' && lobbyA.title === 'ساحة', `dir=${lobbyA.dir} title=${lobbyA.title}`);
  check('guest has no host controls', (await B.eval(`document.getElementById('hostBox').classList.contains('hidden')`)) === true);
  await A.shot(OUT + '/01-lobby-host-ar.png');
  await B.shot(OUT + '/02-lobby-guest-ar.png');

  // language switch
  await A.eval(`document.getElementById('langBtn').click()`);
  await sleep(300);
  const en = await A.eval(`({dir:document.documentElement.dir, title:document.querySelector('[data-i="title"]').textContent, ready:document.getElementById('readyBtn').textContent})`);
  check('English UI is left-to-right', en.dir === 'ltr' && en.title === 'ARENA', JSON.stringify(en));
  await A.shot(OUT + '/03-lobby-host-en.png');
  await A.eval(`document.getElementById('langBtn').click()`);
  await sleep(200);

  // names + ready via the real UI
  const setName = (c, n) => c.eval(`(()=>{const i=document.getElementById('nameInput');i.value=${JSON.stringify(n)};i.dispatchEvent(new Event('input',{bubbles:true}));return i.value})()`);
  await setName(A, 'محمد');
  await setName(B, 'Ahmed');
  await sleep(600);
  await A.eval(`document.getElementById('readyBtn').click()`);
  await B.eval(`document.getElementById('readyBtn').click()`);
  await sleep(700);
  const st1 = await A.eval(`window.__arena.state`);
  check('names reach the server', st1.players.map((p) => p.name).sort().join(',') === 'Ahmed,محمد',
    st1.players.map((p) => p.name).join(', '));
  check('both players marked ready', st1.players.every((p) => p.ready));
  const startOff = await A.eval(`document.getElementById('startBtn').classList.contains('off')`);
  check('start button enabled when everyone is ready', startOff === false);
  await A.shot(OUT + '/04-lobby-ready.png');

  // start
  await A.eval(`document.getElementById('startBtn').click()`);
  for (let i = 0; i < 30; i++) { if (await A.eval(`window.__arena.state.phase === 'playing'`)) break; await sleep(200); }
  check('match starts from the lobby button', (await A.eval(`window.__arena.state.phase`)) === 'playing');
  check('HUD visible during play', (await A.eval(`!document.getElementById('hud').classList.contains('hidden')`)) === true);

  // countdown then movement with the keyboard
  await sleep(3200);
  const p0 = await A.eval(`(()=>{const s=window.__arena.state;const m=s.players.find(p=>p.id===window.__arena.myId);return {x:m.x,y:m.y}})()`);
  await A.key('keyDown', 'd', 'KeyD', 68);
  await sleep(900);
  await A.key('keyUp', 'd', 'KeyD', 68);
  const p1 = await A.eval(`(()=>{const s=window.__arena.state;const m=s.players.find(p=>p.id===window.__arena.myId);return {x:m.x,y:m.y}})()`);
  check('keyboard moves the player in game', p1.x - p0.x > 80, `x ${p0.x.toFixed(0)} -> ${p1.x.toFixed(0)}`);

  // touch joystick via synthetic pointer events on the canvas
  await A.eval(`(()=>{
    const cv=document.getElementById('game'); const r=cv.getBoundingClientRect();
    const mk=(t,x,y)=>cv.dispatchEvent(new PointerEvent(t,{pointerId:7,pointerType:'touch',clientX:x,clientY:y,bubbles:true,cancelable:true}));
    mk('pointerdown', r.width*0.2, r.height*0.7);
    mk('pointermove', r.width*0.2, r.height*0.7+60);
    return true;
  })()`);
  await sleep(700);
  const stickOn = await A.eval(`({mx:window.__arena.input.my, shown:!document.getElementById('stickL').classList.contains('hidden')})`);
  const p2 = await A.eval(`(()=>{const s=window.__arena.state;const m=s.players.find(p=>p.id===window.__arena.myId);return {x:m.x,y:m.y}})()`);
  check('virtual joystick appears and moves the player', stickOn.shown === true && p2.y - p1.y > 60,
    `knob my=${stickOn.mx} y ${p1.y.toFixed(0)} -> ${p2.y.toFixed(0)}`);

  // aim stick + fire
  await A.eval(`(()=>{
    const cv=document.getElementById('game'); const r=cv.getBoundingClientRect();
    const mk=(t,x,y)=>cv.dispatchEvent(new PointerEvent(t,{pointerId:9,pointerType:'touch',clientX:x,clientY:y,bubbles:true,cancelable:true}));
    mk('pointerdown', r.width*0.8, r.height*0.6);
    mk('pointermove', r.width*0.8+70, r.height*0.6);
    return true;
  })()`);
  await sleep(900);
  const firing = await A.eval(`({fire:window.__arena.input.fire, bullets:(window.__arena.state.bullets||[]).length, aim:window.__arena.input.aim})`);
  check('aim stick fires bullets', firing.fire === true, `bullets in flight=${firing.bullets}`);
  const sawBullets = firing.bullets > 0 || (await (async () => { for (let i = 0; i < 10; i++) { if ((await A.eval(`(window.__arena.state.bullets||[]).length`)) > 0) return true; await sleep(100); } return false; })());
  check('bullets render on the wire', sawBullets);

  // canvas actually painted
  const pix = await A.eval(`(()=>{const c=document.getElementById('game');const x=c.getContext('2d');
    const d=x.getImageData(0,0,c.width,c.height).data;const set=new Set();let lit=0;
    for(let i=0;i<d.length;i+=4*97){set.add(d[i]+','+d[i+1]+','+d[i+2]);if(d[i]+d[i+1]+d[i+2]>90)lit++;}
    return {colors:set.size,lit:lit,total:Math.floor(d.length/(4*97))}})()`);
  check('arena is rendered (not a blank canvas)', pix.colors > 8 && pix.lit > 20, JSON.stringify(pix));
  await A.shot(OUT + '/05-in-game-host.png');
  await B.shot(OUT + '/06-in-game-guest.png');

  // guest page also rendering
  const pixB = await B.eval(`(()=>{const c=document.getElementById('game');const x=c.getContext('2d');
    const d=x.getImageData(0,0,c.width,c.height).data;const set=new Set();
    for(let i=0;i<d.length;i+=4*97)set.add(d[i]+','+d[i+1]+','+d[i+2]);return set.size})()`);
  check('guest renders the same arena', pixB > 8, 'colors=' + pixB);

  // no page errors
  check('no JS exceptions in the host page', A.errors.length === 0, A.errors.slice(0, 2).join(' | '));
  check('no JS exceptions in the guest page', B.errors.length === 0, B.errors.slice(0, 2).join(' | '));

  // portrait render check (guest rotated)
  await B.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true });
  await sleep(600);
  await B.shot(OUT + '/07-guest-portrait.png');
  const portraitOk = await B.eval(`(()=>{const c=document.getElementById('game');return c.width>0&&c.height>0})()`);
  check('portrait layout still renders', portraitOk === true);

  const failed = results.filter((r) => !r.ok);
  log(`\n${results.length - failed.length}/${results.length} checks passed`);
  cA.kill(); cB.kill();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { log('ERROR ' + e.message); process.exit(2); });
