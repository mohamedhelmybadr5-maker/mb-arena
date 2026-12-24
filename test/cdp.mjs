// Minimal Chrome DevTools Protocol driver (shared by the browser tests).
import { spawn } from 'node:child_process';
import fs from 'node:fs';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class CDP {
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
          c.send('Runtime.enable'); c.send('Log.enable'); c.send('Page.enable');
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

export function launchChrome(port, dir, url) {
  return spawn('google-chrome', [
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars',
    '--remote-debugging-port=' + port, '--user-data-dir=' + dir,
    '--window-size=900,520', '--force-device-scale-factor=1', url
  ], { stdio: 'ignore' });
}

export function reporter() {
  const results = [];
  const log = (...a) => console.log(...a);
  const check = (name, ok, detail) => { results.push({ name, ok }); log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`); };
  return { results, check, log, failed: () => results.filter((r) => !r.ok) };
}
