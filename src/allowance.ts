// Set the multisend's allowance to an exact amount and print it before and after.
// approve() overwrites the old value, so each script sets exactly what it needs.
import { formatUnits, type Hex } from 'viem'
import { account, publicClient, walletClient, loadDeployment, num, txUrl } from './config.js'

export const adt = (v: bigint) => `${formatUnits(v, 18)} ADT`

export async function readAllowance(blockNumber?: bigint): Promise<bigint> {
  const { token, multisend, tokenAbi } = loadDeployment()
  return (await publicClient.readContract({
    address: token, abi: tokenAbi, functionName: 'allowance', args: [account.address, multisend], blockNumber,
  })) as bigint
}

// The public RPC is load balanced and a "latest" read can come from a node a block behind,
// so within one script we trust the value we last confirmed instead of re-reading it.
let lastConfirmed: bigint | undefined

export async function setAllowance(amount: bigint) {
  const { token, multisend, tokenAbi } = loadDeployment()
  const before = lastConfirmed ?? (await readAllowance())

  const { request } = await publicClient.simulateContract({
    account, address: token, abi: tokenAbi, functionName: 'approve', args: [multisend, amount],
  })
  const hash: Hex = await walletClient.writeContract(request)
  const r = await publicClient.waitForTransactionReceipt({ hash })
  const after = await readAllowance(r.blockNumber) // read at the receipt's block, not a lagging node
  lastConfirmed = after

  console.log(`approve   ${adt(before)} -> ${adt(after)}  gas used ${num(r.gasUsed)}  ${txUrl(hash)}`)
  return { hash, gasUsed: r.gasUsed, fee: r.gasUsed * r.effectiveGasPrice }
}
