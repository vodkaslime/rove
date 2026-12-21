/** Build an SSH-installable Host from the desktop artifacts and its verified offline runtime. */
import { build } from 'esbuild'
import { createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import { cp, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { verifySeedIntegrity } from '../vendor/harness-desktop/lib/project-manager.js'

/** The caller supplies the exact compiled desktop and official Node for the selected release. */
export async function prepareRemoteHostArchive({ runtime, desktopRoot, nodeDirectory, output }) {
  const seed = join(runtime, 'seed')
  verifySeedIntegrity(seed)
  const release = JSON.parse(await readFile(join(seed, 'desktop-release.json'), 'utf8'))
  const target = JSON.parse(await readFile(join(seed, 'executables.json'), 'utf8'))
  const application = JSON.parse(await readFile(join(desktopRoot, 'package.json'), 'utf8'))
  if (release.version !== application.version) throw new Error('Build the remote Host package from the matching application release.')
  if (target.platform !== process.platform || target.architecture !== process.arch) throw new Error('Prepare the remote Host package on its native target platform.')
  if (!['linux', 'darwin'].includes(target.platform)) throw new Error('Remote Host provisioning currently requires a Unix SSH target.')
  const installed = createRequire(join(desktopRoot, 'package.json'))
  const identities = installed.resolve('@rove/config-migration/package-identities.json')
  const entry = join(desktopRoot, 'dist/electron/remote-host-bootstrap.js')
  await stat(entry)
  await mkdir(output)
  const payload = join(output, 'payload')
  await mkdir(join(payload, 'runtime'), { recursive: true })
  for (const name of ['seed', 'pnpm']) await cp(join(runtime, name), join(payload, 'runtime', name), { recursive: true })
  await cp(nodeDirectory, join(payload, 'runtime/node'), { recursive: true })
  // The bundled controller resolves its own release identity through this private package.
  await writeFile(join(payload, 'package.json'), JSON.stringify({ name: '@rove/desktop', private: true, type: 'module', version: release.version,
    exports: { './package.json': './package.json' } }, null, 2) + '\n')
  await build({ entryPoints: [entry], outfile: join(payload, 'install.mjs'), tsconfigRaw: {},
    bundle: true, platform: 'node', format: 'esm', target: 'node24',
    banner: { js: 'import { createRequire as bootstrapRequire } from "node:module"; const require = bootstrapRequire(import.meta.url);' },
  })
  await cp(identities, join(payload, 'package-identities.json'))
  const tar = createRequire(new URL('../vendor/harness-desktop/package.json', import.meta.url))('tar')
  const file = `rove-host-${release.version}-${target.platform}-${target.architecture}.tar.gz`
  const archive = join(output, file)
  await tar.create({ cwd: payload, file: archive, gzip: true, portable: true, mtime: new Date(0) }, ['package.json', 'install.mjs', 'package-identities.json', 'runtime'])
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(archive)) hash.update(chunk)
  const manifest = { schemaVersion: 1, applicationVersion: release.version, platform: target.platform, architecture: target.architecture,
    file, bytes: (await stat(archive)).size, sha256: hash.digest('hex') }
  await writeFile(join(output, 'remote-host.json'), JSON.stringify(manifest, null, 2) + '\n')
  return manifest
}
