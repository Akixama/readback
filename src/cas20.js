// CAS20 (BEP-702): tokens BNB Chain runs itself, live since 8 December 2026. There is no contract code to run,
// so the rules are written out here, in the same order as the chain's own client (bnb-chain/bsc v1.8.3).
// What a holder or a trading contract can do is covered. What only an issuer can do is reported as unknown.
import { keccak_256 } from '@noble/hashes/sha3.js';
import { EVMError } from '@ethereumjs/evm';
import { bytesToHex, concatBytes, createAddressFromString, ecrecover, hexToBytes, publicToAddress } from '@ethereumjs/util';

const REGISTRY = '0x7020000000000000000000000000000000000002', MAX = 2n ** 256n - 1n, WAD = 10n ** 18n;
export const isCas20 = (a) => /^0xca520{16}0[01][0-9a-f]{18}$/.test(a);
const others = new Set(['0xca5f000000000000000000000000000000000000', '0x7020000000000000000000000000000000000001', REGISTRY]);
export const isNative = (a) => isCas20(a) || others.has(a);

const utf = (s) => new TextEncoder().encode(s), big = (b) => (b.length ? BigInt(bytesToHex(b)) : 0n);
const word = (n) => hexToBytes('0x' + BigInt(n).toString(16).padStart(64, '0'));
const hash = (...parts) => keccak_256(concatBytes(...parts)), id = (s) => keccak_256(utf(s));
const root = (name) => big(hash(word(big(id(name)) - 1n))) & ~0xffn;
const CORE = root('bsc.cas20'), ASSET = root('bsc.cas20.asset'), STABLE = root('bsc.cas20.stablecoin'), POLICY = root('bsc.policy_registry');
const at = (slot, ...keys) => keys.reduce((s, k) => big(hash(word(k), word(s))), slot);
const sel = (s) => bytesToHex(id(s).slice(0, 4));

const ERRORS = Object.fromEntries(['NonPayable()', 'StaticCallNotAllowed()', 'DelegateCallNotAllowed()', 'ContractPaused(uint8)', 'InvalidReceiver(address)', 'InvalidSender(address)', 'InvalidApprover(address)', 'InvalidSpender(address)',
  'InsufficientBalance(address,uint256,uint256)', 'InsufficientAllowance(address,uint256,uint256)', 'PolicyForbids(bytes32,uint64)', 'ExpiredSignature(uint256)', 'InvalidSigner(address,address)', 'InvalidFormatId()', 'Panic(uint256)'].map((s) => [s.split('(')[0], sel(s)]));
// The same refusals in plain words, for the answer on screen.
export const REASONS = new Map([['ContractPaused', 'This token is paused'], ['PolicyForbids', 'The token’s issuer does not allow this'], ['InsufficientBalance', 'Not enough of this token'], ['InsufficientAllowance', 'The contract may not take that much'], ['ExpiredSignature', 'The permission has expired'], ['InvalidSigner', 'The signature is not from the owner']].map(([k, v]) => [ERRORS[k], v]));

// Real methods we do not run. They make the whole check unknown instead of quietly failing.
const SKIPPED = new Set(('mint(address,uint256) mintWithMemo(address,uint256,bytes32) burn(uint256) burnWithMemo(uint256,bytes32) batchMint(address[],uint256[]) seizeWithMemo(address,address,uint256,bytes32) pause(uint8[]) unpause(uint8[]) announce(bytes[],string,string,string) '
  + 'grantRole(bytes32,address) revokeRole(bytes32,address) renounceRole(bytes32,address) renounceLastAdmin() setRoleAdmin(bytes32,bytes32) updatePolicy(bytes32,uint64) updateSupplyCap(uint256) updateName(string) updateSymbol(string) updateContractURI(string) updateExtraMetadata(string,string) updateMultiplier(uint256) updateUIMultiplier(uint256,uint256) cancelUIMultiplierUpdate() '
  + 'contractURI() eip712Domain() extraMetadata(string) isAnnouncementIdUsed(string) policyId(bytes32) supplyCap() pausedFeatures() isPaused(uint8) hasRole(bytes32,address) getRoleAdmin(bytes32) supportsInterface(bytes4) newUIMultiplier() effectiveAt() totalSupplyUI() MAX_UI_MULTIPLIER() WAD_PRECISION() '
  + 'DEFAULT_ADMIN_ROLE() MINT_ROLE() BURN_ROLE() SEIZE_ROLE() PAUSE_ROLE() UNPAUSE_ROLE() METADATA_ROLE() OPERATOR_ROLE() TRANSFER_SENDER_POLICY() TRANSFER_RECEIVER_POLICY() TRANSFER_EXECUTOR_POLICY() MINT_RECEIVER_POLICY() SEIZE_HOLDER_POLICY() SEIZE_EXEMPT_POLICY() SEIZE_RECEIVER_POLICY()').split(' ').map(sel));
