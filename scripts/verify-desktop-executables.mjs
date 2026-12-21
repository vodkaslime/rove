/** Verify the native executables used by the original bundled delegation providers. */
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export function verifyDesktopExecutables(project) {
  const require = createRequire(join(resolve(project), 'package.json'))
  const codexManifest = require.resolve('@openai/codex/package.json')
  const codex = JSON.parse(readFileSync(codexManifest, 'utf8'))
  const sdk = createRequire(require.resolve('@anthropic-ai/claude-agent-sdk'))
  const musl = process.platform === 'linux' && !process.report.getReport().header.glibcVersionRuntime
  const claudePackage = `@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}${musl ? '-musl' : ''}`
  let claude
  try { claude = sdk.resolve(`${claudePackage}/claude${process.platform === 'win32' ? '.exe' : ''}`) }
  catch (error) { throw new Error(`Desktop seed is missing ${claudePackage}. pnpm can skip failed optional downloads; retry preparation after resolving the download failure.`, { cause: error }) }
  const entries = [
    { name: 'Codex', command: process.execPath, args: [join(dirname(codexManifest), codex.bin.codex), '--version'] },
    { name: 'Claude Agent SDK', command: claude, args: ['--version'] },
  ]
  return entries.map(({ name, command, args }) => {
    const result = spawnSync(command, args, { cwd: project, encoding: 'utf8', timeout: 15000, maxBuffer: 64 * 1024 })
    if (result.error || result.status !== 0) throw new Error(`Desktop seed cannot start ${name}: ${result.error?.message ?? result.stderr}. Verify its platform package was downloaded.`, { cause: result.error })
    const version = result.stdout.trim()
    if (!version) throw new Error(`Desktop seed ${name} returned no version`)
    return { name, version }
  })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(verifyDesktopExecutables(process.argv[2] ?? '.'), null, 2))
}
