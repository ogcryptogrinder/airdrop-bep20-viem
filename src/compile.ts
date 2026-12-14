// Compile the two contracts with solc 0.8.39 (pinned: solc 0.9.0 does not
// satisfy OpenZeppelin 5's `pragma ^0.8.20`).
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { Abi, Hex } from 'viem'
import solc from 'solc'

const require = createRequire(import.meta.url)

function findImports(path: string) {
  try {
    return { contents: readFileSync(require.resolve(path), 'utf8') }
  } catch {
    return { error: `File not found: ${path}` }
  }
}

export type Artifact = { abi: Abi; bytecode: Hex }

export function compile(): Record<'TestToken' | 'MultiSend', Artifact> {
  const input = {
    language: 'Solidity',
    sources: {
      'TestToken.sol': { content: readFileSync('contracts/TestToken.sol', 'utf8') },
      'MultiSend.sol': { content: readFileSync('contracts/MultiSend.sol', 'utf8') },
    },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'cancun',
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } },
    },
  }

  const output = JSON.parse(solc.compile(JSON.stringify(input), { import: findImports }))
  const errors = (output.errors ?? []).filter((e: { severity: string }) => e.severity === 'error')
  if (errors.length) throw new Error(errors.map((e: { formattedMessage: string }) => e.formattedMessage).join('\n'))

  const pick = (file: string, name: string): Artifact => {
    const c = output.contracts[file][name]
    return { abi: c.abi, bytecode: `0x${c.evm.bytecode.object}` }
  }
  console.log('compiled with solc', solc.version())
  return { TestToken: pick('TestToken.sol', 'TestToken'), MultiSend: pick('MultiSend.sol', 'MultiSend') }
}
