import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  createPublicClient,
  createWalletClient,
  formatEther,
  formatGwei,
  http,
  nonceManager,
  type Abi,
  type Address,
  type Hex,
} from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { bscTestnet } from 'viem/chains'

// Load .env if there is one (Node 20.12+).
if (existsSync('.env')) process.loadEnvFile('.env')

// viem's built-in bscTestnet RPC is not on BNB Chain's current endpoint list,
// so pass the official one explicitly.
export const RPC_URL = process.env.BSC_TESTNET_RPC || 'https://bsc-testnet-dataseed.bnbchain.org'
export const EXPLORER = 'https://testnet.bscscan.com'

// BEP-652 / EIP-7825: no transaction may ask for more gas than 2^24.
export const TX_GAS_CAP = 16_777_216n

function loadPrivateKey(): Hex {
  const file = process.env.BSC_TESTNET_WALLET_FILE
  if (file) {
    const json = JSON.parse(readFileSync(file, 'utf8')) as { privateKey?: string }
    if (!json.privateKey) throw new Error('BSC_TESTNET_WALLET_FILE has no privateKey field')
    return (json.privateKey.startsWith('0x') ? json.privateKey : `0x${json.privateKey}`) as Hex
  }
  const key = process.env.PRIVATE_KEY
  if (key) return (key.startsWith('0x') ? key : `0x${key}`) as Hex
  throw new Error('Set BSC_TESTNET_WALLET_FILE or PRIVATE_KEY (a throwaway testnet wallet)')
}

// The nonce manager hands out nonces locally, one after another,
// so a burst of sends never reuses a nonce the node has not counted yet.
export const account = privateKeyToAccount(loadPrivateKey(), { nonceManager })

export const publicClient = createPublicClient({ chain: bscTestnet, transport: http(RPC_URL) })
export const walletClient = createWalletClient({ account, chain: bscTestnet, transport: http(RPC_URL) })

// ---------- files in out/ ----------
export const OUT = 'out'
if (!existsSync(OUT)) mkdirSync(OUT)

export function readJson<T>(name: string): T | undefined {
  const p = join(OUT, name)
  return existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as T) : undefined
}

export function writeJson(name: string, data: unknown) {
  writeFileSync(join(OUT, name), JSON.stringify(data, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2))
}

export type Deployment = {
  token: Address
  multisend: Address
  tokenAbi: Abi
  multisendAbi: Abi
}

export function loadDeployment(): Deployment {
  const d = readJson<Deployment>('deployment.json')
  if (!d) throw new Error('Run scripts/01-deploy.ts first')
  return d
}

export function loadRecipients(): Address[] {
  const r = readJson<Address[]>('recipients.json')
  if (!r) throw new Error('Run scripts/02-recipients.ts first')
  return r
}

// Every recipient gets the same amount in this demo: 100 tokens (18 decimals).
export const AMOUNT = 100n * 10n ** 18n

// recipients.json: [0, LOOP_COUNT) for the loop, then MULTISEND_COUNT for the multisend.
export const LOOP_COUNT = Number(process.env.LOOP_COUNT ?? 100)
export const MULTISEND_COUNT = Number(process.env.MULTISEND_COUNT ?? 500)
export const loopRecipients = () => loadRecipients().slice(0, LOOP_COUNT)
export const multisendRecipients = () => loadRecipients().slice(LOOP_COUNT, LOOP_COUNT + MULTISEND_COUNT)

// ---------- formatting ----------
export const txUrl = (hash: Hex) => `${EXPLORER}/tx/${hash}`
export const tbnb = (wei: bigint) => `${formatEther(wei)} tBNB`
export const gwei = (wei: bigint) => `${formatGwei(wei)} gwei`
export const num = (n: bigint | number) => Number(n).toLocaleString('en-US')
