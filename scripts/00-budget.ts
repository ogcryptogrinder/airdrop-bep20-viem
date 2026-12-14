// Check the wallet, the gas price and a rough cost before sending anything.
import { account, publicClient, readJson, writeJson, tbnb, gwei, num, LOOP_COUNT as LOOP, MULTISEND_COUNT as MULTI } from '../src/config.js'

const LOOP_COUNT = BigInt(LOOP)
const MULTISEND_COUNT = BigInt(MULTI)
const RESERVE = 50_000_000_000_000_000n // keep 0.05 tBNB in the wallet

// Planning guesses only. The real numbers come from receipts later.
const GUESS = {
  deploy: 2_000_000n,
  loopTransfer: 52_000n,
  approve: 47_000n,
  multisendPerRecipient: 30_000n,
  extras: 3_000_000n, // second pass, short-allowance demo, allowance resets
}

const [chainId, balance, gasPrice] = await Promise.all([
  publicClient.getChainId(),
  publicClient.getBalance({ address: account.address }),
  publicClient.getGasPrice(),
])

const plannedGas =
  GUESS.deploy +
  GUESS.loopTransfer * LOOP_COUNT +
  GUESS.approve * 2n +
  GUESS.multisendPerRecipient * MULTISEND_COUNT +
  GUESS.extras
const plannedCost = plannedGas * gasPrice

console.log('chain id        ', chainId)
console.log('wallet          ', account.address)
console.log('balance         ', tbnb(balance))
console.log('gas price       ', gwei(gasPrice))
console.log('plan            ', `${LOOP_COUNT} loop transfers + ${MULTISEND_COUNT} multisend recipients`)
console.log('planned gas     ', num(plannedGas), '(rough guess)')
console.log('planned cost    ', tbnb(plannedCost))
console.log('left after run  ', tbnb(balance - plannedCost))
console.log(balance - plannedCost >= RESERVE ? 'OK: reserve of 0.05 tBNB stays' : 'TOO MUCH: lower LOOP_COUNT or MULTISEND_COUNT')

// Remember the starting balance once, for the final report.
if (!readJson('budget.json')) writeJson('budget.json', { startBalance: balance, gasPrice, at: new Date().toISOString() })
