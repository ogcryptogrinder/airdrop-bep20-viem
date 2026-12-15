# airdrop-bep20-viem

TypeScript scripts with [viem](https://viem.sh) that airdrop a BEP20 token to many wallets on BSC testnet (chain id 97), two ways, and measure both from real receipts. They deploy a plain OpenZeppelin test token and a small multisend contract, then pay fresh wallets with one `transfer()` per wallet, and again through the multisend in batches after one exact approve. They also work out how many recipients fit in one transaction under BSC's per-transaction gas cap of 16,777,216 (BEP-652), compare fresh wallets with existing holders, and show what a short allowance looks like.

Testnet only. Every script talks to BSC testnet and nothing here touches mainnet. Use a throwaway wallet, never one that holds real funds.

Step-by-step tutorial: [Airdropping a BEP20 token with viem: one transfer per wallet vs a multisend, measured](https://dev.to/sankettt/airdropping-a-bep20-token-with-viem-one-transfer-per-wallet-vs-a-multisend-measured-4h6j) (dev.to)

## What it handles

- **Nonces for a burst of sends.** The account uses viem's `nonceManager`, so the loop sends every transfer without waiting for the previous receipt and never reuses a nonce.
- **Stop and resume without paying anyone twice.** Each hash is written to `out/` the moment the node accepts it. On restart the script fetches receipts for unconfirmed hashes, retries reverted ones, checks `balanceOf` for entries with no hash, and continues from the pending nonce. `STOP_AFTER=40` stops the loop on purpose to show it.
- **An exact approve.** The multisend is approved for the list total, not max uint256, and the helper reads the allowance at the receipt's block (the public RPC is load balanced and a `latest` read can lag a block).
- **A multisend that fails early.** `contracts/MultiSend.sol` checks lengths, allowance and balance before the loop and reverts with named errors, then sends with SafeERC20. Every batch is simulated before it is sent.
- **Batch size from the real cap.** `06-batch-size` measures the fixed cost and the cost per extra recipient with `estimateGas`, divides the 2^24 cap, then tries a batch 100 over the max to show which call reports the cap (only the send does).
- **Gas from receipts.** Every gas and fee number comes from `gasUsed` and `effectiveGasPrice` on the receipts; `09-report` puts the loop and the multisend side by side.

## Requirements

- Node.js 20.12 or newer (tested on Node 24.22.3). The scripts load `.env` with `process.loadEnvFile`, added in 20.12.
- npm
- A throwaway BSC testnet wallet with a little tBNB. The full run (600 recipients) used about 0.0022 tBNB at 0.1 gwei. Get tBNB from the official faucet: https://www.bnbchain.org/en/testnet-faucet

## Install

```bash
npm install
cp .env.example .env
```

npm 11 may warn that esbuild's install script is not covered by `allowScripts`. The scripts run fine without it.

Fill in ONE of these in `.env`:

- `PRIVATE_KEY=` a throwaway testnet key (0x-prefixed), or
- `BSC_TESTNET_WALLET_FILE=` a path to a JSON file `{ "address": "0x...", "privateKey": "0x..." }`

The scripts only ever print the address, never the key. `.env` and `wallet*.json` are in `.gitignore`.

## Run

Run the scripts in order. Each one writes its results to `out/` (gitignored), and later scripts read them. Delete `out/` to start over with a new deployment.

| Command | What it does |
|---|---|
| `npm run budget` | Balance, gas price and a rough cost for the planned counts |
| `npm run deploy` | Compiles and deploys `TestToken` and `MultiSend` |
| `npm run recipients` | Makes 600 throwaway addresses: 100 for the loop, 500 for the multisend |
| `STOP_AFTER=40 npm run loop` | Sends one transfer per wallet and exits after 40 sends, on purpose |
| `npm run loop` | Run it again: settles the 40 from receipts, then sends the other 60 |
| `npm run approve` | Approves the multisend for exactly 500 x 100 ADT |
| `npm run multisend` | Sends to the 500 wallets in batches of 100 |
| `npm run batch-size` | Measures gas per extra recipient, divides the cap, tries a batch that is too big |
| `npm run second-pass` | Sends again to wallets that already hold the token, both ways |
| `npm run short-allowance` | Approves 99 recipients' worth for a batch of 100 and shows the decoded errors |
| `npm run report` | Prints the loop vs multisend table |

`npm run typecheck` runs `tsc --noEmit`.

On PowerShell, set the variable first: `$env:STOP_AFTER=40; npm run loop`, then `Remove-Item Env:STOP_AFTER` before the second run.

### A small run first

The counts are environment variables, so you can try the whole flow on a few wallets before the full 600. Keep the same values for every script in one run, since several scripts read them:

| Variable | Default | Used by |
|---|---|---|
| `COUNT` | 600 | `recipients`: how many addresses to make |
| `LOOP_COUNT` | 100 | the first N addresses go to the loop (keep it at 5 or more for `second-pass`) |
| `MULTISEND_COUNT` | 500 | the next N go to the multisend |
| `BATCH_SIZE` | 100 | `multisend`: recipients per transaction |
| `STOP_AFTER` | none | `loop`: exit after N sends |

```bash
export COUNT=10 LOOP_COUNT=5 MULTISEND_COUNT=5 BATCH_SIZE=3
npm run budget && npm run deploy && npm run recipients
STOP_AFTER=2 npm run loop
npm run loop
npm run approve && npm run multisend
npm run batch-size && npm run second-pass && npm run short-allowance && npm run report
```

That run cost 0.00018 tBNB on 14 December 2026. With few recipients per batch, the multisend's fixed cost weighs more, so its gas per recipient is higher than in the full run.

## Sample output

`npm run report` after the full run (BSC testnet, 14 December 2026, 100 loop recipients and 500 multisend recipients, gas price 0.1 gwei):

```text
metric                               loop                 multisend
recipients                           100                  500
gas per recipient (fresh)            51,623               27,880
gas per recipient (existing holder)  34,525               10,742
transactions sent                    100                  5 + 1 approve
approve needed                       no                   yes, 46,390 gas
total fee (incl. approve)            0.0005162356 tBNB    0.0013986691 tBNB
fee per recipient                    0.000005162356 tBNB  0.0000027973382 tBNB
wall time                            61.1 s               29.8 s
---
gas price paid (testnet)   0.1 gwei
max fresh batch / chosen   603 / 450
same gas at 0.05 gwei, 500 recipients (calculation):
  loop      0.001290589 BNB
  multisend 0.00069933455 BNB (incl. approve)
wallet spent on the whole run 0.0021734148 tBNB
```

The loop column is for 100 wallets and the multisend column for 500, so compare per recipient. The two mainnet lines are arithmetic (the measured gas at 0.05 gwei), not a mainnet run.

The oversized batch in `npm run batch-size` (same run):

```text
estimate, 603 recipients     16,777,216 (the max still fits)
--- oversized batch: 703 recipients
simulateContract  passed (eth_call is not held to the tx cap)
estimateGas       failed: execution reverted: 0x
sendTransaction   rejected: transaction gas limit too high (cap: 16777216, tx: 16777217)
```

A passing `simulateContract` does not prove a batch can be sent: `eth_call` is not held to the transaction gas cap. Only the send names the cap. The node refuses it before mining, so no fee is paid, and the script resets the nonce manager so the next transaction leaves no gap.

## RPC and config

- `BSC_TESTNET_RPC`: optional. Default `https://bsc-testnet-dataseed.bnbchain.org`, BNB Chain's official testnet endpoint. viem's built-in `bscTestnet` chain points at an older endpoint that is not on BNB Chain's current list, so the clients pass the RPC explicitly.
- `PRIVATE_KEY` or `BSC_TESTNET_WALLET_FILE`: one of them is required (see Install).

See `.env.example`. Never commit a real RPC URL that contains an API key.

## Layout

```text
contracts/TestToken.sol   plain OpenZeppelin ERC20, whole supply to the deployer
contracts/MultiSend.sol   length check, total, allowance and balance check, SafeERC20 loop
src/config.ts             chain, RPC, account with nonce manager, clients, out/ helpers
src/compile.ts            solc standard JSON with an OpenZeppelin import resolver
src/allowance.ts          set an exact allowance, print before and after
scripts/00..09            one script per step, see the table above
```

## Versions

Pinned exactly in `package.json`: `viem` 2.58.13, `solc` 0.8.39, `@openzeppelin/contracts` 5.6.1, `tsx` 4.23.16, `typescript` 7.0.2, `@types/node` 24.10.1.

`solc` is pinned to 0.8.39 on purpose: `npm i solc` now installs 0.9.0, which does not satisfy OpenZeppelin 5's `pragma solidity ^0.8.20`. `npm audit` reports the `tmp` package under `solc`; solc-js only uses it in its SMT solver helper, which these scripts never call.

## About

Built by Sanket, founder of [Tokenry](https://tokenry.tools), no-code tools to create, launch and manage tokens on Solana and EVM chains.

## License

MIT
