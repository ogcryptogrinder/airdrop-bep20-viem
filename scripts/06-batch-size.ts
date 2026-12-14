// How many recipients fit in one multisend on BSC?
// Measure the fixed cost and the cost per extra recipient with estimateGas,
// divide the 2^24 per-transaction cap, then try a batch that is too big.
import { encodeFunctionData, type Address } from 'viem'
import { generatePrivateKey, privateKeyToAddress } from 'viem/accounts'
import {
  account, publicClient, walletClient, loadDeployment, readJson, writeJson,
  AMOUNT, TX_GAS_CAP, num,
} from '../src/config.js'
import { setAllowance } from '../src/allowance.js'

const { token, multisend, multisendAbi } = loadDeployment()
const fresh = (n: number): Address[] => Array.from({ length: n }, () => privateKeyToAddress(generatePrivateKey()))
const sendArgs = (to: Address[]) => [token, to, to.map(() => AMOUNT)] as const
const estimate = (to: Address[]) =>
  publicClient.estimateContractGas({ account, address: multisend, abi: multisendAbi, functionName: 'send', args: sendArgs(to) })

// The node's own words (viem keeps them in `details`).
const short = (e: unknown) => {
  const err = e as { shortMessage?: string; details?: string; message?: string }
  return err.details || String(err.shortMessage ?? err.message).split('\n')[0]
}

// 1. Fixed cost and cost per extra fresh recipient.
//    The contract checks allowance and balance first, so estimates need a real allowance.
await setAllowance(AMOUNT * 101n)
const [g1, g101] = await Promise.all([estimate(fresh(1)), estimate(fresh(101))])
const perRecipient = (g101 - g1) / 100n
const fixed = g1 - perRecipient
const maxBatch = (TX_GAS_CAP - fixed) / perRecipient
const chosen = (maxBatch * 80n) / 100n / 50n * 50n // 80% of the max, rounded down to 50

const ms = readJson<{ batchSize: number; batches: { gasUsed?: string }[] }>('multisend-state.json')
console.log('per-tx gas cap (BEP-652)   ', num(TX_GAS_CAP))
console.log('estimate, 1 recipient      ', num(g1))
console.log('estimate, 101 recipients   ', num(g101))
console.log('per extra fresh recipient  ', num(perRecipient))
if (ms?.batches[0]?.gasUsed) console.log(`receipt, ${ms.batchSize} recipients     `, num(BigInt(ms.batches[0].gasUsed)), '(batch 1 of 05-multisend)')
console.log('max fresh recipients per tx', num(maxBatch))
console.log('batch size with headroom   ', num(chosen), '(80% of max, rounded down)')

// 2. A batch that is too big (100 over the max). Approve it in full, so the contract's own
//    allowance check passes and the only thing left to fail is gas.
//    eth_call (simulateContract) runs under the node's own call gas limit,
//    not the 2^24 transaction cap, so a passing simulation proves nothing here.
const OVERSIZE = Number(maxBatch) + 100
await setAllowance(AMOUNT * BigInt(OVERSIZE))
const big = fresh(OVERSIZE)
try {
  console.log(`estimate, ${maxBatch} recipients    `, num(await estimate(fresh(Number(maxBatch)))), '(the max still fits)')
} catch (e) {
  console.log(`estimate, ${maxBatch} recipients     failed:`, short(e))
}
console.log(`--- oversized batch: ${OVERSIZE} recipients`)
try {
  await publicClient.simulateContract({ account, address: multisend, abi: multisendAbi, functionName: 'send', args: sendArgs(big) })
  console.log('simulateContract  passed (eth_call is not held to the tx cap)')
} catch (e) {
  console.log('simulateContract  failed:', short(e))
}
try {
  const g = await estimate(big)
  console.log('estimateGas       ', num(g))
} catch (e) {
  console.log('estimateGas       failed:', short(e))
}
// Send it anyway with a gas limit one above the cap. The node should refuse it before it is mined.
try {
  const hash = await walletClient.sendTransaction({
    to: multisend,
    data: encodeFunctionData({ abi: multisendAbi, functionName: 'send', args: sendArgs(big) }),
    gas: TX_GAS_CAP + 1n,
  })
  console.log('sendTransaction   accepted?!', hash)
} catch (e) {
  console.log('sendTransaction   rejected:', short(e))
  // The nonce manager already counted that nonce. Hand it back, or the next tx leaves a gap.
  account.nonceManager?.reset({ address: account.address, chainId: await publicClient.getChainId() })
}

// Clean up: no allowance left open.
await setAllowance(0n)
writeJson('batch-size.json', { cap: TX_GAS_CAP, g1, g101, perRecipient, fixed, maxBatch, chosen, oversize: OVERSIZE })
