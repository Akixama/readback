# Routing report

Made by `node scripts/routing-report.js` on 2027-01-01T13:57:45.100Z. Result: **pass**

## 1. Every flow

| Flow | Route | Why |
|---|---|---|
| Latest block, contract code, storage and balances, from bsc-rpc.publicnode.com | **Mixnet** | This is everything Readback asks BNB Chain, on the site and in the extension |
| The test question that proves a new route works | **Mixnet** | Same server, same route |
| Nym's directory, validator.nymtech.net | Clearnet | Nym needs its list of nodes before a route can exist. It is the same list for everyone, and no transaction data is in the request |
| Nym's entry gateway, a different one each time | Clearnet connection, encrypted contents | This is the door into the mixnet. It sees your IP address, but not what you ask or where it goes |
| The website's own files | Clearnet | A page has to load before it can open a route. A few files load later, such as the contract code list. They are the same for every visitor and say nothing about your transaction. The extension has no such flow, because its files are already on your device |
| Your wallet: its own lookups, and sending what you agree to | Clearnet, outside Readback | Readback passes your request on and does not replace your wallet. What you send becomes public on the chain anyway |

There is no other flow: no analytics, no fonts from elsewhere and no account.

## 2. Connections measured

| When | Opened by this process |
|---|---|
| Opening the tunnel | validator.nymtech.net:443 (4), nym-exit.latvia.turquoiselab.io:9001 (2) |
| Running checks | none |

These are Nym's own directory and entry gateway. Everything for BNB Chain travels inside them to bsc-rpc.publicnode.com.

## 3. Source address

| Route | Address the server saw |
|---|---|
| Direct | This machine's own address (left out on purpose) |
| Through Nym | 128.127.180.203, different |

## 4. Leak check

- Direct sockets to bsc-rpc.publicnode.com or the address checker during private checks: **0**
- Control: the same recorder did see the direct calls made before the tunnel opened
- In the browser, the page's Content Security Policy lists no BNB Chain server, so a direct call is refused by the browser
- If the tunnel fails the check fails. There is no direct fallback (see the test "no fallback when the private route fails")

## 5. Time

Tunnel setup: 30.2 s. Routes tried: 2. One run each.

| Check | Requests | Direct | Through Nym |
|---|---|---|---|
| Swap BNB for USDT | 2 | 1.3 s | 12.2 s |
| Approve a spender | 2 | 0.4 s | 5.4 s |
| Swap that expired | 2 | 0.4 s | 3.0 s |

## What stays visible

The server sees which contracts and storage slots are read. It does not get the call, the amount or the IP address. Nym's entry gateway sees your IP address, but not where the traffic goes.