const S = Object.fromEntries(Object.entries({ name: 'name()', symbol: 'symbol()', decimals: 'decimals()', totalSupply: 'totalSupply()', balanceOf: 'balanceOf(address)', allowance: 'allowance(address,address)', approve: 'approve(address,uint256)', transfer: 'transfer(address,uint256)', transferFrom: 'transferFrom(address,address,uint256)',
  transferWithMemo: 'transferWithMemo(address,uint256,bytes32)', transferFromWithMemo: 'transferFromWithMemo(address,address,uint256,bytes32)', transferWithMemoFormat: 'transferWithMemoFormat(address,uint256,bytes32,bytes32)', transferFromWithMemoFormat: 'transferFromWithMemoFormat(address,address,uint256,bytes32,bytes32)',
  nonces: 'nonces(address)', domain: 'DOMAIN_SEPARATOR()', permit: 'permit(address,address,uint256,uint256,uint8,bytes32,bytes32)', currency: 'currency()', multiplier: 'multiplier()', uiMultiplier: 'uiMultiplier()', balanceOfUI: 'balanceOfUI(address)', scaledBalanceOf: 'scaledBalanceOf(address)', toUIAmount: 'toUIAmount(uint256)', toScaledBalance: 'toScaledBalance(uint256)', fromUIAmount: 'fromUIAmount(uint256)', toRawBalance: 'toRawBalance(uint256)' }).map(([k, v]) => [sel(v), k]));
const IS_AUTHORIZED = sel('isAuthorized(uint64,address)');
const TOPIC = { transfer: id('Transfer(address,address,uint256)'), approval: id('Approval(address,address,uint256)'), memo: id('Memo(address,bytes32)'), format: id('MemoFormatDeclared(address,bytes32,bytes32)') };
const DOMAIN = id('EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)'), PERMIT = id('Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)');
const HALF_N = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0n;

class Revert extends Error { constructor(data = '0x') { super('revert'); this.data = hexToBytes(data); } }
class OutOfGas extends Error {}
const fail = (name, ...words) => { throw new Revert(ERRORS[name] + words.map((w) => BigInt(w).toString(16).padStart(64, '0')).join('')); };

