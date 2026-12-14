// Put the measured numbers side by side. Everything here comes from receipts in out/.
import { formatEther, parseGwei } from 'viem'
import { account, publicClient, readJson, tbnb, gwei, num } from '../src/config.js'

type Loop = { entries: { status?: string; gasUsed?: string; fee?: string }[]; runs: { startedAt: number; endedAt?: number }[]; gasPrice: string }
type Multi = { batchSize: number; batches: { from: number; to: number; status?: string; gasUsed?: string; fee?: string }[]; runs: { startedAt: number; endedAt?: number }[]; gasPrice: string }

const loop = readJson<Loop>('loop-state.json')
const ms = readJson<Multi>('multisend-state.json')
const approve = readJson<{ gasUsed: string; fee: string }>('approve.json')
const second = readJson<{ multisend: { perRecipient: string }; loop: { perRecipient: string } }>('second-pass.json')
const size = readJson<{ maxBatch: string; chosen: string }>('batch-size.json')
const budget = readJson<{ startBalance: string }>('budget.json')
if (!loop || !ms || !approve || !second || !size || !budget) throw new Error('Run scripts 00 to 08 first')

const wall = (runs: { startedAt: number; endedAt?: number }[]) => runs.reduce((a, r) => a + (r.endedAt! - r.startedAt), 0) / 1000

const lPaid = loop.entries.filter((e) => e.status === 'success')
const lGas = lPaid.reduce((a, e) => a + BigInt(e.gasUsed!), 0n)
const lFee = lPaid.reduce((a, e) => a + BigInt(e.fee!), 0n)

const mDone = ms.batches.filter((b) => b.status === 'success')
const mCount = mDone.reduce((a, b) => a + (b.to - b.from), 0)
const mGas = mDone.reduce((a, b) => a + BigInt(b.gasUsed!), 0n)
const mFee = mDone.reduce((a, b) => a + BigInt(b.fee!), 0n) + BigInt(approve.fee)

const rows: [string, string, string][] = [
  ['recipients', `${lPaid.length}`, `${mCount}`],
  ['gas per recipient (fresh)', num(lGas / BigInt(lPaid.length)), num(mGas / BigInt(mCount))],
  ['gas per recipient (existing holder)', num(BigInt(second.loop.perRecipient)), num(BigInt(second.multisend.perRecipient))],
  ['transactions sent', `${lPaid.length}`, `${mDone.length} + 1 approve`],
  ['approve needed', 'no', `yes, ${num(BigInt(approve.gasUsed))} gas`],
  ['total fee (incl. approve)', tbnb(lFee), tbnb(mFee)],
  ['fee per recipient', tbnb(lFee / BigInt(lPaid.length)), tbnb(mFee / BigInt(mCount))],
  ['wall time', `${wall(loop.runs).toFixed(1)} s`, `${wall(ms.runs).toFixed(1)} s`],
]
const w0 = Math.max(...rows.map((r) => r[0].length)), w1 = Math.max(...rows.map((r) => r[1].length), 4)
console.log(`${'metric'.padEnd(w0)}  ${'loop'.padEnd(w1)}  multisend`)
for (const [a, b, c] of rows) console.log(`${a.padEnd(w0)}  ${b.padEnd(w1)}  ${c}`)

console.log('---')
console.log('gas price paid (testnet)  ', gwei(BigInt(ms.gasPrice)))
console.log('max fresh batch / chosen  ', `${num(BigInt(size.maxBatch))} / ${num(BigInt(size.chosen))}`)

// Arithmetic only, not a mainnet run: the same gas at 0.05 gwei.
const mainnet = parseGwei('0.05')
const per500 = (g: bigint, n: number) => (g * 500n) / BigInt(n)
console.log('same gas at 0.05 gwei, 500 recipients (calculation):')
console.log('  loop     ', `${formatEther(per500(lGas, lPaid.length) * mainnet)} BNB`)
console.log('  multisend', `${formatEther((per500(mGas, mCount) + BigInt(approve.gasUsed)) * mainnet)} BNB (incl. approve)`)

const now = await publicClient.getBalance({ address: account.address })
console.log('wallet spent on the whole run', tbnb(BigInt(budget.startBalance) - now))
