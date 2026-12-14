// Compile and deploy the test token and the multisend contract on BSC testnet.
import { compile } from '../src/compile.js'
import { account, publicClient, walletClient, readJson, writeJson, txUrl, num, type Deployment } from '../src/config.js'

if (readJson('deployment.json')) {
  console.log('Already deployed (out/deployment.json). Delete it to deploy again.')
  process.exit(0)
}

const { TestToken, MultiSend } = compile()
console.log('deployer', account.address)

const result: Record<string, unknown> = {}
for (const [name, art] of [['TestToken', TestToken], ['MultiSend', MultiSend]] as const) {
  const hash = await walletClient.deployContract({ abi: art.abi, bytecode: art.bytecode })
  const receipt = await publicClient.waitForTransactionReceipt({ hash })
  console.log(`${name.padEnd(9)} ${receipt.contractAddress}  gas used ${num(receipt.gasUsed)}  ${txUrl(hash)}`)
  result[name] = { address: receipt.contractAddress, hash, gasUsed: receipt.gasUsed, fee: receipt.gasUsed * receipt.effectiveGasPrice }
}

const deployment: Deployment = {
  token: (result.TestToken as { address: `0x${string}` }).address,
  multisend: (result.MultiSend as { address: `0x${string}` }).address,
  tokenAbi: TestToken.abi,
  multisendAbi: MultiSend.abi,
}
writeJson('deployment.json', { ...deployment, receipts: result })
