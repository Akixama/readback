# Readback

See what a BNB Chain transaction does before you sign it, without handing it to anyone.

People lose tokens by signing things they cannot read. The usual fix is to send the unsigned transaction to a company that checks it, which tells that company your address and what you are about to do. Readback runs the transaction on your own device. The chain data it needs is fetched through the [Nym mixnet](https://nym.com), a few storage slots at a time, so the server never gets the call, the amount or your IP address.

**Live:** https://readback-bnb.vercel.app · **Extension:** see [Browser extension](#browser-extension) · **55 offline tests** · [Routing report](ROUTING-REPORT.md)

## Verify it yourself

1. Open the [live site](https://readback-bnb.vercel.app). The first answer you see is a recording, and says so.
2. Open your browser's network tab, then press "Check it live". No wallet or funds needed.
3. Opening a private route usually takes about 30 seconds, and sometimes a minute or more. Then you get the answer for the latest block.
4. Look at the network tab: there is no request to a BNB Chain server, only to Nym's directory and its entry gateway. The page's security policy blocks direct calls anyway.

Prefer the terminal? `npm install && npm test`, then `npm run live`, which compares a whole live block with a real node.

## What is real and what is not

| Real | Simplified or missing |
|---|---|
| Every live check reads BNB Chain mainnet through Nym | The example on the home page starts as a recording, and is labelled |
| Transactions, bundles, Safes, permits, NFT listings and swap orders | Contract creation, and CAS20 methods only an issuer uses, are shown as not checked |
| The extension holds a request until you answer | It is loaded by hand, and is not in any extension store |
| No direct fallback: if Nym fails, the check fails | It is slow to start, and some Nym routes carry nothing |
| Compared with a real node: 50 of 50 transactions in one live block | Your BNB balance is not checked, because asking would name you |

## For the Nym track

| The track asks for | Where it is |
|---|---|
| Every flow marked mixnet or clearnet, with exceptions explained | [Routing report, part 1](ROUTING-REPORT.md#1-every-flow) |
| Source IP with and without the mixnet | [Part 3](ROUTING-REPORT.md#3-source-address) |
| A check that stops an accidental bypass | [Part 4](ROUTING-REPORT.md#4-leak-check), and the browser refuses direct calls |
| Three or more flows timed both ways | [Part 5](ROUTING-REPORT.md#5-time) |
| Working on BNB Chain | The live site, on mainnet. `npm run live` compares a whole block with a real node |
| Use of the BNB stack | CAS20 tokens (BEP-702) and the millisecond clock (BEP-706) run on your device, along with PancakeSwap, BEP-20 and Safe transactions |

## Run it

```bash
npm install
npx vite build
npx vite preview
```

You need Node 22 or newer. No wallet, account or funds.

## Browser extension

```bash
npm run build:ext
```

Open `chrome://extensions` or `edge://extensions`, turn on Developer mode, choose "Load unpacked" and pick `dist-ext`. When a site asks your wallet to send a BNB Chain transaction, Readback holds it and shows the result first. Stop or closing the window refuses it.

Signatures that can move tokens are held too. Token permits, Permit2 requests and signed transfers are read on your device and explained. So are Seaport and Element NFT orders, and 1inch, CoW and Permit2 swap orders, with what you get back. A Safe approval is run like a transaction, and changes to the Safe itself are flagged. Anything else is shown as unreadable, never as safe.

For a Safe batch, or a Safe changing itself, the server is asked for that Safe's code by its address. Ordinary sign-in text goes straight through.

Several transactions in one request are run in order. If a later one fails, what the earlier ones do is still shown.

CAS20 tokens, which BNB Chain runs itself since December 2026, are covered: sending, approving, permits, pauses, and an issuer's allow and block lists. Methods only an issuer uses, such as minting, and a few other calls built into the chain are shown as not checked.

To compare those rules with a real node, run `node scripts/live-cas20.js` and `node scripts/live-cas20-rules.js`. Both only read.

To try it without money, open `/try.html` on the site with an empty wallet. Other networks pass straight through. It protects against a transaction you did not understand, not against a site that deliberately works around it.

## Speed and data

Opening a private route and connecting through it usually takes 25 to 40 seconds, and a minute or more when a route turns out to be dead, about one time in six on a good line and more often on a poor one. To help, it starts early: when a site connects to your wallet, on your first click on a page where you are already connected, or when you first touch the form on the website. Later checks reuse it.

The code of popular contracts ships with Readback, since deployed code cannot change, and likely reads are asked for together. Balances and prices always come from the chain. The first try uses one of 70 Nym exits that passed a public health check; after that Nym picks. Run `node scripts/known.js` to rebuild the contract list.

Nym sends a steady stream of traffic to hide you, about 215 KB a second in our measurement. A route nobody uses for 3 minutes is closed.

## How it works

1. The transaction runs locally in an EVM.
2. When it touches chain data it does not have, that is noted. All missing data is fetched in one batch, and it runs again.
3. When nothing is missing, your balances and permissions before and after are compared. The event log alone is not believed, because a token can write anything there.

## What it does not do

- It does not hide which contracts and storage slots are read. A token keeps your balance in a slot worked out from your address, so a server that already suspects you could test for it.
- It does not check your BNB balance, because asking would name you. The network fee is not included.
- It does not promise the future. The answer is for the latest block.
- It cannot check contract creation, or contracts that behave differently once a transaction is real.

## Checks

- `npm test`: offline tests, including one that fails if the call or your address ever reaches the server.
- `node test-ext/run.js` and `node test-ext/run.js signatures`: load the extension in a throwaway Edge profile with a stand-in wallet, over the real Nym network.
- `node test-ext/run.js trypage`: the same for the test page. Run `npx vite build` first.
- `node scripts/live-safe.js`: runs approvals against real Safes on BNB Chain.
- `node scripts/live-bundle.js`: runs a real approve-then-sell bundle in the right and wrong order.
- `npm run live`: runs a whole live block and compares each outcome with a real node.
- `node scripts/routing-report.js`: measures [ROUTING-REPORT.md](ROUTING-REPORT.md).

The page's security policy names no BNB Chain server, so the browser refuses a direct call.
