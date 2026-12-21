/** Package a built source desktop and its matching offline runtime for an SSH target. */
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { preparePackagedNode } from './prepare-packaged-node.mjs'
import { prepareRemoteHostArchive } from './remote-host-archive.mjs'

const args = process.argv.slice(2)
if (args.length !== 2) throw new Error('Usage: node scripts/prepare-remote-host.mjs <prepared-runtime> <new-output-directory>')
const repository = fileURLToPath(new URL('..', import.meta.url))
const runtime = resolve(args[0]), output = resolve(args[1])
const release = JSON.parse(await readFile(join(runtime, 'seed/desktop-release.json'), 'utf8'))
await mkdir(join(repository, '.desktop-build'), { recursive: true })
const temporary = await mkdtemp(join(repository, '.desktop-build/remote-node-'))
try {
  const nodeDirectory = join(temporary, 'node')
  await preparePackagedNode(release.nodeVersion, nodeDirectory, join(repository, '.desktop-build/downloads'))
  const manifest = await prepareRemoteHostArchive({ runtime, desktopRoot: join(repository, 'apps/desktop'), nodeDirectory, output })
  console.log(`Prepared remote Host ${manifest.applicationVersion} for ${manifest.platform}/${manifest.architecture}: ${join(output, manifest.file)}`)
} finally { await rm(temporary, { recursive: true, force: true }) }
