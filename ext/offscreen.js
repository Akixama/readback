import { chainNode, ServerError } from '../src/node.js'; import { InputError, readback } from '../src/readback.js'; import { explainSignature, readSignature } from '../src/signature.js'; import { createMemory } from '../src/engine.js'; import { dropRoute, privateFetch } from '../src/private.js';
const SERVER = 'https://bsc-rpc.publicnode.com', memory = createMemory(); const flat = (x) => JSON.parse(JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
chrome.runtime.onMessage.addListener((m) => { if (m.to === 'off' && m.type === 'warm') privateFetch(SERVER).catch(() => {}); });
chrome.runtime.onConnect.addListener((port) => { if (port.name !== 'check') return; let live = true; port.onDisconnect.addListener(() => { live = false; }); const say = (m) => live && port.postMessage(m);
  port.onMessage.addListener(async ({ tx, sign }) => {
    for (let turn = 1; ; turn++) { let trips = [];
      try { say({ stage: 'tunnel' }); const go = await privateFetch(SERVER, (s) => s === 'again' && say({ stage: s })); say({ stage: 'run' });
        const node = chainNode(SERVER, go, { tries: 2, timeout: 25_000, onRequest: ({ calls, ms }) => { trips = [...trips, { ms, reads: calls.map(([k, p]) => [k.replace('eth_', ''), p[0], p[1]]) }]; say({ trips }); } });
        return say({ result: flat(sign ? await explainSignature(readSignature(sign), { node, memory }) : await readback(tx, { node, memory })), trips });
      } catch (e) { const ours = e instanceof InputError || e instanceof ServerError; if (!ours) await dropRoute(); if (ours || turn === 2) return say({ error: e instanceof InputError ? e.message : e instanceof ServerError ? `The BNB Chain server refused: ${e.message}` : 'No private route worked, so nothing was sent' }); say({ stage: 'again' }); } } }); });
