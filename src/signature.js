// Some signatures move tokens without any transaction. This reads them on the device.
// A request is recognised by the exact structure being signed, never by its name, and anything else is called unreadable.
import { runLocally } from './engine.js'; import { readback, tokenInfo } from './readback.js'; import { TOKENS } from './words.js';
const PERMISSIONS = 'TokenPermissions(address token,uint256 amount)', DETAILS = 'PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)';
const grant = (spender, until, list) => list.map(([token, amount]) => ({ token, spender, amount, until }));
const moved = (m, token) => [{ token, spender: m.to, amount: m.value, until: m.validBefore, once: true }];
const pull = (m, list) => list.map((p) => ({ token: p.token, spender: m.spender, amount: p.amount, until: m.deadline, once: true }));
const AUTH = '(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)';
export const FORMS = {
  'Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)': (m, c) => grant(m.spender, null, [[c, m.value]]),
  'Permit(address holder,address spender,uint256 nonce,uint256 expiry,bool allowed)': (m, c) => grant(m.spender, null, [[c, m.allowed === true || m.allowed === 'true' ? MAX : 0]]),
  [`PermitSingle(PermitDetails details,address spender,uint256 sigDeadline)${DETAILS}`]: (m) => grant(m.spender, m.details.expiration, [[m.details.token, m.details.amount]]),
  [`PermitBatch(PermitDetails[] details,address spender,uint256 sigDeadline)${DETAILS}`]: (m) => m.details.flatMap((d) => grant(m.spender, d.expiration, [[d.token, d.amount]])),
  [`PermitTransferFrom(TokenPermissions permitted,address spender,uint256 nonce,uint256 deadline)${PERMISSIONS}`]: (m) => pull(m, [m.permitted]),
  [`PermitBatchTransferFrom(TokenPermissions[] permitted,address spender,uint256 nonce,uint256 deadline)${PERMISSIONS}`]: (m) => pull(m, m.permitted),
  [`TransferWithAuthorization${AUTH}`]: moved, [`ReceiveWithAuthorization${AUTH}`]: moved,
};
const MAX = 2n ** 256n - 1n, ZERO = '0x' + '0'.repeat(40), lower = (a) => { if (!isAddr(a)) throw new Error('bad address'); return a.toLowerCase(); };
const count = (x) => { const n = BigInt(x); if (n < 0n || n > MAX) throw new Error('bad amount'); return n; };
const least = (...x) => x.filter((v) => v != null).map(count).reduce((a, b) => (b < a ? b : a)), most = (...x) => x.map(count).reduce((a, b) => (b > a ? b : a));
const coin = (token, amount) => { const t = lower(token); return { token: t === ZERO || t === '0x' + 'e'.repeat(40) ? 'bnb' : t, amount: count(amount) }; };
// Contracts checked on BNB Chain on 1 January 2027: each holds the hash of the structure below.
const SEAPORT = ['0x00000000000000adc04c56bf30ac9d3c0aaf14dc', '0x0000000000000068f116a894984e2db1123eb395'], INCH = '0x111111125421ca6dc452d289314280a0f8842a65', COW = '0x9008d19f58aabd9ed0d60971565aa8510560ab41';
const ELEMENT = '0xb3e3dfcb2d9f3dde16d78b9e6eb3538eb32b5ae1';
const MULTISEND = ['0xa238cbeb142c10ef7ad8442c6d1f9e89e07e7761', '0x40a2accbd92bca938b02010e17a5b8929b49130d', '0x38869bf66a61cf6bdb996a6ae40d5853fd43b526', '0x9641d764fc13c8b624c04430c7356c1c7c8102e2'];
const item = (i, amount) => { const k = Number(i.itemType); if (!(k >= 0 && k <= 5)) throw new Error('bad item'); return k < 2 ? coin(k ? i.token : ZERO, amount) : { nft: true, token: lower(i.token), id: count(i.identifierOrCriteria).toString(), any: k > 3, amount: count(amount) }; };
const mine = (to, me, maker) => { const t = lower(to); return t === me || (maker && t === ZERO); };
// Element keeps the end date in the low 32 bits of `expiry`. Anything above bit 64 is an auction, whose price can move.
const HEAD = '(address maker,address taker,uint256 expiry,uint256 nonce,address erc20Token,uint256 erc20TokenAmount,Fee[] fees,', FEE = 'Fee(address recipient,uint256 amount,bytes feeData)', PROPERTY = 'Property(address propertyValidator,bytes propertyData)';
const element = (buy, nft) => (m, c, me) => { const time = count(m.expiry), yours = mine(m.maker, me), thing = nft(m), price = count(m.erc20TokenAmount);
  const pay = coin(m.erc20Token, buy ? m.fees.reduce((n, f) => n + count(f.amount), price) : price); // a buyer pays the fees on top
  return { known: c === ELEMENT && time < 2n ** 64n, until: time & 0xffffffffn, offers: [buy ? pay : thing], gets: yours ? [buy ? thing : pay] : [] }; };
