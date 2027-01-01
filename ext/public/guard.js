// Runs in the page, before the page's own code. Holds a transaction until the person has seen what it does.
(() => {
  const BSC = 56, DONE = new WeakSet(), waiting = new Map(); let port, n = 0, portReady; const gotPort = new Promise((r) => { portReady = r; });
  const { parse, stringify } = JSON, define = Object.defineProperty, apply = Reflect.apply;
  // The private line to the extension arrives once, before any page script can listen for it.
  const onPort = (e) => { if (e.source !== window || e.data !== 'readback:port' || !e.ports[0] || port) return; e.stopImmediatePropagation(); port = e.ports[0]; port.onmessage = ({ data }) => { waiting.get(data.id)?.(data.go); waiting.delete(data.id); }; window.removeEventListener('message', onPort, true); portReady(); };
  window.addEventListener('message', onPort, true);
  const refuse = (message, code = 4001) => Object.assign(new Error(message), { code });
  async function hold(kind, tx) {
    await Promise.race([gotPort, new Promise((_, no) => setTimeout(() => no(refuse('Readback is not running on this page. Reload the page and try again.')), 3000))]);
    const id = ++n; const go = await new Promise((ok) => { waiting.set(id, ok); port.postMessage({ id, kind, tx }); });
    if (go === 'gone') throw refuse('Readback was updated. Reload the page and try again.');
    if (!go) throw refuse('You stopped this request in Readback.');
  }
  // Opening a private route takes a while and uses data, so it starts on connecting, or on the first click when already connected.
  let connected, warmed = false; const warm = () => { warmed = true; gotPort.then(() => port.postMessage({ kind: 'warm' })); };
  window.addEventListener('pointerdown', async (e) => { if (!e.isTrusted || warmed || !connected) return; try { if (Number(await connected({ method: 'eth_chainId' })) === BSC && !warmed) warm(); } catch { /* the wallet did not say, so nothing starts early */ } }, true);
  const SIGNS = /^(personal_sign|eth_sign|eth_signTypedData(_v[134])?)$/, text = new TextDecoder('utf-8', { fatal: true });
  // Ordinary sign-in text goes straight through. Bytes that are not text could be a hidden approval.
  const readable = (m) => { if (typeof m !== 'string') return false; if (!/^0x([0-9a-f]{2})*$/i.test(m)) return true; try { return !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text.decode(Uint8Array.from(m.slice(2).match(/../g) || [], (x) => parseInt(x, 16)))); } catch { return false; } };
  async function sign(raw, req) {
    const copy = parse(stringify(req)), { method, params } = copy;
    if (method === 'personal_sign' && readable(params?.[0])) return raw(copy);
    let named; if (method.startsWith('eth_signTyped')) try { const d = params.find((p) => typeof p !== 'string' || p[0] === '{'); named = Number((typeof d === 'string' ? parse(d) : d).domain.chainId); } catch { /* unreadable: the wallet's network decides */ }
    if (named !== BSC && Number(await raw({ method: 'eth_chainId' })) !== BSC) return raw(copy);
    await hold('sign', { method, params }); return raw(copy);
  }
  async function guard(raw, req) {
    const method = req?.method;
    if (method === 'eth_requestAccounts') warm();
    if (method === 'eth_accounts') { const got = await raw(req); if (got?.length) connected = raw; return got; }
    if (SIGNS.test(method)) return sign(raw, req);
    if (method !== 'eth_sendTransaction' && method !== 'eth_signTransaction' && method !== 'wallet_sendCalls') return raw(req);
    const copy = parse(stringify(req)); // checked and forwarded: the page cannot change it in between
    let tx = copy.params?.[0] || {}; const chain = async () => Number(tx.chainId ?? await raw({ method: 'eth_chainId' }));
    if (await chain() !== BSC) return raw(copy);
    if (method === 'wallet_sendCalls' && !tx.from) tx = { ...tx, from: (await raw({ method: 'eth_accounts' }))?.[0] };
    await hold(method === 'wallet_sendCalls' ? 'batch' : 'tx', tx);
    if (await chain() !== BSC) throw refuse('The network changed during the check. Try again.');
    return raw(copy);
  }
  function wrap(p) {
    if (!p || typeof p !== 'object' || DONE.has(p) || typeof p.request !== 'function') return p;
    const request = p.request, send = p.send, sendAsync = p.sendAsync, raw = (r) => apply(request, p, [r]);
    const next = { request: (r) => guard(raw, r) };
    const old = (fn) => function (a, b) { // the two older ways sites talk to a wallet
      const req = typeof a === 'string' ? { method: a, params: Array.isArray(b) ? b : [] } : a;
      if (!/^(eth_sendTransaction|eth_signTransaction|wallet_sendCalls)$/.test(req?.method) && !SIGNS.test(req?.method)) return apply(fn, p, arguments);
      const run = guard(raw, req); if (typeof b !== 'function') return typeof a === 'string' ? run : run.then((result) => ({ id: a.id, jsonrpc: '2.0', result }));
      run.then((result) => b(null, { id: a.id, jsonrpc: '2.0', result }), (e) => b(e));
    };
    if (typeof send === 'function') next.send = old(send); if (typeof sendAsync === 'function') next.sendAsync = old(sendAsync);
    try { for (const k in next) define(p, k, { value: next[k], configurable: true, writable: true }); if (p.request !== next.request) throw 0; DONE.add(p); return p; } catch { /* locked object: hand the page a stand-in */ }
    const stand = new Proxy({}, { get: (_t, k) => { if (Object.hasOwn(next, k)) return next[k]; const v = p[k]; return typeof v === 'function' ? v.bind(p) : v; }, set: (_t, k, v) => { p[k] = v; return true; }, has: (_t, k) => k in p });
    DONE.add(stand); return stand;
  }
  // Wallets announce themselves by event (EIP-6963) or by setting window.ethereum.
  const again = new WeakSet();
  window.addEventListener('eip6963:announceProvider', (e) => { if (again.has(e) || !e.detail?.provider) return; const provider = wrap(e.detail.provider); if (provider === e.detail.provider) return; e.stopImmediatePropagation(); const fresh = new CustomEvent('eip6963:announceProvider', { detail: Object.freeze({ info: e.detail.info, provider }) }); again.add(fresh); window.dispatchEvent(fresh); }, true);
  let current = wrap(window.ethereum);
  const look = () => { const d = Object.getOwnPropertyDescriptor(window, 'ethereum'); if (d?.get === getter) return; const w = wrap(window.ethereum); if (w === window.ethereum) return; current = w; try { define(window, 'ethereum', { configurable: true, get: getter, set: setter }); } catch { /* locked: the event route above still applies */ } };
  function getter() { return current; } function setter(v) { current = wrap(v); }
  if (!current) try { define(window, 'ethereum', { configurable: true, get: getter, set: setter }); } catch { /* same */ } else look();
  window.addEventListener('ethereum#initialized', look, true); document.addEventListener('readystatechange', look, true);
  let left = 100; const t = setInterval(() => { look(); if (!--left) clearInterval(t); }, 50);
})();
