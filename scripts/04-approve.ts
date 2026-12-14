// Approve the multisend for the exact list total, not max uint256.
// An allowance stays open until it is spent or reset, so give it only what the airdrop needs.
import { AMOUNT, MULTISEND_COUNT, writeJson } from '../src/config.js'
import { adt, setAllowance } from '../src/allowance.js'

const total = AMOUNT * BigInt(MULTISEND_COUNT)
console.log(`list total: ${MULTISEND_COUNT} recipients x ${adt(AMOUNT)} = ${adt(total)}`)

const result = await setAllowance(total)
writeJson('approve.json', { total, ...result })
