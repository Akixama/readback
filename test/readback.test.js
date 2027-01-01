import { lines } from '../src/words.js';
import test from 'node:test'; import assert from 'node:assert/strict';
import { readback, InputError } from '../src/readback.js'; import { chainNode, ServerError } from '../src/node.js'; import { createMemory } from '../src/engine.js';
const ME = '0x' + '11'.repeat(20), FRIEND = '0x' + '22'.repeat(20), TOKEN = '0x' + 'aa'.repeat(20), w = (x) => x.replace('0x', '').padStart(64, '0');
const hex = (n) => n.toString(16).padStart(2, '0');
// A tiny assembler, so each contract below does exactly one thing.
const SSTORE = '55', SLOAD = '54', RET = '60005260206000f3', TRANSFER = 'ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', APPROVAL = '8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925';
function contract(cases) { // [selector, body] ...
  const head = '60003560e01c'; let table = '', body = '', at = head.length / 2 + cases.length * 11 + 2;
  for (const [sel, code] of cases) { table += `8063${sel}1461${(at + body.length / 2).toString(16).padStart(4, '0')}57`; body += '5b' + code; }
  return '0x' + head + table + '0000' + body;
}
const read = (slot) => `60${hex(slot)}${SLOAD}${RET}`, constant = (n) => `60${hex(n)}${RET}`;
const base = [['70a08231', read(1)], ['dd62ed3e', read(2)], ['313ce567', constant(0)]];
function fake(codes, slots = {}) {
  const sent = [];
  const f = async (_u, init) => { const calls = JSON.parse(init.body); sent.push(...calls); return new Response(JSON.stringify(calls.map(({ id, method, params: [a, b] }) => ({ id, result:
    method === 'eth_getBlockByNumber' ? { number: '0x64', timestamp: '0x6a000000', gasLimit: '0x5f5e100', miner: FRIEND }
    : method === 'eth_getBalance' ? '0x0' : method === 'eth_getCode' ? codes[a] || '0x' : slots[a + '_' + Number(b)] || '0x' + '0'.repeat(64) })).reverse())); };
  return { sent, node: chainNode('https://server.test', f) };
}
const have500 = { [TOKEN + '_1']: '0x' + w('0x1f4') };
const take100 = '60646001540360015500'; // slot1 -= 100, no event at all
test('plain BNB payment', async () => { const { node } = fake({}); const r = await readback({ from: ME, to: FRIEND, value: '5' }, { node }); assert.equal(r.ok, true); assert.equal(r.bnb, -5n); assert.equal(r.changes.length, 0); });
test('a token that takes funds without saying so is caught', async () => {
  const { node } = fake({ [TOKEN]: contract([['a9059cbb', take100], ...base]) }, have500);
  const r = await readback({ from: ME, to: TOKEN, data: '0xa9059cbb' }, { node }); assert.equal(r.logs.length, 0); assert.equal(r.changes[0].amount, -100n); });
test('a faked "you received tokens" event is not believed', async () => {
  const lie = `606460005233` + `6000` + `7f${TRANSFER}` + `60206000a300`;
  const { node } = fake({ [TOKEN]: contract([['a9059cbb', lie], ...base]) }, have500);
  const r = await readback({ from: ME, to: TOKEN, data: '0xa9059cbb' }, { node }); assert.equal(r.logs.length, 1); assert.deepEqual(r.changes, []); });
test('an unlimited approval is reported with its spender', async () => {
  const approve = `7f${'ff'.repeat(32)}6002557f${'ff'.repeat(32)}60005273${FRIEND.slice(2)}337f${APPROVAL}60206000a300`;
  const { node } = fake({ [TOKEN]: contract([['095ea7b3', approve], ...base]) }, have500);
  const [a] = (await readback({ from: ME, to: TOKEN, data: '0x095ea7b3' }, { node })).approvals; assert.equal(a.spender, FRIEND); assert.equal(a.unlimited, true); });
test('a failing call says so and changes nothing', async () => { const { node } = fake({ [TOKEN]: '0x60006000fd' }); const r = await readback({ from: ME, to: TOKEN, data: '0x12345678', value: 3n }, { node }); assert.equal(r.ok, false); assert.equal(r.bnb, 0n); });
test('the server never gets the call, or the sender by name', async () => {
  const { node, sent } = fake({ [TOKEN]: contract([['a9059cbb', take100], ...base]) }, have500); const data = '0xa9059cbb' + w(FRIEND) + w('0xdeadbeef');
  await readback({ from: ME, to: TOKEN, data, value: 0 }, { node }); const all = JSON.stringify(sent);
  assert.deepEqual([...new Set(sent.map((c) => c.method))].sort(), ['eth_getBalance', 'eth_getBlockByNumber', 'eth_getCode', 'eth_getStorageAt']);
  for (const secret of [ME.slice(2), 'a9059cbb', 'deadbeef']) assert.ok(!all.includes(secret), secret); });
