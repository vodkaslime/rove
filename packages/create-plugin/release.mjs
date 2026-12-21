import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { copyFile, lstat, mkdir, mkdtemp, open, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import semver from 'semver'
import { readWorkspaceSdk } from './upgrade.mjs'

const manifestLimit = 1024 * 1024

/** Public release URLs use HTTPS; loopback HTTP also supports local release hosts. */
function releaseUrl(value) {
  const url = new URL(value)
  if (url.username || url.password || url.hash || !(url.protocol === 'https:' ||
    (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) {
    throw new Error('Use an HTTPS release manifest URL, or loopback HTTP, without credentials or a fragment.')
  }
  return url
}

/** Read the SDK entry from the existing application release-manifest.json format. */
export function sdkReleaseEntry(manifest) {
  if (manifest?.schemaVersion !== 1 || typeof manifest.version !== 'string' ||
    semver.valid(manifest.version) !== manifest.version || typeof manifest.harnessRevision !== 'string' ||
    !/^[a-f0-9]{40}$/.test(manifest.harnessRevision) ||
    !Array.isArray(manifest.files)) throw new Error('Unsupported Rove release manifest.')
  const name = `rove-create-plugin-${manifest.version}.tgz`
  const matches = manifest.files.filter(file => file?.name === name)
  if (matches.length !== 1 || !Number.isSafeInteger(matches[0].bytes) || matches[0].bytes <= 0 ||
    typeof matches[0].sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(matches[0].sha256)) throw new Error('The release has no unique, complete SDK archive entry.')
  return { version: manifest.version, harnessRevision: manifest.harnessRevision,
    name, bytes: matches[0].bytes, sha256: matches[0].sha256 }
}

async function response(url, signal) {
  for (let redirects = 0; ; redirects++) {
    // Check each redirect before requesting it, including HTTPS downgrades.
    url = releaseUrl(url)
    const result = await fetch(url, { signal, redirect: 'manual' })
    if ([301, 302, 303, 307, 308].includes(result.status)) {
      await result.body?.cancel()
      if (redirects === 10) throw new Error('Release download exceeded ten redirects.')
      const location = result.headers.get('location')
      if (!location) throw new Error('Release redirect has no Location header.')
      url = new URL(location, url)
      continue
    }
    if (!result.ok || result.status === 206) {
      await result.body?.cancel()
      throw new Error(`Release download failed: HTTP ${result.status}.`)
    }
    return result
  }
}

/** Resolve one supplied release channel without downloading or executing its SDK. */
export async function discoverSdkRelease(manifestUrl, { signal } = {}) {
  const url = releaseUrl(manifestUrl)
  const timeout = AbortSignal.timeout(30_000)
  const result = await response(url, signal ? AbortSignal.any([signal, timeout]) : timeout)
  const chunks = []
  let size = 0
  for await (const chunk of result.body) {
    size += chunk.length
    if (size > manifestLimit) throw new Error('Release manifest exceeds 1 MiB.')
    chunks.push(chunk)
  }
  let manifest
  try { manifest = JSON.parse(Buffer.concat(chunks).toString('utf8')) }
  catch (error) { throw new Error('Release manifest is not valid JSON.', { cause: error }) }
  const entry = sdkReleaseEntry(manifest)
  // Release aliases such as GitHub's latest/download redirect metadata to an
  // individual asset URL. Sibling archives belong beside the requested URL.
  return { ...entry, manifestUrl: url.href, archiveUrl: new URL(entry.name, url).href }
}

/** Compare a portable author's recorded SDK with the selected release channel. */
export async function checkSdkUpdate(project, manifestUrl, options = {}) {
  const current = await readWorkspaceSdk(resolve(project), {})
  if (semver.valid(current.roveVersion) !== current.roveVersion) throw new Error('The project SDK version is not an exact semantic version.')
  const release = await discoverSdkRelease(manifestUrl, options)
  const comparison = semver.compare(release.version, current.roveVersion)
  return { currentVersion: current.roveVersion,
    status: comparison > 0 ? 'update-available' : comparison < 0 ? 'channel-older' : 'current', release }
}

/** Download verified archive bytes into a new directory; never execute the SDK. */
export async function downloadSdkRelease(manifestUrl, destination, { signal } = {}) {
  const directory = resolve(destination)
  try { await lstat(directory); throw new Error('The download destination already exists. Choose a new directory.') }
  catch (error) { if (error.code !== 'ENOENT') throw error }
  const release = await discoverSdkRelease(manifestUrl, { signal })
  const temporary = await mkdtemp(join(dirname(directory), '.rove-sdk-download-'))
  let created = false
  try {
    const path = join(temporary, release.name)
    const file = await open(path, 'wx')
    const hash = createHash('sha256')
    let bytes = 0
    try {
      const timeout = AbortSignal.timeout(600_000)
      const result = await response(release.archiveUrl, signal ? AbortSignal.any([signal, timeout]) : timeout)
      for await (const chunk of result.body) {
        bytes += chunk.length
        if (bytes > release.bytes) throw new Error('SDK archive exceeds its release size.')
        hash.update(chunk)
        await file.writeFile(chunk)
      }
    } finally { await file.close() }
    if (bytes !== release.bytes || hash.digest('hex') !== release.sha256) throw new Error('SDK archive failed release size or SHA-256 verification.')
    signal?.throwIfAborted()
    await mkdir(directory)
    created = true
    await copyFile(path, join(directory, release.name), constants.COPYFILE_EXCL)
    await writeFile(join(directory, `${release.name}.sha256`), `${release.sha256}  ${release.name}\n`, { flag: 'wx' })
    await writeFile(join(directory, 'sdk-download.json'), JSON.stringify({ schemaVersion: 1, ...release }, null, 2) + '\n', { flag: 'wx' })
    signal?.throwIfAborted()
    return { ...release, archive: join(directory, release.name) }
  } catch (error) {
    if (created) await rm(directory, { recursive: true, force: true })
    throw error
  } finally { await rm(temporary, { recursive: true, force: true }) }
}
