// What happens when the allowance is short of a batch total?
// simulateContract throws a decoded error and nothing is sent.
import { BaseError, ContractFunctionRevertedError, type Address } from 'viem'
import { account, publicClient, loadDeployment, multisendRecipients, AMOUNT } from '../src/config.js'
import { adt, setAllowance } from '../src/allowance.js'

const { token, tokenAbi, multisend, multisendAbi } = loadDeployment()
const to: Address[] = multisendRecipients().slice(0, 100)
const total = AMOUNT * BigInt(to.length)

// Approve 99 recipients' worth for a batch of 100.
await setAllowance(total - AMOUNT)

const describe = (e: unknown) => {
  const revert = e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError) : null
  if (revert instanceof ContractFunctionRevertedError && revert.data) {
    const args = (revert.data.args ?? []).map((a) => (typeof a === 'bigint' && a > 10n ** 15n ? adt(a) : String(a)))
    return `${revert.data.errorName}(${args.join(', ')})`
  }
  return (e as Error).message.split('\n')[0]
}

const nonceBefore = await publicClient.getTransactionCount({ address: account.address })
const balanceBefore = await publicClient.getBalance({ address: account.address })

// 1. Through the multisend: its own check fires before the loop.
try {
  await publicClient.simulateContract({
    account, address: multisend, abi: multisendAbi, functionName: 'send', args: [token, to, to.map(() => AMOUNT)],
  })
  console.log('multisend simulation passed (unexpected)')
} catch (e) {
  console.log('multisend reverts with   ', describe(e))
}

// 2. Without that check, the token itself refuses (ERC-6093 error from OpenZeppelin 5).
//    Simulated as the multisend contract calling transferFrom for the whole total.
try {
  await publicClient.simulateContract({
    account: multisend, address: token, abi: tokenAbi, functionName: 'transferFrom', args: [account.address, to[0], total],
  })
  console.log('token simulation passed (unexpected)')
} catch (e) {
  console.log('token transferFrom gives ', describe(e))
}

const nonceAfter = await publicClient.getTransactionCount({ address: account.address })
const balanceAfter = await publicClient.getBalance({ address: account.address })
console.log(`nothing sent: nonce ${nonceBefore} -> ${nonceAfter}, tBNB balance unchanged: ${balanceBefore === balanceAfter}`)

// Clean up: no allowance left open.
await setAllowance(0n)
