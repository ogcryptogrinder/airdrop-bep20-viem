// Send again to wallets that already hold the token, both ways, and compare the gas.
// A first transfer writes a balance slot from zero to non-zero (the expensive case);
// a second one only changes an existing value.
import type { Address } from 'viem'
import {
  account, publicClient, walletClient, loadDeployment, loopRecipients, multisendRecipients,
  readJson, writeJson, AMOUNT, num, txUrl,
} from '../src/config.js'
import { setAllowance } from '../src/allowance.js'

const { token, tokenAbi, multisend, multisendAbi } = loadDeployment()
const ms = readJson<{ batchSize: number; batches: { from: number; to: number; gasUsed?: string }[] }>('multisend-state.json')
const loop = readJson<{ entries: { gasUsed?: string }[] }>('loop-state.json')
if (!ms || !loop) throw new Error('Run 03-loop and 05-multisend first')

// Multisend: the same recipients as batch 1, who now hold 100 ADT each.
const first = ms.batches[0]
const to: Address[] = multisendRecipients().slice(first.from, first.to)
await setAllowance(AMOUNT * BigInt(to.length)) // re-approve the exact total for this pass

const { request } = await publicClient.simulateContract({
  account, address: multisend, abi: multisendAbi, functionName: 'send', args: [token, to, to.map(() => AMOUNT)],
})
const hash = await walletClient.writeContract(request)
const r = await publicClient.waitForTransactionReceipt({ hash })
const freshBatch = BigInt(first.gasUsed!)
console.log(`multisend, ${to.length} existing holders  gas used ${num(r.gasUsed)}  ${txUrl(hash)}`)
console.log(`  per recipient: existing ${num(r.gasUsed / BigInt(to.length))}  vs fresh ${num(freshBatch / BigInt(to.length))} (batch 1)`)

// Loop: 5 plain transfers to wallets the loop already paid.
const loopTo = loopRecipients().slice(0, 5)
const loopGas: bigint[] = []
for (const addr of loopTo) {
  const sim = await publicClient.simulateContract({ account, address: token, abi: tokenAbi, functionName: 'transfer', args: [addr, AMOUNT] })
  const h = await walletClient.writeContract(sim.request)
  loopGas.push((await publicClient.waitForTransactionReceipt({ hash: h })).gasUsed)
}
const loopExisting = loopGas.reduce((a, b) => a + b, 0n) / BigInt(loopGas.length)
const loopFresh = loop.entries.slice(0, 5).reduce((a, e) => a + BigInt(e.gasUsed!), 0n) / 5n
console.log(`transfer, 5 existing holders  gas each ${loopGas.map(num).join(', ')}`)
console.log(`  per recipient: existing ${num(loopExisting)}  vs fresh ${num(loopFresh)} (same 5 wallets, first time)`)

writeJson('second-pass.json', {
  multisend: { hash, count: to.length, gasUsed: r.gasUsed, fee: r.gasUsed * r.effectiveGasPrice, perRecipient: r.gasUsed / BigInt(to.length) },
  loop: { gas: loopGas, perRecipient: loopExisting },
})
