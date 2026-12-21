/** Adapted from Harness apps/desktop/scripts/prepare-runtime.ts (MIT; see THIRD_PARTY_NOTICES.md). */
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { createReadStream, createWriteStream } from 'node:fs'
import { createRequire } from 'node:module'
import { chmod, cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { desktopNodeArchive, desktopReleaseTarget } from './desktop-release-target.mjs'

const { extract } = createRequire(new URL('../vendor/harness-desktop/package.json', import.meta.url))('tar')

async function download(url, file) {
  try { await readFile(file); return } catch (error) { if (error.code !== 'ENOENT') throw error }
  const response = await fetch(url, { signal: AbortSignal.timeout(180_000) })
  if (!response.ok) throw new Error(`Node runtime download returned HTTP ${response.status}: ${url}`)
  await writeFile(`${file}.partial`, new Uint8Array(await response.arrayBuffer()), { mode: 0o600 })
  await rename(`${file}.partial`, file)
}

/** Prepare the seed's exact Node release using the original official checksum procedure. */
export async function preparePackagedNode(version, destination, downloads) {
  const target = desktopReleaseTarget()
  destination = resolve(destination)
  downloads = resolve(downloads)
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Invalid Node version in desktop release')
  const { folder, name, executable, sourceExecutable } = desktopNodeArchive(version, target)
  const base = `https://nodejs.org/download/release/v${version}`
  await mkdir(downloads, { recursive: true })
  const archive = join(downloads, name)
  const sums = join(downloads, `node-v${version}-SHASUMS256.txt`)
  await download(`${base}/SHASUMS256.txt`, sums)
  const line = (await readFile(sums, 'utf8')).split(/\r?\n/).find(line => line.endsWith(`  ${name}`))
  if (!line) throw new Error(`Official Node checksums do not contain ${name}`)
  await download(`${base}/${name}`, archive)
  const expected = line.split(/\s+/)[0]
  const actual = createHash('sha256').update(await readFile(archive)).digest('hex')
  if (actual !== expected) throw new Error(`Node archive checksum mismatch: ${archive}`)
  const extraction = await mkdtemp(join(downloads, 'node-extract-'))
  try {
    if (target.platform === 'win32') {
      const extractZip = createRequire(new URL('../vendor/harness-desktop-release/package.json', import.meta.url))('extract-zip')
      await extractZip(archive, { dir: extraction })
    } else await extract({ cwd: extraction, file: archive })
    await mkdir(destination, { recursive: true })
    // Harness writes a fresh inode so macOS cannot retain invalid signature
    // state from a cloned tar-extracted Mach-O executable.
    await rm(join(destination, executable), { force: true })
    await pipeline(createReadStream(join(extraction, folder, sourceExecutable)), createWriteStream(join(destination, executable), { flags: 'wx' }))
    await cp(join(extraction, folder, 'LICENSE'), join(destination, 'LICENSE'))
    if (target.platform !== 'win32') await chmod(join(destination, executable), 0o755)
    const result = spawnSync(join(destination, executable), ['--version'], { encoding: 'utf8' })
    if (result.error || result.status !== 0 || result.stdout.trim() !== `v${version}`) throw new Error(`Verified Node failed to start: ${result.error?.message ?? result.stderr}`)
    return { version, archive: name, sha256: actual, source: `${base}/${name}` }
  } finally { await rm(extraction, { recursive: true, force: true }) }
}
