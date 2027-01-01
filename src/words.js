// Names we vouch for. Any other token is shown with its address, because anyone can call a token "USDT".
export const KNOWN = {
  bnb: 'BNB', '0x10ed43c718714eb63d5aa57b78b54704e256024e': 'PancakeSwap router', '0x13f4ea83d0bd40e75c8222255bc855a974568dd4': 'PancakeSwap smart router',
  '0x55d398326f99059ff775485246999027b3197955': 'USDT', '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c': 'WBNB', '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d': 'USDC',
  '0x16b9a82891338f9ba80e2d6970fdda79d1eb0dae': 'USDT/WBNB pool', '0xca143ce32fe78f1f7019d7d551a6402fc5350c73': 'PancakeSwap factory', '0x5afe00000000000000000000000000000000c0de': 'You', '0x0000000000000000000000000000000000000000': 'Empty address',
};
export const TOKENS = new Set(['bnb', '0x55d398326f99059ff775485246999027b3197955', '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c', '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d']); // all three use 18 decimals
export const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const nameOf = (a) => KNOWN[a.toLowerCase()] || short(a);
export function amount(raw, decimals = 18) {
  let v = BigInt(raw); if (v < 0n) v = -v;
  const unit = 10n ** BigInt(decimals), whole = v / unit, frac = (v % unit).toString().padStart(decimals, '0');
  const keep = whole > 0n ? 2 : Math.min(decimals, Math.max(2, frac.search(/[1-9]/) + 3));
  return (whole.toLocaleString('en-US') + (decimals ? '.' + frac.slice(0, keep) : '')).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}
