// Way two: one multisend transaction per batch.
// Same resume rules as the loop: hash on disk first, receipts on restart.
import type { Address, Hex } from 'viem'
import {
  account, publicClient, walletClient, loadDeployment, multisendRecipients,
  readJson, writeJson, AMOUNT, tbnb, gwei, num, txUrl,
} from '../src/config.js'

type Batch = { from: number; to: number; hash?: Hex; status?: 'success' | 'reverted' | 'already-paid'; gasUsed?: string; fee?: string }
type Run = { startedAt: number; endedAt?: number }
type State = { batchSize: number; batches: Batch[]; runs: Run[]; gasPrice?: string }

const BATCH_SIZE = Number(process.env.BATCH_SIZE ?? 100)
const STATE = 'multisend-state.json'

const { token, tokenAbi, multisend, multisendAbi } = loadDeployment()
const recipients = multisendRecipients()

const saved = readJson<State>(STATE)
const state: State = saved ?? {
  batchSize: BATCH_SIZE,
  batches: Array.from({ length: Math.ceil(recipients.length / BATCH_SIZE) }, (_, b) => ({
    from: b * BATCH_SIZE, to: Math.min((b + 1) * BATCH_SIZE, recipients.length),
  })),
  runs: [],
}
const save = () => writeJson(STATE, state)

async function record(b: Batch) {
  const r = await publicClient.waitForTransactionReceipt({ hash: b.hash!, timeout: 60_000 })
  b.status = r.status
  b.gasUsed = r.gasUsed.toString()
  b.fee = (r.gasUsed * r.effectiveGasPrice).toString()
  state.gasPrice = r.effectiveGasPrice.toString()
}

// Resume: receipts for recorded hashes, then a balance check for the rest.
// One multisend tx is all or nothing, so the first recipient of a batch tells us.
if (saved) {
  await Promise.all(state.batches.filter((b) => b.hash && !b.status).map(record))
  for (const b of state.batches) {
    if (b.status === 'reverted') { delete b.hash; delete b.status }
    if (!b.hash && !b.status) {
      const bal = (await publicClient.readContract({
        address: token, abi: tokenAbi, functionName: 'balanceOf', args: [recipients[b.from]],
      })) as bigint
      if (bal > 0n) b.status = 'already-paid'
    }
  }
  save()
}

const todo = state.batches.filter((b) => !b.hash && !b.status)
if (todo.length) {
  state.runs.push({ startedAt: Date.now() })
  console.log(`${todo.length} batches of up to ${state.batchSize} to send, ${recipients.length} recipients in total`)
}

for (const b of todo) {
  const to: Address[] = recipients.slice(b.from, b.to)
  const amounts = to.map(() => AMOUNT)

  // simulate first: a revert shows up here and nothing is sent
  const { request } = await publicClient.simulateContract({
    account, address: multisend, abi: multisendAbi, functionName: 'send', args: [token, to, amounts],
  })
  b.hash = await walletClient.writeContract(request)
  save()
  await record(b)
  save()
  const perRecipient = BigInt(b.gasUsed!) / BigInt(to.length)
  console.log(`batch ${b.from}-${b.to - 1}  ${b.status}  gas used ${num(BigInt(b.gasUsed!))}  per recipient ${num(perRecipient)}  ${txUrl(b.hash)}`)
}
if (state.runs.length) state.runs[state.runs.length - 1].endedAt = Date.now()
save()

const done = state.batches.filter((b) => b.status === 'success')
const paid = done.reduce((a, b) => a + (b.to - b.from), 0)
const totalGas = done.reduce((a, b) => a + BigInt(b.gasUsed!), 0n)
const totalFee = done.reduce((a, b) => a + BigInt(b.fee!), 0n)
const wall = state.runs.reduce((a, r) => a + ((r.endedAt ?? Date.now()) - r.startedAt), 0)
console.log('---')
console.log('recipients paid       ', paid)
console.log('multisend transactions', done.length)
console.log('total gas             ', num(totalGas))
console.log('gas per recipient     ', num(totalGas / BigInt(paid)), '(average, fresh wallets)')
console.log('gas price paid        ', gwei(BigInt(state.gasPrice!)))
console.log('total fee             ', tbnb(totalFee))
console.log('wall time             ', `${(wall / 1000).toFixed(1)} s`)
