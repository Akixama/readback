// What can be known before asking. Contract code cannot change once it is deployed, so popular contracts ship with Readback.
// The rest here is only a guess at which slots will be read, so they can be asked for in one trip. Values always come from the chain.
import { keccak_256 } from '@noble/hashes/sha3.js'; import { bytesToHex, hexToBytes } from '@ethereumjs/util';
const pad = (x) => BigInt(x).toString(16).padStart(64, '0'), slot = (key, base) => bytesToHex(keccak_256(hexToBytes('0x' + pad(key) + pad(base))));
export const balanceSlot = (owner, [b]) => slot(owner, b), allowanceSlot = (owner, spender, [, a]) => slot(spender, slot(owner, a));
export function guess(known, steps, sender) {
  const accounts = new Set(), slots = new Set(), text = steps.map((s) => s.to + s.data.slice(2)).join('').toLowerCase(), has = (a) => text.includes(a.slice(2)) || (a === known.wbnb && steps.some((s) => s.value > 0n));
  const add = (x) => { x.accounts.forEach((a) => accounts.add(a)); x.slots.forEach((s) => slots.add(s)); };
  for (const [a, x] of Object.entries(known.contracts)) if (has(a)) { accounts.add(a); add(x); }
  for (const p of known.pairs) if (p.tokens.every(has) && steps.some((s) => known.routers.includes(s.to))) add(p);
  for (const [a, where] of Object.entries(known.tokens)) { if (!has(a)) continue; slots.add(`${a}_${balanceSlot(sender, where)}`);
    for (const s of steps) { const spender = s.to !== a ? s.to : /^0x095ea7b3/i.test(s.data) && s.data.length >= 74 ? '0x' + s.data.slice(34, 74).toLowerCase() : null; if (spender) slots.add(`${a}_${allowanceSlot(sender, spender, where)}`); } }
  accounts.delete(sender); return { accounts: [...accounts], slots: [...slots] };
}
