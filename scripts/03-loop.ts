// Way one: one transfer() per wallet.
// Every hash goes into out/loop-state.json the moment the node accepts it,
// so a restart can check receipts first and never pay a wallet twice.
import type { Address, Hex } from 'viem'
import {
  account, publicClient, walletClient, loadDeployment, loopRecipients,
  readJson, writeJson, AMOUNT, tbnb, gwei, num, txUrl,
} from '../src/config.js'

type Entry = { to: Address; hash?: Hex; status?: 'success' | 'reverted' | 'already-paid'; gasUsed?: string; fee?: string }
type Run = { startedAt: number; endedAt?: number; sent: number; stoppedEarly?: boolean }
type LoopState = { token: Address; entries: Entry[]; runs: Run[]; gasPrice?: string }

const STOP_AFTER = process.env.STOP_AFTER ? Number(process.env.STOP_AFTER) : undefined
const STATE = 'loop-state.json'

const { token, tokenAbi } = loadDeployment()
const recipients = loopRecipients()

const saved = readJson<LoopState>(STATE)
const state: LoopState = saved ?? { token, entries: recipients.map((to) => ({ to })), runs: [] }
const save = () => writeJson(STATE, state)
const run: Run = { startedAt: Date.now(), sent: 0 }

async function record(i: number) {
  const e = state.entries[i]
  const r = await publicClient.waitForTransactionReceipt({ hash: e.hash!, timeout: 60_000 })
  e.status = r.status
  e.gasUsed = r.gasUsed.toString()
  e.fee = (r.gasUsed * r.effectiveGasPrice).toString()
  state.gasPrice = r.effectiveGasPrice.toString()
}

// 1. Resume: settle what an earlier run left behind.
if (saved) {
  console.log('found out/loop-state.json, checking the earlier run first')
  const pendingIdx = state.entries.flatMap((e, i) => (e.hash && !e.status ? [i] : []))
  await Promise.all(pendingIdx.map(record))
  console.log(`  ${pendingIdx.length} sent-but-unconfirmed hashes now have receipts`)

  for (const e of state.entries) {
    if (e.status === 'reverted') { delete e.hash; delete e.status } // retry these
  }
  // No hash recorded? Ask the token. Fresh wallets start at 0, so any balance means paid.
  const unhashed = state.entries.flatMap((e, i) => (e.hash || e.status ? [] : [i]))
  const balances = await Promise.all(unhashed.map((i) =>
    publicClient.readContract({ address: token, abi: tokenAbi, functionName: 'balanceOf', args: [state.entries[i].to] }) as Promise<bigint>))
  unhashed.forEach((i, k) => { if (balances[k] > 0n) state.entries[i].status = 'already-paid' })
  save()
}

const todo = state.entries.flatMap((e, i) => (e.hash || e.status ? [] : [i]))
if (todo.length === 0) console.log('nothing left to send')
else {
  state.runs.push(run)
  const nonce = await publicClient.getTransactionCount({ address: account.address, blockTag: 'pending' })
  console.log(`${saved ? 'resuming' : 'starting'} at index ${todo[0]}, ${todo.length} transfers to send, pending nonce ${nonce}`)
}

// 2. Send. The nonce manager gives each transaction the next nonce locally,
// so we do not wait for a receipt before sending the next one.
for (const i of todo) {
  const e = state.entries[i]
  const { request } = await publicClient.simulateContract({
    account, address: token, abi: tokenAbi, functionName: 'transfer', args: [e.to, AMOUNT],
  })
  e.hash = await walletClient.writeContract(request)
  save() // the hash is on disk before we wait for anything
  run.sent++
  if (i < 3 || i % 20 === 0) console.log(`  #${String(i).padStart(3, '0')} ${e.to} ${e.hash}`)

  if (STOP_AFTER && run.sent >= STOP_AFTER) {
    run.stoppedEarly = true
    run.endedAt = Date.now()
    save()
    console.log(`STOP_AFTER=${STOP_AFTER}: exiting now with ${run.sent} transfers sent, receipts not checked`)
    process.exit(0)
  }
}

// 3. Wait for every receipt of this run.
await Promise.all(todo.map(record))
run.endedAt = Date.now()
save()

// 4. Summary over the whole list (all runs).
const paid = state.entries.filter((e) => e.status === 'success' && e.gasUsed)
const gas = paid.map((e) => BigInt(e.gasUsed!))
const totalGas = gas.reduce((a, b) => a + b, 0n)
const totalFee = paid.reduce((a, e) => a + BigInt(e.fee!), 0n)
const wall = state.runs.reduce((a, r) => a + ((r.endedAt ?? Date.now()) - r.startedAt), 0)

console.log('---')
console.log('recipients          ', state.entries.length)
console.log('confirmed transfers ', paid.length, `(reverted: ${state.entries.filter((e) => e.status === 'reverted').length}, already paid: ${state.entries.filter((e) => e.status === 'already-paid').length})`)
console.log('runs                ', state.runs.length, state.runs.map((r) => `${r.sent} sent${r.stoppedEarly ? ' (stopped)' : ''}`).join(', '))
console.log('gas per transfer    ', `min ${num(gas.reduce((a, b) => (b < a ? b : a)))}, avg ${num(totalGas / BigInt(gas.length))}, max ${num(gas.reduce((a, b) => (b > a ? b : a)))}`)
console.log('total gas           ', num(totalGas))
console.log('gas price paid      ', gwei(BigInt(state.gasPrice!)))
console.log('total fee           ', tbnb(totalFee))
console.log('wall time (all runs)', `${(wall / 1000).toFixed(1)} s`)
console.log('example tx          ', txUrl(paid[0].hash!))
