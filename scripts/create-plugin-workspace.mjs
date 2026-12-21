/** Source-checkout convenience entry using the same template as the SDK release. */
import { access, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { preparePluginSdk } from './plugin-sdk.mjs'
import { createPluginWorkspace } from '../packages/create-plugin/create.mjs'

if (process.argv.length !== 3) throw new Error('Usage: pnpm plugin:create /path/to/new-plugin-workspace')
const destination = resolve(process.argv[2])
try { await access(destination); throw new Error(`Destination already exists: ${destination}`) }
catch (error) { if (error.code !== 'ENOENT') throw error }
const scratch = await mkdtemp(join(tmpdir(), 'rove-plugin-create-'))
try {
  const distribution = join(scratch, 'release')
  await preparePluginSdk(distribution)
  await createPluginWorkspace(distribution, destination)
} finally { await rm(scratch, { recursive: true, force: true }) }
