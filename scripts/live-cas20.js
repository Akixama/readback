// Compares our CAS20 rules with a real node: answers, refusals and events, for direct calls and for recent real transactions.
import { chainNode } from '../src/node.js'; import { runLocally } from '../src/engine.js'; import { isCas20 } from '../src/cas20.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
const url = process.argv[2] || 'https://bsc-rpc.publicnode.com', end = Date.now() + 75_000, node = chainNode(url, fetch);
const rpc = async (method, params) => (await (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json());
const sel = (s) => '0x' + Buffer.from(keccak_256(new TextEncoder().encode(s))).toString('hex').slice(0, 8), w = (n) => BigInt(n).toString(16).padStart(64, '0');
const TRANSFER = '0x' + Buffer.from(keccak_256(new TextEncoder().encode('Transfer(address,address,uint256)'))).toString('hex');
const head = Number((await rpc('eth_blockNumber', [])).result) - 2, tag = '0x' + head.toString(16);
const blocks = await node.batch(Array.from({ length: 12 }, (_, i) => ['eth_getBlockByNumber', ['0x' + (head - i).toString(16), true]]));
const txs = blocks.flatMap((b) => b.transactions).filter((t) => t.to && /ca520{16}0[01][0-9a-f]{18}/.test(t.to + t.input));
const logs = []; for (let i = 0; i < 40 && new Set(logs.map((l) => l.address).filter(isCas20)).size < 4; i++) { const r = await rpc('eth_getLogs', [{ fromBlock: '0x' + (head - i).toString(16), toBlock: '0x' + (head - i).toString(16), topics: [TRANSFER] }]); if (r.error) console.log('getLogs', r.error.message); logs.push(...(r.result || [])); }
const holders = new Map(); for (const l of logs) if (isCas20(l.address)) holders.set(l.address, '0x' + l.topics[2].slice(26));
console.log({ block: head, txs: txs.length, tokens: holders.size });
const pinned = { batch: (c) => node.batch(c.map(([m, p]) => [m, m === 'eth_getBlockByNumber' ? [tag, false] : m === 'eth_getStorageAt' ? [p[0], p[1], tag] : [p[0], tag]])) };
const tally = { same: 0, diff: 0, unknown: 0, skipped: 0, events: 0 };
async function compare(name, call) {
  if (Date.now() > end) { tally.skipped++; return; }
  const real = await rpc('eth_call', [call, tag]); if (real.error && !/revert|gas|funds|opcode/i.test(real.error.message)) { tally.skipped++; console.log('node', name, real.error.message); return; }
  let c; try { c = (await runLocally({ node: pinned, ahead: 0, sender: call.from, target: call.to, program: async (fork) => (await fork()).call({ to: call.to, data: call.data, value: BigInt(call.value || 0) }) })).result; }
  catch (e) { /cannot run yet/.test(e.message) ? tally.unknown++ : (tally.skipped++, console.log('ERR', name, String(e.message).slice(0, 120))); return; }
  const theirs = real.error ? real.error.data || '0x' : real.result, ok = c.ok === !real.error && c.output === theirs; ok ? tally.same++ : tally.diff++;
  if (!ok) console.log('DIFF', name, '\n  here', c.ok, c.output.slice(0, 300), '\n  node', !real.error, theirs.slice(0, 300), real.error?.message || '');
  const sim = await rpc('eth_simulateV1', [{ blockStateCalls: [{ calls: [call] }], validation: false }, tag]), got = sim.result?.[0]?.calls?.[0];
  if (got && got.status === '0x1' && c.ok) { // The node simulates events in the next block, so its clock word is swapped for ours and nothing else.
    const flat = (l) => JSON.stringify(l.map((x) => [x.address, x.topics, x.data.replaceAll(w(sim.result[0].timestamp), w(blocks[0].timestamp))])); if (flat(got.logs) === flat(c.logs)) tally.events++; else { tally.diff++; console.log('EVENTS DIFF', name, '\n  here', flat(c.logs).slice(0, 500), '\n  node', flat(got.logs).slice(0, 500)); } } else if (!compare.said && sim.error) { compare.said = 1; console.log('simulate:', sim.error.message); }
}
const friend = '0x00000000000000000000000000000000000f00d5', jobs = [];
for (const [token, who] of [...holders].slice(0, 5)) {
  const q = (name, sig, ...a) => jobs.push([`${token.slice(-6)} ${name}`, { from: who, to: token, data: sel(sig) + a.map(w).join('') }]);
  for (const s of ['name()', 'symbol()', 'decimals()', 'totalSupply()', 'DOMAIN_SEPARATOR()', 'uiMultiplier()', 'multiplier()', 'currency()', 'nothing()']) q(s, s);
  for (const s of ['balanceOf(address)', 'nonces(address)', 'balanceOfUI(address)']) q(s, s, who); q('toUIAmount', 'toUIAmount(uint256)', 12345n); q('toUIAmount overflow', 'toUIAmount(uint256)', 2n ** 255n); q('fromUIAmount', 'fromUIAmount(uint256)', 12345n);
  q('transfer 1', 'transfer(address,uint256)', friend, 1n); q('transfer 0', 'transfer(address,uint256)', friend, 0n); q('transfer self', 'transfer(address,uint256)', who, 1n); q('transfer too much', 'transfer(address,uint256)', friend, 2n ** 200n); q('transfer to zero', 'transfer(address,uint256)', 0n, 1n); q('transfer dirty address', 'transfer(address,uint256)', 2n ** 200n, 1n); q('transfer short', 'transfer(address,uint256)', friend);
  q('approve', 'approve(address,uint256)', friend, 7n); q('approve zero', 'approve(address,uint256)', 0n, 7n); q('allowance', 'allowance(address,address)', who, friend); q('transferFrom no allowance', 'transferFrom(address,address,uint256)', who, friend, 1n); q('transferFrom 0', 'transferFrom(address,address,uint256)', friend, who, 0n);
  q('memo', 'transferWithMemo(address,uint256,bytes32)', friend, 1n, 9n); q('memo format', 'transferWithMemoFormat(address,uint256,bytes32,bytes32)', friend, 1n, 9n, 8n); q('memo no format', 'transferWithMemoFormat(address,uint256,bytes32,bytes32)', friend, 1n, 9n, 0n);
  q('permit late', 'permit(address,address,uint256,uint256,uint8,bytes32,bytes32)', who, friend, 1n, 1n, 27n, 1n, 1n); q('permit wrong signer', 'permit(address,address,uint256,uint256,uint8,bytes32,bytes32)', who, friend, 1n, 2n ** 60n, 27n, 5n, 6n); q('permit bad v', 'permit(address,address,uint256,uint256,uint8,bytes32,bytes32)', who, friend, 1n, 2n ** 60n, 1n, 5n, 6n);
  jobs.push([`${token.slice(-6)} with BNB`, { from: who, to: token, data: sel('approve(address,uint256)') + w(friend) + w(1n), value: '0x1' }]);
}
const seen = new Map(), direct = jobs.length; for (const t of txs) { const n = seen.get(t.to) || 0; if (n < 4) { seen.set(t.to, n + 1); jobs.push([t.hash, { from: t.from, to: t.to, data: t.input, value: t.value }]); } }
const only = process.argv[3]; const list = only === 'direct' ? jobs.slice(0, direct) : only === 'real' ? jobs.slice(direct) : jobs;
await Promise.all([1, 2, 3, 4].map(async () => { while (list.length) await compare(...list.shift()); }));
console.log(tally);
