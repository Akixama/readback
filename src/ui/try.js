import '@fontsource-variable/schibsted-grotesk'; import '@fontsource-variable/jetbrains-mono'; import './style.css'; import './try.css';
import { EXAMPLES } from '../examples.js'; import { ORDERS } from '../signature.js';
const $ = (id) => document.getElementById(id), USDT = '0x55d398326f99059fF775485246999027B3197955', WBNB = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', NOBODY = '0x000000000000000000000000000000000000dEaD', ZERO = '0x' + '0'.repeat(40), ONE = '1000000000000000000', DAY = () => Math.floor(Date.now() / 1000) + 86400;
const fields = (s) => s.split(',').map((x) => { const [type, name] = x.split(' '); return { type, name }; });
const typed = (me, shape, contract, message) => ({ method: 'eth_signTypedData_v4', params: [me, JSON.stringify({ types: Object.fromEntries([['EIP712Domain', fields('string name,uint256 chainId,address verifyingContract')], ...[...shape.matchAll(/(\w+)\(([^)]*)\)/g)].map((m) => [m[1], fields(m[2])])]), primaryType: shape.split('(')[0], domain: { name: 'Readback test', chainId: 56, verifyingContract: contract }, message })] });
const tx = (e, me) => ({ method: 'eth_sendTransaction', params: [{ from: me, to: e.tx.to, data: e.tx.data, value: '0x' + BigInt(e.tx.value || 0).toString(16) }] });
const format = (start) => Object.keys(ORDERS).find((k) => k.startsWith(start)), LISTING = format('OrderComponents('), SWAP = format('Order(uint256 salt');
const ASKS = [
  ['Swap 0.1 BNB for USDT', 'A transaction. Shows what you pay and get', (me) => tx(EXAMPLES[0], me)],
  ['Approve unlimited USDT', 'A transaction. Shows a warning', (me) => ({ method: 'eth_sendTransaction', params: [{ from: me, to: USDT, value: '0x0', data: '0x095ea7b3' + NOBODY.slice(2).toLowerCase().padStart(64, '0') + 'f'.repeat(64) }] })],
  ['Sign a token permit', 'A signature. Shows a warning', (me) => typed(me, 'Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)', USDT, { owner: me, spender: NOBODY, value: (2n ** 256n - 1n).toString(), nonce: '0', deadline: String(DAY()) })],
  ['List an NFT for 1 BNB', 'A signature. Shows the NFT and the price', (me) => typed(me, LISTING, '0x0000000000000068F116a894984e2DB1123eB395', { offerer: me, zone: ZERO, offer: [{ itemType: '2', token: NOBODY, identifierOrCriteria: '7', startAmount: '1', endAmount: '1' }], consideration: [{ itemType: '0', token: ZERO, identifierOrCriteria: '0', startAmount: ONE, endAmount: ONE, recipient: me }], orderType: '0', startTime: '0', endTime: String(DAY()), zoneHash: '0x' + '0'.repeat(64), salt: '1', conduitKey: '0x' + '0'.repeat(64), counter: '0' })],
  ['Sign a swap order', 'A signature. Shows both sides', (me) => typed(me, SWAP, '0x111111125421cA6dc452d289314280a0f8842A65', { salt: '1', maker: me, receiver: ZERO, makerAsset: USDT, takerAsset: WBNB, makingAmount: ONE, takingAmount: ONE, makerTraits: (BigInt(DAY()) << 80n).toString() })],
  ['Ordinary sign-in', 'Your wallet should open at once, without Readback', (me) => ({ method: 'personal_sign', params: ['0x' + [...new TextEncoder().encode('Sign in to the Readback test page')].map((b) => b.toString(16).padStart(2, '0')).join(''), me] })],
  ['Two transactions in one', 'A bundle. Shows the swap and warns about the permission', (me) => ({ method: 'wallet_sendCalls', params: [{ version: '2.0.0', from: me, chainId: '0x38', atomicRequired: true, calls: [{ to: EXAMPLES[0].tx.to, data: EXAMPLES[0].tx.data, value: '0x' + BigInt(EXAMPLES[0].tx.value).toString(16) }, { to: USDT, value: '0x0', data: '0x095ea7b3' + NOBODY.slice(2).toLowerCase().padStart(64, '0') + 'f'.repeat(64) }] }] })],
];
const say = (t) => { $('status').textContent = t; };
let wallet, me;
const wallets = new Map();
function offer(name, provider) { if ([...wallets.values()].includes(provider) || wallets.has(name)) return; wallets.set(name, provider); const b = document.createElement('button'); b.className = 'plain'; b.textContent = name; b.onclick = () => connect(name, provider, b); $('wallets').append(b); }
async function connect(name, provider, b) {
  try {
    [me] = await provider.request({ method: 'eth_requestAccounts' });
    if (Number(await provider.request({ method: 'eth_chainId' })) !== 56) { say('Switch your wallet to BNB Chain'); await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x38' }] }).catch((e) => { if (e.code !== 4902) throw e; return provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId: '0x38', chainName: 'BNB Smart Chain', nativeCurrency: { name: 'BNB', symbol: 'BNB', decimals: 18 }, rpcUrls: ['https://bsc-dataseed.bnbchain.org'], blockExplorerUrls: ['https://bscscan.com'] }] }); }); }
    wallet = provider; for (const x of $('wallets').children) x.setAttribute('aria-pressed', x === b); for (const x of document.querySelectorAll('#asks button')) x.disabled = false; say(`${name} is connected. Pick something to ask for`);
  } catch (e) { say(`${name} did not connect: ${e.message}`); }
}
for (const [title, note, make] of ASKS) {
  const li = document.createElement('li'), b = document.createElement('button'), p = document.createElement('p'); b.className = 'plain'; b.disabled = true; b.textContent = title; p.textContent = note; li.append(b, p); $('asks').append(li);
  b.onclick = async () => { p.textContent = 'Waiting for your answer'; b.disabled = true;
    try { await wallet.request(make(me)); p.textContent = 'You agreed, and the wallet went ahead'; } catch (e) { p.textContent = /in Readback/.test(e.message) ? 'Readback stopped it. Your wallet never saw it' : `Your wallet answered: ${String(e.message).slice(0, 120)}`; } b.disabled = false; };
}
addEventListener('eip6963:announceProvider', (e) => offer(e.detail.info.name, e.detail.provider)); dispatchEvent(new Event('eip6963:requestProvider'));
setTimeout(() => { if (!wallets.size && window.ethereum) offer('Browser wallet', window.ethereum); if (!wallets.size) say('No wallet found. Install one, then reload this page'); }, 1000);