// Runs one call to a built-in address. `onUnknown` is told when a method is real but not covered here.
export async function runNative({ evm, state, message, time, chainId, onUnknown }) {
  const self = message.to.toString(), logs = [], data = message.data, spent = { gas: 0n };
  const pay = (n) => { spent.gas += BigInt(n); if (spent.gas > message.gasLimit) throw new OutOfGas(); };
  const keccakGas = (size) => pay(30 + 6 * Math.ceil(size / 32));
  const store = (owner) => { const a = createAddressFromString(owner); return {
    async get(slot) { const s = word(slot), warm = evm.journal.isWarmedStorage(a.bytes, s); if (!warm) evm.journal.addWarmedStorage(a.bytes, s); pay(warm ? 100 : 2100); return big(await state.getStorage(a, s)); },
    async set(slot, value) { // cost follows an ordinary storage write, without refunds
      const s = word(slot), warm = evm.journal.isWarmedStorage(a.bytes, s); if (!warm) evm.journal.addWarmedStorage(a.bytes, s);
      const now = big(await state.getStorage(a, s)), first = await state.firstValue(a, s); pay((warm ? 0 : 2100) + (now === value || now !== first ? 100 : now === 0n ? 20000 : 2900));
      await state.putStorage(a, s, value === 0n ? new Uint8Array(0) : word(value)); },
    async text(slot) { const w = await this.get(slot), low = Number(w & 0xffn);
      if (!(low & 1)) return low <= 62 ? word(w).slice(0, low / 2) : new Uint8Array(0);
      const size = (w - 1n) / 2n; if (size < 32n || size > 4096n) return new Uint8Array(0);
      const out = [], start = big(hash(word(slot))); for (let i = 0n; i * 32n < size; i++) out.push(word(await this.get(start + i))); return concatBytes(...out).slice(0, Number(size)); },
  }; };
  const token = store(self), registry = store(REGISTRY);
  const slotOf = (base, ...keys) => { for (const _ of keys) keccakGas(64); return at(base, ...keys); };
  const raw = (i) => { const from = 4 + i * 32; if (data.length < from + 32) throw new Revert(); return big(data.slice(from, from + 32)); };
  const narrow = (i, bits) => { const v = raw(i); if (v >> BigInt(bits)) throw new Revert(); return v; };
  const addr = (i) => narrow(i, 160), flag = (b) => word(b ? 1n : 0n);
  const string = (b) => concatBytes(word(32), word(b.length), b, new Uint8Array((32 - (b.length % 32)) % 32));
  const log = (topics, body = new Uint8Array(0)) => { pay(375 + 375 * topics.length + 8 * body.length); logs.push([message.to.bytes, topics, body]); };
  const writes = () => { if (message.isStatic) fail('StaticCallNotAllowed'); };
  const caller = big(message.caller.bytes);

  async function allowed(policy, who) {
    if (policy === 0n) return true; const type = policy >> 56n; if (type > 3n || policy === (1n << 56n | 1n)) return false;
    if (type >= 2n) { // a list of other policies: any of them, or all of them
      const slot = slotOf(POLICY + 4n, policy), n = await registry.get(slot); if (n === 0n || n > 4n) return type === 3n; keccakGas(32); const w = await registry.get(big(hash(word(slot))));
      for (let i = 0n; i < n; i++) { const ok = await allowed((w >> (64n * i)) & 0xffffffffffffffffn, who); if (ok === (type === 2n)) return ok; } return type === 3n; }
    const member = (await registry.get(slotOf(POLICY + 1n, policy, who))) !== 0n; return type === 1n ? member : !member;
  }
  const scopes = async () => { const w = await token.get(CORE + 9n); return [0n, 64n, 128n].map((s) => (w >> s) & 0xffffffffffffffffn); };
  const gate = async (scope, policy, who) => { if (!await allowed(policy, who)) fail('PolicyForbids', big(id(scope)), policy); };
  async function move(from, to, amount) {
    if (to === 0n) fail('InvalidReceiver', 0n); if (from === 0n) fail('InvalidSender', 0n);
    const [sender, receiver] = await scopes(); await gate('TRANSFER_SENDER_POLICY', sender, from); await gate('TRANSFER_RECEIVER_POLICY', receiver, to);
    const a = slotOf(CORE + 4n, from), held = await token.get(a); if (held < amount) fail('InsufficientBalance', from, held, amount);
    await token.set(a, held - amount); const b = slotOf(CORE + 4n, to); await token.set(b, (await token.get(b)) + amount);
    log([TOPIC.transfer, word(from), word(to)], word(amount));
  }
  const open = async () => { if ((await token.get(CORE + 11n)) & 1n) fail('ContractPaused', 0n); };
  const transfer = async (to, amount) => { writes(); await open(); await move(caller, to, amount); return flag(true); };
  const transferFrom = async (from, to, amount) => {
    writes(); await open(); if (to === 0n) fail('InvalidReceiver', 0n); if (from === 0n) fail('InvalidSender', 0n);
    const slot = slotOf(CORE + 5n, from, caller), may = await token.get(slot); if (may < amount) fail('InsufficientAllowance', caller, may, amount);
    if (caller !== from) await gate('TRANSFER_EXECUTOR_POLICY', (await scopes())[2], caller);
    if (may !== MAX) await token.set(slot, may - amount); await move(from, to, amount); return flag(true);
  };
  const memo = (m) => log([TOPIC.memo, word(caller), word(m)]);
  const withFormat = async (m, format, go) => { writes(); if (format === 0n) fail('InvalidFormatId'); const out = await go(); memo(m); log([TOPIC.format, word(caller), word(m), word(format)]); return out; };
  const domain = async () => { const name = await token.text(CORE); keccakGas(name.length); keccakGas(1); keccakGas(160); return hash(DOMAIN, keccak_256(name), id('1'), word(chainId), word(self)); };
  const scale = async () => { const w = await token.get(ASSET + 4n), when = (w >> 128n) & 0xffffffffffffffffn; return when !== 0n && time >= when ? w & (2n ** 128n - 1n) : token.get(ASSET + 1n); };
  const times = (a, b, c) => { if (a * b > MAX) fail('Panic', 0x11n); return word(c === 0n ? 0n : (a * b) / c); };
  const asset = !self.startsWith('0xca5200000000000000000001');

  const methods = {
    name: async () => string(await token.text(CORE)), symbol: async () => string(await token.text(CORE + 1n)), decimals: async () => word(asset ? (await token.get(ASSET)) & 0xffn : 6n), totalSupply: async () => word(await token.get(CORE + 3n)),
    balanceOf: async () => word(await token.get(slotOf(CORE + 4n, addr(0)))), allowance: async () => word(await token.get(slotOf(CORE + 5n, addr(0), addr(1)))), nonces: async () => word(await token.get(slotOf(CORE + 13n, addr(0)))), domain,
    approve: async () => { const spender = addr(0), amount = raw(1); writes(); if (caller === 0n) fail('InvalidApprover', 0n); if (spender === 0n) fail('InvalidSpender', 0n); await token.set(slotOf(CORE + 5n, caller, spender), amount); log([TOPIC.approval, word(caller), word(spender)], word(amount)); return flag(true); },
    transfer: () => transfer(addr(0), raw(1)), transferFrom: () => transferFrom(addr(0), addr(1), raw(2)),
    transferWithMemo: async () => { const m = raw(2), out = await transfer(addr(0), raw(1)); memo(m); return out; }, transferFromWithMemo: async () => { const m = raw(3), out = await transferFrom(addr(0), addr(1), raw(2)); memo(m); return out; },
    transferWithMemoFormat: () => { const a = [addr(0), raw(1)]; return withFormat(raw(2), raw(3), () => transfer(...a)); }, transferFromWithMemoFormat: () => { const a = [addr(0), addr(1), raw(2)]; return withFormat(raw(3), raw(4), () => transferFrom(...a)); },
    permit: async () => {
      const owner = addr(0), spender = addr(1), value = raw(2), deadline = raw(3), v = narrow(4, 8), r = raw(5), s = raw(6); writes(); if (owner === 0n) fail('InvalidApprover', 0n); if (deadline < time) fail('ExpiredSignature', deadline);
      const slot = slotOf(CORE + 13n, owner), nonce = await token.get(slot), d = await domain(); keccakGas(192); keccakGas(66); pay(3000);
      const digest = hash(new Uint8Array([0x19, 1]), d, hash(PERMIT, word(owner), word(spender), word(value), word(nonce), word(deadline)));
      let signer = 0n; if ((v === 27n || v === 28n) && r > 0n && s > 0n && s <= HALF_N) try { signer = big(publicToAddress(ecrecover(digest, v, word(r), word(s)))); } catch { signer = 0n; } // not a signature by anyone
      if (signer !== owner) fail('InvalidSigner', signer, owner); if (spender === 0n) fail('InvalidSpender', 0n);
      await token.set(slot, nonce + 1n); await token.set(slotOf(CORE + 5n, owner, spender), value); log([TOPIC.approval, word(owner), word(spender)], word(value)); return new Uint8Array(0); },
    ...(asset ? { multiplier: async () => word(await scale()), uiMultiplier: async () => word(await scale()), balanceOfUI: async () => times(await token.get(slotOf(CORE + 4n, addr(0))), await scale(), WAD), toUIAmount: async () => times(raw(0), await scale(), WAD), fromUIAmount: async () => times(raw(0), WAD, await scale()) } : { currency: async () => string(await token.text(STABLE)) }),
  };
  if (asset) Object.assign(methods, { scaledBalanceOf: methods.balanceOfUI, toScaledBalance: methods.toUIAmount, toRawBalance: methods.fromUIAmount });

  try {
    if (message.delegatecall || message.codeAddress.toString() !== self) fail('DelegateCallNotAllowed');
    if (message.value > 0n) fail('NonPayable'); pay(6 * Math.ceil(data.length / 32));
    const s = data.length >= 4 ? bytesToHex(data.slice(0, 4)) : null; let out;
    if (isCas20(self)) {
      const known = evm.journal.isWarmedAddress(message.to.bytes); if (!known) evm.journal.addWarmedAddress(message.to.bytes); pay(known ? 100 : 2600);
      if (bytesToHex(await state.getCode(message.to)) !== '0xef' || !s) throw new Revert(); // no token was ever made here
      if (SKIPPED.has(s)) { onUnknown(); throw new Revert(); }
      if (!methods[S[s]]) throw new Revert(); out = await methods[S[s]]();
    } else if (self === REGISTRY && s === IS_AUTHORIZED) out = flag(await allowed(narrow(0, 64), addr(1)));
    else { onUnknown(); throw new Revert(); }
    return { returnValue: out, executionGasUsed: spent.gas, logs };
  } catch (e) {
    if (e instanceof Revert) return { returnValue: e.data, executionGasUsed: spent.gas, exceptionError: new EVMError(EVMError.errorMessages.REVERT) };
    if (e instanceof OutOfGas) return { returnValue: new Uint8Array(0), executionGasUsed: message.gasLimit, exceptionError: new EVMError(EVMError.errorMessages.OUT_OF_GAS) };
    throw e;
  }
}
