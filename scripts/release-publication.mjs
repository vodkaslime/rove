/** Flatten verified native bundles for GitHub Releases without losing their inventories. */
import { createHash } from 'node:crypto'
import { constants, createReadStream } from 'node:fs'
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { desktopArtifactNames } from './desktop-release-target.mjs'
import { verifyRelease } from './release-delivery.mjs'

const metadata = ['release.json', 'release-manifest.json', 'SHA256SUMS']
const { valid, prerelease } = createRequire(new URL('../vendor/harness-desktop/package.json', import.meta.url))('semver')
function targetName(platform, architecture) {
  desktopArtifactNames('0.0.0', platform, architecture)
  return `${platform === 'darwin' ? 'mac' : platform === 'win32' ? 'win' : platform}-${architecture}`
}
async function hash(path) {
  const stat = await lstat(path)
  if (!stat.isFile() || !stat.size) throw new Error(`Expected a non-empty regular asset: ${path}`)
  const value = createHash('sha256')
  for await (const bytes of createReadStream(path)) value.update(bytes)
  return value.digest('hex')
}

/** Restore just one target, including legacy single-target GitHub releases. */
export async function restoreRelease(downloads, output, { platform = 'linux', architecture = 'x64', ...verification } = {}) {
  const target = targetName(platform, architecture)
  const entries = await readdir(downloads)
  const prefixed = entries.includes(`${target}-release-manifest.json`)
  const asset = name => prefixed && metadata.includes(name) ? `${target}-${name}` : name
  const manifest = JSON.parse(await readFile(join(downloads, asset('release-manifest.json')), 'utf8'))
  if (manifest.platform !== platform || manifest.architecture !== architecture) throw new Error('Downloaded release target does not match')
  // Derive filenames from the validated target, never from a downloaded file inventory.
  if (typeof manifest.version !== 'string' || valid(manifest.version) !== manifest.version) throw new Error('Invalid downloaded release version')
  const names = desktopArtifactNames(manifest.version, platform, architecture)
  const channel = prerelease(manifest.version)?.[0] ?? 'latest'
  const files = [...names.application, ...names.sidecars, names.sdk, names.sdk + '.sha256', ...metadata,
    ...(manifest.updateFeed === null ? [] : [`${channel}${names.metadataSuffix}.yml`])]
  await mkdir(output)
  for (const name of files) {
    await hash(join(downloads, asset(name)))
    await copyFile(join(downloads, asset(name)), join(output, name), constants.COPYFILE_EXCL)
  }
  return verifyRelease(output, verification)
}

/** Publish only matching, complete, manual-update bundles from the selected commit. */
export async function stagePublication(bundles, output, { expectedVersion, expectedRevision, tag, requiredTargets } = {}) {
  if (!expectedVersion || !/^[a-f0-9]{40}$/.test(expectedRevision ?? '') || tag !== `v${expectedVersion}`) {
    throw new Error('Publication requires an exact version, tag and source revision')
  }
  const verification = { expectedVersion, expectedRevision, tag, publication: true }
  const releases = await Promise.all(bundles.map(path => verifyRelease(path, verification)))
  const targets = releases.map(release => targetName(release.platform, release.architecture))
  if (!targets.length || new Set(targets).size !== targets.length) throw new Error('Publication requires distinct native targets')
  if (requiredTargets && JSON.stringify([...targets].sort()) !== JSON.stringify([...requiredTargets].sort())) throw new Error('Publication target set is incomplete')
  if (new Set(releases.map(release => release.harnessRevision)).size !== 1) throw new Error('Publication Harness revisions differ')
  const assets = new Map()
  for (let i = 0; i < bundles.length; i++) {
    for (const name of await readdir(bundles[i])) {
      const destination = metadata.includes(name) ? `${targets[i]}-${name}` : name
      const path = join(bundles[i], name), sha256 = await hash(path)
      if (assets.has(destination)) {
        if (assets.get(destination).sha256 !== sha256) throw new Error(`Conflicting release asset: ${destination}`)
      } else assets.set(destination, { path, sha256, bytes: (await lstat(path)).size })
    }
  }
  await mkdir(output)
  for (const [name, { path }] of assets) await copyFile(path, join(output, name), constants.COPYFILE_EXCL)
  // Preserve the existing SDK discovery URL with one unambiguous shared SDK entry.
  const manifestPath = join(output, 'release-manifest.json')
  await writeFile(manifestPath, JSON.stringify({ schemaVersion: 1, kind: 'multi-platform', version: expectedVersion,
    sourceRevision: expectedRevision, harnessRevision: releases[0].harnessRevision, targets,
    files: [...assets].sort(([a], [b]) => a.localeCompare(b)).map(([name, { bytes, sha256 }]) => ({ name, bytes, sha256 })),
  }, null, 2) + '\n', { flag: 'wx' })
  assets.set('release-manifest.json', { path: manifestPath, sha256: await hash(manifestPath), bytes: (await lstat(manifestPath)).size })
  await writeFile(join(output, 'SHA256SUMS'), [...assets].sort(([a], [b]) => a.localeCompare(b))
    .map(([name, { sha256 }]) => `${sha256}  ${name}\n`).join(''), { flag: 'wx' })
  // Check the flattened, copied bytes through the original verifier before upload.
  const scratch = await mkdtemp(join(tmpdir(), 'rove-publication-'))
  try {
    for (const release of releases) await restoreRelease(output, join(scratch, targetName(release.platform, release.architecture)),
      { ...verification, platform: release.platform, architecture: release.architecture })
  } finally { await rm(scratch, { recursive: true, force: true }) }
  return targets
}

async function main() {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: { tag: { type: 'string' }, version: { type: 'string' } } })
  const [command, ...args] = positionals
  if (command === 'stage' && args.length === 4) {
    const targets = await stagePublication(args.slice(1), args[0], { tag: values.tag, expectedVersion: values.version,
      expectedRevision: process.env.GITHUB_SHA, requiredTargets: ['linux-x64', 'mac-arm64', 'mac-x64'] })
    console.log(`Verified publication: ${targets.join(', ')}`)
  } else if (command === 'restore-linux' && args.length === 2 && values.tag) {
    await restoreRelease(...args, { tag: values.tag })
    console.log(`Verified Linux x64 predecessor: ${values.tag}`)
  } else throw new Error('Usage: release-publication.mjs stage <new-output> <linux> <mac-arm64> <mac-x64> --version <version> --tag <tag> | restore-linux <downloads> <new-output> --tag <tag>')
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => { console.error(error.message); process.exitCode = 1 })
