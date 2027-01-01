# Routing report

Made by `node scripts/routing-report.js` on 2027-01-01T13:57:45.100Z. Result: **pass**

## 1. Outbound connections

| When | Opened by this process |
|---|---|
| Opening the tunnel | validator.nymtech.net:443 (4), nym-exit.latvia.turquoiselab.io:9001 (2) |
| Running checks | none |

These are Nym's own directory and entry gateway. Everything for BNB Chain travels inside them to bsc-rpc.publicnode.com.

## 2. Source address

| Route | Address the server saw |
|---|---|
| Direct | This machine's own address (left out on purpose) |
| Through Nym | 128.127.180.203, different |

## 3. Leak check

- Direct sockets to bsc-rpc.publicnode.com or the address checker during private checks: **0**
- Control: the same recorder did see the direct calls made before the tunnel opened
- In the browser, the page's Content Security Policy lists no BNB Chain server, so a direct call is refused by the browser
- If the tunnel fails the check fails. There is no direct fallback (see the test "no fallback when the private route fails")

## 4. Time

Tunnel setup: 30.2 s. Routes tried: 2. One run each.

| Check | Requests | Direct | Through Nym |
|---|---|---|---|
| Swap BNB for USDT | 2 | 1.3 s | 12.2 s |
| Approve a spender | 2 | 0.4 s | 5.4 s |
| Swap that expired | 2 | 0.4 s | 3.0 s |

## What stays visible

The server sees which contracts and storage slots are read. It does not get the call, the amount or the IP address. Nym's entry gateway sees your IP address, but not where the traffic goes.
