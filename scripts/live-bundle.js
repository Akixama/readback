// Approve, then sell 1 USDT, as a large public holder. The sale only works if the steps really build on each other.
import { chainNode } from '../src/node.js'; import { readback } from '../src/readback.js'; import { lines } from '../src/words.js';
const node = chainNode('https://bsc-rpc.publicnode.com', fetch), w = (n) => BigInt(n).toString(16).padStart(64, '0'), from = '0xF977814e90dA44bFA03b6295A0616a897441aceC', USDT = '0x55d398326f99059ff775485246999027b3197955', WBNB = '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c', ROUTER = '0x10ed43c718714eb63d5aa57b78b54704e256024e', E = 10n ** 18n;
const approve = { to: USDT, data: '0x095ea7b3' + w(ROUTER) + w(E) }, sell = { to: ROUTER, data: '0x18cbafe5' + w(E) + w(0) + w(160) + w(from) + w(4e9) + w(2) + w(USDT) + w(WBNB) };
const say = async (calls) => lines(await readback({ from, calls }, { node })).map((l) => [l.verb, l.amount, l.what].filter(Boolean).join(' ')).join(' | ');
const both = await say([approve, sell]), wrong = await say([sell, approve]); const ok = /You pay 1 USDT/.test(both) && /You get [\d.]+ BNB/.test(both) && !/let it take/.test(both) && /Step 1 of 2 would fail/.test(wrong);
console.log('in order:', both); console.log('reversed:', wrong); console.log(ok ? 'PASS' : 'FAIL'); process.exit(ok ? 0 : 1);
