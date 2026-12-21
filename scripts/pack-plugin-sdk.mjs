import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { preparePluginSdk } from './plugin-sdk.mjs'
import { runPnpm } from '../packages/create-plugin/pnpm.mjs'

if (process.argv.length > 3) throw new Error('Usage: pnpm sdk:pack [output-directory]')
const output = resolve(process.argv[2] ?? fileURLToPath(new URL('../.artifacts/sdk', import.meta.url)))
const scratch = await mkdtemp(join(tmpdir(), 'rove-sdk-release-'))
try {
  const distribution = join(scratch, 'release')
  const manifest = await preparePluginSdk(distribution)
  await mkdir(output, { recursive: true })
  await runPnpm(['pack', '--pack-destination', output], distribution)
  const file = `${manifest.name.replace('@', '').replace('/', '-')}-${manifest.version}.tgz`
  const bytes = await readFile(join(output, file))
  await writeFile(join(output, file + '.sha256'), `${createHash('sha256').update(bytes).digest('hex')}  ${file}\n`)
  console.log(`SDK archive: ${join(output, file)}\nSHA-256: ${join(output, file + '.sha256')}`)
} finally { await rm(scratch, { recursive: true, force: true }) }
