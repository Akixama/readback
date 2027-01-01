// Compares our prediction with a real node's eth_call, and prints what each real transaction would do now.
import { chainNode } from '../src/node.js'; import { readback } from '../src/readback.js'; import { createMemory } from '../src/engine.js';
const url = process.argv[2] || 'https://bsc-rpc.publicnode.com', end = Date.now() + 70_000, memory = createMemory();
const node = chainNode(url, fetch); const [b] = await node.batch([['eth_getBlockByNumber', ['latest', true]]]);
const pick = new Map(); for (const t of b.transactions) if (t.to && t.input.length > 10 && (pick.get(t.to) || 0) < 2) { pick.set(t.to, (pick.get(t.to) || 0) + 1); }
const txs = b.transactions.filter((t) => { const n = pick.get(t.to); if (!n || t.input.length <= 10) return false; pick.set(t.to, n - 1); return true; });
let same = 0, diff = 0, failed = 0;
const queue = [...txs]; await Promise.all([1, 2, 3].map(async () => { while (queue.length && Date.now() < end) { const t = queue.shift();
  try { const r = await readback({ from: t.from, to: t.to, data: t.input, value: t.value }, { node, memory, ahead: 0 });
    let real = true, why = ''; try { await chainNode(url, fetch).batch([['eth_call', [{ from: t.from, to: t.to, data: t.input, value: t.value }, '0x' + r.stats.block.toString(16)]]]); } catch (e) { real = false; why = e.message; }
    real === r.ok ? same++ : diff++;
    if (real !== r.ok) console.log(t.hash,real === r.ok ? 'same' : 'DIFF', t.hash.slice(0, 12), t.to.slice(0, 10), r.ok ? 'ok' : r.reason || r.error, '| node:', real ? 'ok' : why.slice(0, 70), '| bnb', Number(r.bnb) / 1e18, r.changes.map((c) => `${Number(c.amount) / 10 ** c.decimals} ${c.symbol}`).join(', '), 'approvals', r.approvals.length, `req ${r.stats.requests}`);
  } catch (e) { failed++; console.log('ERR', t.hash.slice(0, 12), t.to.slice(0, 10), String(e.stack || e).slice(0, 220)); } } }));
console.log({ block: Number(b.number), same, diff, failed, left: queue.length });
