// Real calls to real contracts on BNB Chain. They run against the chain as it is right now; none is ever sent.
const w = (x) => BigInt(x).toString(16).padStart(64, '0');
const ROUTER = '0x10ED43C718714eb63d5aA57B78B54704E256024E', WBNB = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', USDT = '0x55d398326f99059fF775485246999027B3197955';
const YOU = '0x5aFe00000000000000000000000000000000c0De';
const swap = (deadline) => '0x7ff36ab5' + w(0) + w(128) + w(YOU) + w(deadline) + w(2) + w(WBNB) + w(USDT);
export const EXAMPLES = [
  { id: 'swap', name: 'Swap BNB for USDT', where: 'PancakeSwap', tx: { from: YOU, to: ROUTER, value: '100000000000000000', data: swap(4102444800) } },
  { id: 'approve', name: 'Approve a spender', where: 'USDT', tx: { from: YOU, to: USDT, value: '0', data: '0x095ea7b3' + w(ROUTER) + 'f'.repeat(64) } },
  { id: 'late', name: 'Swap that expired', where: 'PancakeSwap', tx: { from: YOU, to: ROUTER, value: '100000000000000000', data: swap(1700000000) } },
];
