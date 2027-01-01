import { InputError, createMemory, runLocally } from './engine.js';
import { isCas20, REASONS } from './cas20.js'; import { guess } from './known.js';
export { InputError };

const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const APPROVAL = '0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925';
const APPROVAL_ALL = '0x17307eab39ab6107e8899845ad3d59bd9653f200f220920489ca2b5937696c31';
const word = (a) => a.replace(/^0x/, '').toLowerCase().padStart(64, '0');
const addr = (topic) => '0x' + topic.slice(-40);
const num = (hex) => (hex && hex !== '0x' ? BigInt(hex.slice(0, 66)) : 0n);
const UNLIMITED = 2n ** 128n;

export function checkInput(tx) {
  const isAddr = (x) => /^0x[0-9a-fA-F]{40}$/.test(x || '');
  if (!isAddr(tx.from)) throw new InputError('Your address should be 0x followed by 40 characters');
  if (!tx.to) throw new InputError('Creating a new contract is not supported yet');
  if (!isAddr(tx.to)) throw new InputError('The "to" address should be 0x followed by 40 characters');
  if (!/^0x([0-9a-fA-F]{2})*$/.test(tx.data || '0x')) throw new InputError('The data should be 0x followed by pairs of 0-9 and a-f');
  let value; try { value = BigInt(tx.value || 0); } catch { throw new InputError('The BNB amount is not a number'); }
  if (value < 0n) throw new InputError('The BNB amount cannot be negative');
  return { from: tx.from.toLowerCase(), to: tx.to.toLowerCase(), data: tx.data || '0x', value: tx.delegate ? 0n : value, delegate: tx.delegate === true };
}

function text(hex) { // string or bytes32
  try {
    const b = Uint8Array.from(hex.slice(2).match(/../g) || [], (x) => parseInt(x, 16));
    const raw = b.length >= 96 ? b.slice(64, 64 + Number(num('0x' + hex.slice(66, 130)))) : b.slice(0, 32);
    return new TextDecoder().decode(raw).replace(/[^\x20-\x7e]/g, '').trim().slice(0, 16) || null;
  } catch { return null; }
}

export const tokenInfo = async (fork, token) => ({
  symbol: text((await fork.call({ to: token, data: '0x95d89b41' })).output),
  decimals: Number(num((await fork.call({ to: token, data: '0x313ce567' })).output) % 256n),
  // An issuer can make one unit stand for more or less than one, for example after a share split.
  ...(isCas20(token) ? { cas20: true, scale: String(num((await fork.call({ to: token, data: '0xa60bf13d' })).output) || 10n ** 18n) } : {}),
});

// What changes for the sender. Balances are read before and after, on this device,
// because a scam token can put anything it likes in its event log.
export async function readback(tx, opts) {
  // `calls` is several transactions in one request. They run in order, each on what the last one left.
  if (tx.calls && !(Array.isArray(tx.calls) && tx.calls.length)) throw new InputError('This bundle has no transactions in it');
  if (tx.calls?.some((c) => c.chainId != null && Number(c.chainId) !== 56)) throw new InputError('This bundle is for more than one network');
  const steps = (tx.calls || [tx]).map((c) => checkInput({ ...c, from: tx.from })), t = steps[0];
  const known = opts.known === undefined ? (await import('./data/known.js')).default : opts.known, memory = opts.memory ?? createMemory();
  if (known) for (const [a, c] of Object.entries(known.code)) if (!memory.code.has(a)) memory.code.set(a, c);
  const run = await runLocally({ ...opts, memory, early: known && guess(known, steps, t.from), sender: t.from, target: steps.some((s) => s.delegate || s.to === t.from) ? t.from : t.to, program: async (fork) => {
    const after = await fork(), before = await fork();
    const bnb0 = await after.bnb(t.from);
    const logs = []; let call, step = 0;
    for (const s of steps) { step++; call = await after.call(s); if (!call.ok) break; logs.push(...call.logs); }
    const bnb = (await after.bnb(t.from)) - bnb0;
    const mine = '0x' + word(t.from);
    const tokens = new Set(), nfts = [], approvals = new Map();
    for (const l of logs) {
      const [sig, a, b, c] = l.topics;
      if (sig === TRANSFER && (a === mine || b === mine)) {
        if (l.topics.length === 4) nfts.push({ token: l.address, id: BigInt(c), out: a === mine });
        else if (l.topics.length === 3) tokens.add(l.address);
      } else if (sig === APPROVAL && a === mine && l.topics.length === 3) approvals.set(`${l.address}_${addr(b)}`, { token: l.address, spender: addr(b) });
      else if (sig === APPROVAL_ALL && a === mine) approvals.set(`${l.address}_${addr(b)}_all`, { token: l.address, spender: addr(b), all: true, on: num(l.data) === 1n });
    }
    for (const s of steps.slice(0, call.ok ? step : step - 1)) if (s.data !== '0x') tokens.add(s.to); // a token that moves funds without saying so
    const info = (token) => tokenInfo(before, token);
    const changes = [], permits = [];
    for (const token of tokens) {
      const ask = { to: token, data: '0x70a08231' + word(t.from) };
      const x = await before.call(ask), y = await after.call(ask);
      if (x.ok && y.ok && x.output.length >= 66 && num(y.output) !== num(x.output)) changes.push({ token, amount: num(y.output) - num(x.output), ...await info(token) });
    }
    for (const p of approvals.values()) {
      if (p.all) { if (p.on) permits.push({ ...p, ...await info(p.token) }); continue; }
      const ask = { to: p.token, data: '0xdd62ed3e' + word(t.from) + word(p.spender) };
      const x = num((await before.call(ask)).output), y = num((await after.call(ask)).output);
      if (y > x) permits.push({ ...p, amount: y, unlimited: y >= UNLIMITED, ...await info(p.token) });
    }
    return { ok: call.ok, error: call.error, reason: reason(call.output, call.ok), bnb, changes, nfts, approvals: permits, logs, own: await after.ownChanges(), step, of: steps.length };
  } });
  const { result, ...stats } = run;
  return { ...result, stats };
}
function reason(out, ok) {
  if (!ok && REASONS.has(out?.slice(0, 10))) return REASONS.get(out.slice(0, 10));
  if (ok || !out?.startsWith('0x08c379a0')) return null;
  try { const n = Number(BigInt('0x' + out.slice(74, 138))); return new TextDecoder().decode(Uint8Array.from(out.slice(138, 138 + n * 2).match(/../g), (x) => parseInt(x, 16))); } catch { return null; }
}