test('no fallback when the private route fails', async () => { let direct = 0; const real = globalThis.fetch; globalThis.fetch = async () => { direct++; throw Error('direct'); };
  try { await assert.rejects(readback({ from: ME, to: FRIEND }, { node: chainNode('https://server.test', async () => { throw Error('tunnel down'); }) }), /tunnel down/); assert.equal(direct, 0); } finally { globalThis.fetch = real; } assert.throws(() => chainNode('https://server.test')); });
test('checks sharing one memory do not mix up answers', async () => { const { node } = fake({ [TOKEN]: contract([['a9059cbb', take100], ...base]) }, have500); const memory = createMemory();
  const rs = await Promise.all(Array.from({ length: 6 }, () => readback({ from: ME, to: TOKEN, data: '0xa9059cbb' }, { node, memory }))); for (const r of rs) assert.equal(r.changes[0].amount, -100n); });
test('missing answers are an error, not a guess', async () => { const node = chainNode('https://server.test', async () => new Response('[]')); await assert.rejects(readback({ from: ME, to: FRIEND }, { node }), ServerError); });
test('bad input is refused', async () => { for (const tx of [{ from: 'x', to: FRIEND }, { from: ME }, { from: ME, to: FRIEND, data: '0x1' }, { from: ME, to: FRIEND, value: '-1' }]) await assert.rejects(readback(tx, {}), InputError); });

const bundle = (...calls) => ({ from: ME, calls: calls.map(([to, data = '0x', value = '0']) => ({ to, data, value })) });
test('a bundle adds up every step', async () => { const { node } = fake({ [TOKEN]: contract([['a9059cbb', take100], ...base]) }, have500); const r = await readback(bundle([TOKEN, '0xa9059cbb'], [FRIEND, '0x', '5'], [TOKEN, '0xa9059cbb']), { node }); assert.equal(r.changes[0].amount, -200n); assert.equal(r.bnb, -5n); });
test('a later failure does not hide what came first', async () => { const BAD = '0x' + 'bb'.repeat(20), { node } = fake({ [TOKEN]: contract([['a9059cbb', take100], ...base]), [BAD]: '0x60006000fd' }, have500); const r = await readback(bundle([TOKEN, '0xa9059cbb'], [BAD, '0x01'], [FRIEND, '0x', '5']), { node }); const l = lines(r); assert.match(l[0].verb, /Step 2 of 3 would fail/); assert.match(l[1].verb, /You pay/); assert.equal(l.length, 2); });
test('empty and mixed-network bundles are refused', async () => { const { node } = fake({}); await assert.rejects(readback(bundle(), { node }), InputError); await assert.rejects(readback({ from: ME, calls: [{ to: FRIEND, chainId: '0x1' }] }, { node }), InputError); });
test('warnings come first', () => { const l = lines({ ok: true, bnb: -1n, changes: [], nfts: [], approvals: [{ token: TOKEN, spender: FRIEND, amount: 1n, decimals: 0 }] }); assert.deepEqual(l.map((x) => x.tone), ['bad', 'out']); });
test('a hidden call to an uncovered BNB Chain built-in is unknown', async () => { const { node } = fake({ [TOKEN]: '0x6000600060006000600060645af100' }); await assert.rejects(readback({ from: ME, to: TOKEN, data: '0x01' }, { node }), /cannot run yet/); });

test('likely questions go out in one trip, and a wrong guess changes nothing', async () => { const codes = { [TOKEN]: contract([['a9059cbb', take100], ...base]) }, tx = { from: ME, to: TOKEN, data: '0xa9059cbb' };
  const go = async (known) => { const f = fake(codes, have500); let trips = 0; const r = await readback(tx, { known, node: { batch: (c) => { trips++; return f.node.batch(c); } } }); return { trips, got: String(r.changes[0].amount) }; };
  const empty = { wbnb: FRIEND, routers: [], code: {}, contracts: {}, tokens: {}, pairs: [] }, slot = (n) => `${TOKEN}_0x${w(n)}`, plain = await go(empty);
  const wrong = await go({ ...empty, contracts: { [TOKEN]: { accounts: [FRIEND], slots: [slot('0x9')] } } }), right = await go({ ...empty, code: codes, contracts: { [TOKEN]: { accounts: [], slots: [slot('0x1')] } } });
  assert.deepEqual([plain.got, wrong.got, right.got], ['-100', '-100', '-100']); assert.ok(right.trips < plain.trips); });
