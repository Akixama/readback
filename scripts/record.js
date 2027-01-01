// Records real checks (inputs, every read, result) for the page to replay. Nothing here is made up.
import fs from 'node:fs'; import { chainNode } from '../src/node.js'; import { readback } from '../src/readback.js'; import { EXAMPLES } from '../src/examples.js';
const out = {}; const url = 'https://bsc-rpc.publicnode.com';
for (const ex of EXAMPLES) { const trips = []; const r = await readback(ex.tx, { node: chainNode(url, fetch, { onRequest: ({ calls, ms }) => trips.push({ ms, reads: calls.map(([m, p]) => [m.replace('eth_', ''), p[0], m === 'eth_getStorageAt' ? p[1] : undefined].filter(Boolean)) }) }) });
  out[ex.id] = { at: new Date().toISOString(), server: new URL(url).host, route: 'direct', trips, result: JSON.parse(JSON.stringify({ ...r, logs: r.logs.length }, (_, v) => typeof v === 'bigint' ? v.toString() : v)) };
  console.log(ex.id, r.ok, r.reason, 'bnb', Number(r.bnb) / 1e18, r.changes.map((c) => `${Number(c.amount) / 10 ** c.decimals} ${c.symbol}`), r.approvals.map((a) => `${a.symbol} -> ${a.spender} ${a.unlimited}`), JSON.stringify(r.stats)); }
fs.mkdirSync('src/data', { recursive: true }); fs.writeFileSync('src/data/recorded.json', JSON.stringify(out));
