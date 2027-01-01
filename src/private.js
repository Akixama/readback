import exits from './data/exits.js';
// The only way out: Nym's mixnet. If no private route works, the check fails. Nothing is sent directly.
const limit = (p, ms, what) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(what)), ms); })]).finally(() => clearTimeout(t)); };
export function workerRoute(worker) {
  let n = 0; const open = new Map();
  worker.onmessage = ({ data }) => { const w = open.get(data.id); open.delete(data.id); if (!w) return; data.error ? w.no(new Error(data.error)) : w.ok(data); };
  worker.onerror = (e) => { for (const w of open.values()) w.no(new Error(e.message || 'The Nym worker stopped')); open.clear(); };
  const ask = (m) => new Promise((ok, no) => { const id = ++n; open.set(id, { ok, no }); worker.postMessage({ id, ...m }); });
  return {
    start: (exit) => ask({ exit }),
    fetch: async (url, { method, headers, body, signal } = {}) => {
      const stop = signal && new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason), { once: true }));
      const sent = ask({ url, init: { method, headers, body } }); const r = await (stop ? Promise.race([sent, stop]) : sent); return new Response(r.body, { status: r.status });
    },
    close: () => { worker.terminate(); for (const w of open.values()) w.no(new Error('Route closed')); open.clear(); },
  };
}
// Some Nym exits accept a connection and then carry nothing, so each route is tried before it is trusted.
// The first try uses an exit known to have worked, picked at random. After that Nym chooses, so an old list costs one try.
// One at a time on purpose: each route sends about 125 KB a second, and two at once choked a 215 KB a second upload.
export async function openRoute(make, test, { tries = 4, setupMs = 60_000, onStage, exits = [] } = {}) {
  let last;
  for (let n = 1; n <= tries; n++) {
    onStage?.(n > 1 ? 'again' : 'tunnel'); const route = make();
    try { await limit(route.start(n === 1 ? exits[Math.floor(Math.random() * exits.length)] : undefined), setupMs, 'The route took too long to open'); await test(route.fetch); return route; } catch (e) { last = e; route.close(); }
  }
  throw last;
}
// Good routes have taken up to 27 seconds to answer first. On dead ones Nym itself gives up after about 24, so a longer wait here costs little.
export const answers = (url) => async (f) => {
  const r = await f(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '[{"jsonrpc":"2.0","id":0,"method":"eth_chainId","params":[]}]', signal: AbortSignal.timeout(35_000) });
  if ((await r.json())[0]?.result !== '0x38') throw new Error('That server is not BNB Chain');
};
// Nym hides people by sending a steady stream, used or not: about 215 KB a second. So a route nobody uses is closed.
export function keeper(open, idleMs = 180_000) {
  let ready, timer, tell;
  const drop = async () => { clearTimeout(timer); const old = ready; ready = undefined; try { (await old)?.close(); } catch { /* it never opened, so there is nothing to close */ } };
  const touch = () => { clearTimeout(timer); timer = setTimeout(drop, idleMs); };
  return {
    async get(onStage) {
      if (onStage) tell = onStage; // a route may already be opening when the check starts
      const mine = ready ??= open((s) => tell?.(s));
      try { const route = await mine; if (ready === mine) touch(); return (...a) => { if (ready === mine) touch(); return route.fetch(...a); }; } catch (e) { if (ready === mine) ready = undefined; throw e; }
    },
    drop,
  };
}
let server; const kept = keeper((onStage) => openRoute(() => workerRoute(new Worker(new URL('./nym.worker.js', import.meta.url), { type: 'module' })), answers(server), { onStage, exits }));
export const privateFetch = (url, onStage) => { server = url; return kept.get(onStage); };
export const dropRoute = () => kept.drop();
