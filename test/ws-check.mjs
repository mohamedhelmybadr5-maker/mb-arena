// Verifies the WebSocket relay running on the device: joins as a guest and
// waits for the lobby snapshot that includes it.
const PORT = process.argv[2] || '8080';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
let id = null, state = null, closed = false;
ws.onopen = () => ws.send(JSON.stringify({ t: 'join', name: 'ProbeGuest', look: 'ninja' }));
setTimeout(() => { try { ws.send(JSON.stringify({ t: 'ready', ready: true })); } catch (e) {} }, 1500);
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.t === 'welcome') id = m.id;
  if (m.t === 's') state = m;
};
ws.onclose = () => { closed = true; };
(async () => {
  for (let i = 0; i < 100; i++) {
    if (id && state && state.players.some((p) => p.id === id)) break;
    await sleep(150);
  }
  const meIn = state && state.players.find((p) => p.id === id);
  const others = state ? state.players.filter((p) => p.id !== id) : [];
  if (!id) { console.log('FAIL device WebSocket never sent welcome'); process.exit(1); }
  if (!meIn) { console.log('FAIL guest never appeared in the device lobby state'); process.exit(1); }
  console.log(`PASS device WebSocket welcome id=${id}`);
  console.log(`PASS guest is in the device lobby (${state.players.length} players: ${state.players.map((p) => p.name + '/' + (p.team === 0 ? 'blue' : 'red')).join(', ')})`);
  console.log(`PASS lobby state received over the device relay (phase=${state.phase}, mode=${state.mode})`);
  console.log(`INFO host page already connected: ${others.length > 0}`);
  // stay connected for a while so a screenshot taken now shows the guest in the lobby
  await sleep(12000);
  ws.close();
  process.exit(0);
})();