const token = (t) => KNOWN[t.token] ? { name: KNOWN[t.token] } : { name: t.symbol || 'unnamed token', note: `Unverified ${t.cas20 ? 'CAS20 ' : ''}token at ${short(t.token)}${t.scale && t.scale !== '1000000000000000000' ? `. Its issuer counts each one as ${amount(t.scale, 18)}` : ''}` };
const who = (a) => `${KNOWN[a] ? KNOWN[a] + ', ' : ''}${short(a)}`;
const day = (s) => (s > 4e9 ? 'with no real end date' : `until ${new Date(s * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`);
const join = (...x) => x.filter(Boolean).join('. ');
function offered(r) {
  const item = (t) => (t.nft ? { what: t.any ? 'Any NFT' : `NFT ${t.id.slice(0, 12)}`, note: `${t.any ? 'Any one you own in' : 'From'} collection ${short(t.token)}` } : { what: token(t).name, note: token(t).note });
  const wanted = (t) => (t.nft && t.any ? { what: 'An NFT', note: `From collection ${short(t.token)}. The seller picks which` } : item(t));
  const many = (t) => (t.nft ? (BigInt(t.amount) > 1n ? `${t.amount} of` : '') : amount(t.amount, t.decimals)), safe = r.known && r.gets.length;
  const out = r.offers.map((t) => ({ tone: safe ? 'out' : 'bad', verb: `You offer${t.nft ? '' : ' up to'}`, amount: many(t), ...item(t) }));
  for (const t of r.gets) out.push({ tone: r.known ? 'in' : 'out', verb: r.known ? 'You get at least' : 'It promises you', amount: many(t), ...wanted(t), ...(r.known ? {} : { note: join(`Readback cannot confirm that ${who(r.contract)} keeps this promise`, item(t).note) }) });
  if (!r.gets.length) out.push({ tone: 'bad', verb: 'You get', what: 'Nothing', note: 'No part of this order comes back to you' });
  out[0].note = join(out[0].note, r.until ? `Open ${day(r.until)}` : 'Open until you cancel');
  return out;
}
function signed(r) {
  const at = r.contract ? `It is for the contract ${who(r.contract)}` : '';
  if (r.why === 'raw') return [{ tone: 'bad', verb: 'This could be anything', what: 'A raw code', note: 'It can hide a payment or a permission, and no wallet can show you which' }];
  if (r.why === 'network') return [{ tone: 'bad', verb: 'This is for a different network', what: `Network ${r.network}`, note: join('You are on BNB Chain, so this was not checked', at) }];
  if (r.why) return [{ tone: 'bad', verb: 'Readback cannot read this', what: r.name || 'Unnamed request', note: join('It may or may not give something away', at) }];
  if (r.offers) return offered(r);
  return r.takes.map((t) => { const k = token(t), to = who(t.spender);
    if (t.amount === 0n || t.amount === '0') return { tone: 'none', verb: 'You cancel a permission on your', what: k.name, note: join(`${to} could take it before`, k.note) };
    const verb = t.once ? (t.unlimited ? 'You hand over all your' : `You hand over up to ${amount(t.amount, t.decimals)}`) : t.unlimited ? 'You let it take all your' : `You let it take up to ${amount(t.amount, t.decimals)}`;
    const when = t.until == null ? 'until you cancel' : day(t.until);
    return { tone: 'bad', verb, what: k.name, note: join(`${to} can take it ${t.once ? 'once, ' : ''}${when}, and needs nothing more from you`, r.order && 'What you get back is not shown here', k.note) }; });
}
export function lines(r) {
  if (r.safe) { const { safe, ...rest } = r; const out = lines(rest).filter((l) => !(r.own && l.tone === 'none')).map((l) => ({ ...l, verb: l.verb.replace(/^You\b/, 'Your Safe').replace(/^Your Safe (pay|get|let)\b/, 'Your Safe $1s').replace(/^Your Safe give\b/, 'Your Safe gives').replace(/^Your Safe hand\b/, 'Your Safe hands').replace('your', 'its').replace('in your wallet', 'in your Safe') }));
    if (!r.ok) out[0].note = 'If it runs as things stand now, it does nothing';
    if (r.own) out.unshift({ tone: 'bad', verb: 'This changes the Safe itself', what: 'Its settings', note: 'That can be its owners, its rules or the code that runs it' });
    if (safe.stranger) out.push({ tone: 'bad', verb: 'It runs unfamiliar code as your Safe', what: short(safe.to), note: 'Such code can do anything, and may act differently later' });
    if (safe.refund) out.push({ tone: 'bad', verb: 'It also pays a fee refund', what: 'From your Safe', note: `To ${/^0x0{40}$/.test(safe.refund) ? 'whoever sends it' : short(safe.refund)}, on top of what is shown` });
    return out; }
  if (r.signature) return signed(r);
  const failed = !r.ok && r.of > 1; // earlier steps can still go through, so they are shown too
  if (!r.ok && !failed) return [{ tone: 'bad', verb: 'This would fail', what: r.reason || 'The contract refuses it', note: 'Signing it would cost you the network fee and do nothing else' }];
  const out = failed ? [{ tone: 'bad', verb: `Step ${r.step} of ${r.of} would fail`, what: r.reason || 'The contract refuses it', note: r.step > 1 ? 'The steps before it may still go through. What they do is shown too' : 'Later steps were not checked' }] : [];
  const add = (raw, decimals, t) => out.push({ tone: BigInt(raw) < 0n ? 'out' : 'in', verb: BigInt(raw) < 0n ? 'You pay' : 'You get', amount: amount(raw, decimals), what: t.name, note: t.note });
  if (BigInt(r.bnb) !== 0n) add(r.bnb, 18, { name: 'BNB' });
  for (const c of [...r.changes].sort((a, b) => (BigInt(a.amount) < 0n ? 0 : 1) - (BigInt(b.amount) < 0n ? 0 : 1))) add(c.amount, c.decimals, token(c));
  for (const n of r.nfts) out.push({ tone: n.out ? 'out' : 'in', verb: n.out ? 'You give up' : 'You get', what: `NFT ${String(n.id).slice(0, 12)}`, note: `Collection ${short(n.token)}, as its own log claims` });
  for (const a of r.approvals) { const t = token(a);
    out.push({ tone: 'bad', verb: a.all ? 'You hand over every NFT in' : a.unlimited ? 'You let it take all your' : `You let it take up to ${amount(a.amount, a.decimals)}`, what: a.all ? short(a.token) : t.name, note: join(`${who(a.spender)} can take it at any time, until you cancel`, !a.all && t.note) }); }
  out.sort((a, b) => (b.tone === 'bad') - (a.tone === 'bad')); // warnings first, so nothing pushes them out of sight
  return out.length ? out : [{ tone: 'none', verb: 'Nothing in your wallet changes', what: '', note: 'No BNB, token or permission moves' }];
}
