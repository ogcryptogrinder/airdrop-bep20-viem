// Make throwaway recipient addresses. The keys are thrown away on the spot:
// these wallets only receive, nobody will ever spend from them.
// The first 100 go to the loop (03), the next 500 to the multisend (05),
// so both ways pay fresh wallets that have never held the token.
import { generatePrivateKey, privateKeyToAddress } from 'viem/accounts'
import { readJson, writeJson } from '../src/config.js'

const COUNT = Number(process.env.COUNT ?? 600)

if (readJson('recipients.json')) {
  console.log('out/recipients.json already exists. Delete it to make a new list.')
  process.exit(0)
}

const recipients = Array.from({ length: COUNT }, () => privateKeyToAddress(generatePrivateKey()))
writeJson('recipients.json', recipients)

console.log(`wrote ${recipients.length} addresses to out/recipients.json`)
for (const a of recipients.slice(0, 3)) console.log(' ', a)
console.log('  ...')