const one = (m) => ({ nft: true, token: lower(m.nft), id: count(m.nftId).toString(), any: !!m.nftProperties?.length, amount: 1n });
const several = (m) => ({ nft: true, token: lower(m.erc1155Token), id: count(m.erc1155TokenId).toString(), any: !!m.erc1155TokenProperties?.length, amount: count(m.erc1155TokenAmount) });
const PARTS = '(uint8 itemType,address token,uint256 identifierOrCriteria,uint256 startAmount,uint256 endAmount';
export const ORDERS = {
  [`OrderComponents(address offerer,address zone,OfferItem[] offer,ConsiderationItem[] consideration,uint8 orderType,uint256 startTime,uint256 endTime,bytes32 zoneHash,uint256 salt,bytes32 conduitKey,uint256 counter)ConsiderationItem${PARTS},address recipient)OfferItem${PARTS})`]: (m, c, me) => ({ known: SEAPORT.includes(c), until: m.endTime,
    offers: m.offer.map((i) => item(i, most(i.startAmount, i.endAmount))), gets: m.consideration.filter((i) => mine(i.recipient, me)).map((i) => item(i, least(i.startAmount, i.endAmount))) }),
  [`NFTSellOrder${HEAD}address nft,uint256 nftId,uint256 hashNonce)${FEE}`]: element(false, one),
  [`NFTBuyOrder${HEAD}address nft,uint256 nftId,Property[] nftProperties,uint256 hashNonce)${FEE}${PROPERTY}`]: element(true, one),
  [`ERC1155SellOrder${HEAD}address erc1155Token,uint256 erc1155TokenId,uint128 erc1155TokenAmount,uint256 hashNonce)${FEE}`]: element(false, several),
  [`ERC1155BuyOrder${HEAD}address erc1155Token,uint256 erc1155TokenId,Property[] erc1155TokenProperties,uint128 erc1155TokenAmount,uint256 hashNonce)${FEE}${PROPERTY}`]: element(true, several),
  // Bit 249 hands the price to outside code, so then the amount is only a promise. Bits 80 to 119 are the end date.
  'Order(uint256 salt,address maker,address receiver,address makerAsset,address takerAsset,uint256 makingAmount,uint256 takingAmount,uint256 makerTraits)': (m, c, me) => { const bits = count(m.makerTraits); return { known: c === INCH && !((bits >> 249n) & 1n), until: (bits >> 80n) & (2n ** 40n - 1n),
    offers: [coin(m.makerAsset, m.makingAmount)], gets: mine(m.receiver, me, true) ? [coin(m.takerAsset, m.takingAmount)] : [] }; },
  'Order(address sellToken,address buyToken,address receiver,uint256 sellAmount,uint256 buyAmount,uint32 validTo,bytes32 appData,uint256 feeAmount,string kind,bool partiallyFillable,string sellTokenBalance,string buyTokenBalance)': (m, c, me) => ({ known: c === COW, until: m.validTo,
    offers: [coin(m.sellToken, count(m.sellAmount) + count(m.feeAmount))], gets: mine(m.receiver, me, true) ? [coin(m.buyToken, m.buyAmount)] : [] }),
};
const SAFE = 'SafeTx(address to,uint256 value,bytes data,uint8 operation,uint256 safeTxGas,uint256 baseGas,uint256 gasPrice,address gasToken,address refundReceiver,uint256 nonce)';
export const SAFE_FORM = SAFE;
// Only fields named in the types are really signed. Anything extra in the message is dropped here.
function covered(types, type, v) {
  if (type.endsWith(']')) { if (!Array.isArray(v)) throw new Error('not a list'); return v.map((x) => covered(types, type.replace(/\[\d*\]$/, ''), x)); }
  return Object.hasOwn(types, type) ? Object.fromEntries(types[type].map((f) => [f.name, covered(types, f.type, v[f.name])])) : v;
}
// Swap orders keep what you get back in lists called outputs.
function outputs(v, me, found = []) {
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (/^(base)?outputs$/i.test(k)) for (const o of [x].flat()) { if (mine(o.recipient, me)) found.push(coin(o.token, least(o.startAmount, o.endAmount, o.minAmount, o.amount))); } else outputs(x, me, found); }
  return found;
}
// The same with an order attached. What the order promises in return is not read.
const ORDER = /^Permit(Batch)?WitnessTransferFrom\(TokenPermissions(\[\])? permitted,address spender,uint256 nonce,uint256 deadline,[^()]+\).*TokenPermissions\(address token,uint256 amount\)/;
export function encodeType(types, primary) {
  const found = new Set(); const visit = (n) => { if (found.has(n) || !Object.hasOwn(types, n)) return; found.add(n); for (const f of types[n]) visit(f.type.replace(/\[.*$/, '')); }; visit(primary); found.delete(primary);
  return [primary, ...[...found].sort()].map((n) => `${n}(${types[n].map((f) => `${f.type} ${f.name}`).join(',')})`).join('');
}
const isAddr = (x) => typeof x === 'string' && /^0x[0-9a-fA-F]{40}$/.test(x);
const tidy = (t) => {
  if (!isAddr(t.token) || !isAddr(t.spender)) throw new Error('bad address');
  const amount = BigInt(t.amount), until = t.until == null ? null : Number(BigInt(t.until)); if (amount < 0n || amount > MAX) throw new Error('bad amount');
  return { ...t, token: t.token.toLowerCase(), spender: t.spender.toLowerCase(), amount, until, unlimited: amount >= 2n ** 128n };
};
const unread = (why, extra) => ({ signature: true, why, takes: [], ...extra });
export function readSignature({ method, params = [] }, chainId = 56) {
  if (!/^eth_signTypedData/.test(method)) return unread('raw');
  let d = params.find((p) => !isAddr(p)); let name, contract; const me = params.find(isAddr)?.toLowerCase();
  try {
    if (typeof d === 'string') d = JSON.parse(d);
    name = typeof d.primaryType === 'string' ? d.primaryType.slice(0, 40) : undefined; contract = isAddr(d.domain?.verifyingContract) ? d.domain.verifyingContract.toLowerCase() : undefined;
    const bound = (k) => d.types.EIP712Domain?.some((f) => f.name === k); // only what the domain type lists is really signed
    if (d.domain.chainId != null && Number(d.domain.chainId) !== chainId) return unread('network', { name, contract, network: String(d.domain.chainId).slice(0, 20) });
    const shape = encodeType(d.types, d.primaryType), order = ORDER.test(shape), message = covered(d.types, d.primaryType, d.message);
    if (me && contract && bound('verifyingContract')) {
      if (Object.hasOwn(ORDERS, shape)) { const o = ORDERS[shape](message, contract, me); if (!o.offers.length) return unread('unknown', { name, contract }); return { signature: true, takes: [], contract, ...o, until: Number(BigInt(o.until)) }; }
      if (shape === SAFE) { const op = Number(message.operation); if (op !== 0 && op !== 1) return unread('unknown', { name, contract }); const to = lower(message.to);
        return { signature: true, takes: [], safe: { address: contract, to, data: message.data || '0x', value: count(message.value).toString(), delegate: op === 1, stranger: op === 1 && !MULTISEND.includes(to), refund: count(message.gasPrice) > 0n ? lower(message.refundReceiver) : null } }; }
    } const form = Object.hasOwn(FORMS, shape) ? FORMS[shape] : order && ((m) => pull(m, [m.permitted].flat()));
    if (!form || !contract || !bound('verifyingContract')) return unread('unknown', { name, contract });
    const takes = form(message, contract).map(tidy); if (!takes.length) return unread('unknown', { name, contract });
    if (order && me) { const gets = outputs(message.witness ?? message, me); if (gets.length) return { signature: true, takes: [], contract: takes[0].spender, known: false, until: takes[0].until, offers: takes, gets }; }
    return { signature: true, takes, order };
  } catch { return unread('unknown', { name, contract }); } // a malformed request is reported as unreadable, never as safe
}
// Names and decimals for tokens we do not already know. The signature itself is never sent.
const strange = (t) => !t.nft && !TOKENS.has(t.token);
export const needsChain = (r) => !!r.safe || [...r.takes, ...(r.offers || []), ...(r.gets || [])].some(strange);
// A Safe approval is a transaction, so it is run like one, as the Safe.
export async function explainSignature(r, opts) {
  if (r.safe) { const { address, to, data, value, delegate } = r.safe; return { ...await readback({ from: address, to, data, value, delegate }, opts), safe: r.safe }; }
  const { result, ...stats } = await runLocally({ ...opts, sender: '0x' + '0'.repeat(39) + '1', program: async (fork) => { const f = await fork(), name = async (list) => { const out = []; for (const t of list || []) out.push(strange(t) ? { ...t, ...await tokenInfo(f, t.token) } : t); return out; };
    return { takes: await name(r.takes), ...(r.offers ? { offers: await name(r.offers), gets: await name(r.gets) } : {}) }; } });
  return { ...r, ...result, stats };
}
