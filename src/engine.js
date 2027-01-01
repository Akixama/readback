import { createEVM } from '@ethereumjs/evm';
import { SimpleStateManager } from '@ethereumjs/statemanager';
import { Common, Hardfork, Mainnet } from '@ethereumjs/common';
import { bytesToHex, createAccount, createAddressFromString, hexToBytes } from '@ethereumjs/util';

import { isNative, runNative } from './cas20.js';

export class InputError extends Error {}
const CLOCK = '0x0000000000000000000000000000000000000070';
const RICH = 10n ** 24n; // we never ask the server about the sender by name, so assume enough BNB
const MAX_ROUNDS = 80;

// Runs `program` on this device. Whenever it touches chain data we do not have, that is noted,
// fetched in one batch, and the program starts again. The call itself is never sent anywhere.
export async function runLocally({ node, sender, target, program, chainId = 56, memory = createMemory(), onRound, ahead = 1, early }) {
  const [head] = await node.batch([['eth_getBlockByNumber', ['latest', false]]]);
  const tag = head.number;
  const me = sender.toLowerCase();
  // Except when a smart account calls itself: then its own code is what runs.
  const accounts = new Map(target?.toLowerCase() === me ? [] : [[me, { balance: RICH, nonce: 1n, code: '0x' }]]);
  const slots = new Map();
  const common = new Common({ chain: { ...Mainnet, chainId }, hardfork: Hardfork.Osaka });
  const seen = { accounts: 0, slots: 0, requests: 1 };

  async function load(addresses, keys) {
    const calls = [];
    const noCode = new Set(addresses.filter((a) => !memory.code.has(a))); // decided once: other checks share this memory
    for (const a of addresses) {
      calls.push(['eth_getBalance', [a, tag]]);
      if (noCode.has(a)) calls.push(['eth_getCode', [a, tag]]);
    }
    for (const k of keys) calls.push(['eth_getStorageAt', [...k.split('_'), tag]]);
    const r = calls.length ? await node.batch(calls) : [];
    let i = 0;
    for (const a of addresses) {
      const balance = BigInt(r[i++]);
      if (noCode.has(a)) memory.code.set(a, r[i++]);
      accounts.set(a, { balance, nonce: 1n, code: memory.code.get(a) });
    }
    for (const k of keys) slots.set(k, '0x' + r[i++].replace(/^0x/, '').padStart(64, '0'));
    seen.accounts = accounts.size; seen.slots = slots.size; if (calls.length) seen.requests++;
  }

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const needAccounts = new Set(), needSlots = new Set(); let unknown = false;
    class ChainState extends SimpleStateManager {
      touched = new Set(); // the sender's own storage, when the sender is a contract
      async putStorage(address, slot, value) { // a cleared slot is stored as an explicit zero, or the old chain value would show through
        if (address.toString() === me) this.touched.add(bytesToHex(slot));
        return super.putStorage(address, slot, value.length ? value : Uint8Array.of(0));
      }
      async getAccount(address) {
        const live = await super.getAccount(address);
        if (live !== undefined) return live;
        const a = address.toString(), known = accounts.get(a);
        if (!known) { needAccounts.add(a); return undefined; }
        await super.putAccount(address, createAccount({ balance: known.balance, nonce: known.nonce }));
        if (known.code && known.code !== '0x') await super.putCode(address, hexToBytes(known.code));
        return super.getAccount(address);
      }
      async firstValue(address, slot) { const k = `${address.toString()}_${bytesToHex(slot)}`; return BigInt(slots.get(k) ?? 0); } // before this transaction
      async getCode(address) { await this.getAccount(address); return super.getCode(address); }
      async getStorage(address, slot) {
        const live = await super.getStorage(address, slot);
        if (live.length) return live;
        const k = `${address.toString()}_${bytesToHex(slot)}`, known = slots.get(k);
        if (known === undefined) { needSlots.add(k); return live; }
        return BigInt(known) === 0n ? live : hexToBytes(known);
      }
    }
    const miner = createAddressFromString(head.miner);
    const block = { header: {
      number: BigInt(head.number) + BigInt(ahead), timestamp: BigInt(head.timestamp) + BigInt(ahead), coinbase: miner,
      gasLimit: BigInt(head.gasLimit), baseFeePerGas: 0n, difficulty: 2n, prevRandao: new Uint8Array(32),
      cliqueSigner: () => miner, getBlobGasPrice: () => 1n,
    } };
    // A fresh copy of the chain as it is now. Each one starts untouched.
    const fork = async () => {
      const state = new ChainState({ common });
      const evm = await createEVM({ common, stateManager: state });
      // Addresses BNB Chain runs itself: CAS20 tokens, and the clock that counts in milliseconds (BEP-706).
      const load = evm._loadCode.bind(evm);
      evm._loadCode = async (message) => {
        const a = message.codeAddress.toString();
        const native = isNative(a) ? () => runNative({ evm, state, message, time: block.header.timestamp, chainId, onUnknown: () => { unknown = true; } })
          : a === CLOCK ? () => ({ returnValue: hexToBytes('0x' + (block.header.timestamp * 1000n + (BigInt(head.mixHash || 0) & 0xffffffffffffffffn)).toString(16).padStart(64, '0')), executionGasUsed: 20n }) : null;
        if (!native || message.code) return load(message);
        message.code = native; message.isCompiled = true;
      };
      return {
        async call({ from = sender, to, data = '0x', value = 0n, gas = 30_000_000n, delegate }) {
          const caller = createAddressFromString(from);
          await state.getAccount(caller);
          // `delegate`: another contract's code running as the sender, the way a Safe runs a batch
          const as = delegate ? { to: caller, code: await state.getCode(createAddressFromString(to)), delegatecall: true } : { to: createAddressFromString(to) };
          const { execResult: x } = await evm.runCall({
            caller, origin: caller, ...as, data: hexToBytes(data),
            value: BigInt(value), gasLimit: BigInt(gas), gasPrice: 0n, block,
          });
          return {
            ok: !x.exceptionError, error: x.exceptionError?.error, output: bytesToHex(x.returnValue), gasUsed: x.executionGasUsed,
            logs: (x.logs || []).map(([a, t, d]) => ({ address: bytesToHex(a), topics: t.map((y) => bytesToHex(y)), data: bytesToHex(d) })),
          };
        },
        async ownChanges() { // how many of the sender's own storage slots ended up different
          let n = 0; for (const s of state.touched) { const known = slots.get(`${me}_${s}`); if (known === undefined) { needSlots.add(`${me}_${s}`); continue; } const live = await state.getStorage(createAddressFromString(me), hexToBytes(s)); if (BigInt(live.length ? bytesToHex(live) : 0) !== BigInt(known)) n++; }
          return n;
        },
        async bnb(address) { return (await state.getAccount(createAddressFromString(address)))?.balance ?? 0n; },
      };
    };
    // With data still missing a run can fail in odd ways, so only the last round's result or error counts.
    let result, failure;
    try { result = await program(fork); } catch (e) { failure = e; }
    onRound?.({ round, accounts: needAccounts.size, slots: needSlots.size });
    if (!needAccounts.size && !needSlots.size) {
      // Parts of BNB Chain we do not have the rules for: issuer-only CAS20 methods, and the built-in calls at 0x64 to 0x6f.
      if (unknown || [...accounts].some(([a, x]) => (x.code === '0xef' && !isNative(a)) || /^0x0{38}6[4-9a-f]$/.test(a))) throw new InputError('This uses something built into BNB Chain that Readback cannot run yet');
      if (failure) throw failure;
      return { result, block: Number(head.number), rounds: round, ...seen };
    }
    if (early) { early.accounts.forEach((a) => accounts.has(a) || needAccounts.add(a)); early.slots.forEach((k) => slots.has(k) || needSlots.add(k)); early = null; } // likely next questions, asked in the same trip
    await load([...needAccounts], [...needSlots]);
  }
  throw new Error(`Still missing chain data after ${MAX_ROUNDS} rounds`);
}
export const createMemory = () => ({ code: new Map() }); // contract code, kept between checks on this device
