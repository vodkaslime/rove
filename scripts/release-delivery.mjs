/** Harness-style completion, version and artifact checks for Rove's desktop/SDK delivery. */
import { createHash } from 'node:crypto'
import { createReadStream, constants } from 'node:fs'
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { verifyTemplate } from '../packages/create-plugin/sdk.mjs'
import { desktopUpdateFeed } from '../vendor/harness-desktop/lib/update-feed.js'
import { desktopArtifactNames } from './desktop-release-target.mjs'

const require = createRequire(new URL('../vendor/harness-desktop/package.json', import.meta.url))
const { valid, prerelease } = require('semver')
const tar = require('tar')
const { load: loadYaml } = createRequire(require.resolve('electron-updater/package.json'))('js-yaml')
const repository = fileURLToPath(new URL('..', import.meta.url))
const manifestName = 'release-manifest.json'

function check(value, message) { if (!value) throw new Error(`Release delivery: ${message}`) }
function version(value) {
  check(typeof value === 'string' && valid(value) === value, 'an exact semantic release version is required')
  return value
}
function filename(value) {
  check(typeof value === 'string' && value.length > 0 && value === basename(value) && !/[\\\r\n\0]/.test(value) && value !== '.' && value !== '..', 'invalid artifact filename')
  return value
}
const json = async path => JSON.parse(await readFile(path, 'utf8'))
async function details(path) {
  const value = await lstat(path)
  check(value.isFile() && value.size > 0, `expected a non-empty regular file: ${path}`)
  return value
}
async function digest(path, algorithm = 'sha256', encoding = 'hex') {
  await details(path)
  const hash = createHash(algorithm)
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest(encoding)
}
async function record(directory, name) {
  filename(name)
  return { name, bytes: (await details(join(directory, name))).size, sha256: await digest(join(directory, name)) }
}
const checksums = files => [...files].sort((a, b) => a.name.localeCompare(b.name)).map(file => `${file.sha256}  ${file.name}\n`).join('')
function expectedNames(release) {
  const v = version(release.version)
  const names = desktopArtifactNames(v, release.platform, release.architecture)
  const channel = prerelease(v)?.[0] ?? 'latest'
  check(typeof channel === 'string' && /^[a-z][a-z0-9-]*$/.test(channel), 'unsupported updater release channel')
  return { ...names, metadata: `${channel}${names.metadataSuffix}.yml` }
}

async function sdkMetadata(archive, expectedVersion, harnessRevision) {
  const root = await mkdtemp(join(tmpdir(), 'rove-release-sdk-'))
  try {
    await tar.x({ file: archive, cwd: root, strict: true, filter(path, entry) {
      check(['File', 'Directory'].includes(entry.type) && (path === 'package' || path.startsWith('package/')) && !path.split('/').includes('..') && !path.includes('\\'), 'unsupported SDK archive entry')
      return true
    } })
    const initializer = await json(join(root, 'package/package.json'))
    check(initializer.name === '@rove/create-plugin' && initializer.version === expectedVersion, 'SDK initializer does not match the application release')
    const sdk = await verifyTemplate(join(root, 'package'))
    if (harnessRevision) check(sdk.harnessRevision === harnessRevision, 'SDK Harness revision does not match the selected source')
    return sdk
  } finally { await rm(root, { recursive: true, force: true }) }
}

/** Apply the original upload-plan version, exact filename, size and SHA-512 checks before delivery. */
async function applicationAssets(directory, expectedVersion) {
  await details(join(directory, 'release.json'))
  const release = await json(join(directory, 'release.json'))
  const names = expectedNames(release)
  check(release.schemaVersion === 1 && release.unpackedOnly === false && release.version === expectedVersion, 'a completed matching application release is required')
  check(/^[a-f0-9]{64}$/.test(release.seedInventorySha256), 'the packaged seed inventory digest is missing')
  const packagedNames = [...names.application, ...names.sidecars]
  check(Array.isArray(release.artifacts) && JSON.stringify(release.artifacts.map(item => filename(item.name)).sort()) === JSON.stringify([...packagedNames].sort()), 'the release must contain exactly the target application artifacts and sidecars')
  const files = []
  for (const name of packagedNames) {
    const expected = release.artifacts.find(item => item.name === name)
    const actual = await record(directory, name)
    check(expected && expected.bytes === actual.bytes && expected.sha256 === actual.sha256, `${name} differs from the completed package record`)
    files.push(actual)
  }
  if (release.updateFeed !== null) {
    check(release.updateFeed?.provider === 'generic', 'unsupported update provider')
    const origin = new URL(release.updateFeed.url).origin
    check(JSON.stringify(release.updateFeed) === JSON.stringify(desktopUpdateFeed(origin, release.platform, release.architecture)), 'update feed does not match the original target layout')
    await details(join(directory, names.metadata))
    const metadata = loadYaml(await readFile(join(directory, names.metadata), 'utf8'))
    check(metadata?.version === expectedVersion && Array.isArray(metadata.files) && metadata.files.length === 1, 'update metadata does not match the release')
    const item = metadata.files[0]
    const updater = files.find(file => file.name === names.updater)
    check(item.url === names.updater && item.size === updater.bytes && item.sha512 === await digest(join(directory, names.updater), 'sha512', 'base64'), 'update metadata does not match the updater bytes')
    check(metadata.path === names.updater && metadata.sha512 === item.sha512, 'legacy update metadata differs from its file entry')
    if (release.platform === 'win32') check(Number.isSafeInteger(item.blockMapSize) && item.blockMapSize > 0, 'Windows update metadata must include a positive embedded blockMapSize')
    files.push(await record(directory, names.metadata))
  }
  files.push(await record(directory, 'release.json'))
  return { release, names, files }
}

async function sourceVersion(root) {
  const manifests = await Promise.all(['package.json', 'apps/desktop/package.json', 'packages/runtime/package.json', 'packages/create-plugin/package.json'].map(path => json(join(root, path))))
  const current = version(manifests[0].version)
  check(manifests.every(manifest => manifest.version === current), 'application, runtime and SDK source versions must agree')
  return current
}

/** Copy completed application/SDK bytes into a new release directory; this never builds or publishes. */
export async function stageRelease(packaged, sdkArchive, output, { repositoryRoot = repository, sourceRevision = null, expectedVersion } = {}) {
  packaged = resolve(packaged); sdkArchive = resolve(sdkArchive); output = resolve(output)
  // Explicit versions allow importing retained local predecessors. They carry
  // no source revision and cannot be promoted as the current tagged source.
  check(!expectedVersion || sourceRevision === null, 'retained predecessors cannot claim a current source revision')
  const current = expectedVersion ? version(expectedVersion) : await sourceVersion(repositoryRoot)
  const { release, names, files } = await applicationAssets(packaged, current)
  check(basename(sdkArchive) === names.sdk, 'SDK archive filename does not match the release')
  const appFiles = files.filter(file => [...names.application, ...names.sidecars].includes(file.name))
  check(await readFile(join(packaged, 'SHA256SUMS'), 'utf8') === checksums(appFiles), 'application SHA256SUMS differs from the package record')
  const sdkFile = { name: names.sdk, bytes: (await details(sdkArchive)).size, sha256: await digest(sdkArchive) }
  check(await readFile(sdkArchive + '.sha256', 'utf8') === checksums([sdkFile]), 'SDK archive checksum mismatch')
  const upstream = await json(join(repositoryRoot, 'vendor/harness-import.json'))
  const sdk = await sdkMetadata(sdkArchive, current, upstream.revision)
  check(sourceRevision === null || /^[a-f0-9]{40}$/.test(sourceRevision), 'invalid source revision')
  await mkdir(output)
  for (const file of files) await copyFile(join(packaged, file.name), join(output, file.name), constants.COPYFILE_EXCL)
  await copyFile(sdkArchive, join(output, names.sdk), constants.COPYFILE_EXCL)
  await copyFile(sdkArchive + '.sha256', join(output, names.sdk + '.sha256'), constants.COPYFILE_EXCL)
  files.push(sdkFile, await record(output, names.sdk + '.sha256'))
  files.sort((a, b) => a.name.localeCompare(b.name))
  const manifest = { schemaVersion: 1, version: current, platform: release.platform, architecture: release.architecture, harnessRevision: sdk.harnessRevision, sourceRevision,
    updateFeed: release.updateFeed, files }
  await writeFile(join(output, manifestName), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' })
  await writeFile(join(output, 'SHA256SUMS'), checksums([...files, await record(output, manifestName)]), { flag: 'wx' })
  await verifyRelease(output, { expectedVersion: current })
  return manifest
}

/** Verify downloaded release bytes before publication or installation, without executing their contents. */
export async function verifyRelease(directory, { expectedVersion, expectedRevision, tag, publication = false, updateOrigin } = {}) {
  directory = resolve(directory)
  await details(join(directory, manifestName))
  const manifest = await json(join(directory, manifestName))
  const names = expectedNames(manifest)
  check(manifest.schemaVersion === 1 && /^[a-f0-9]{40}$/.test(manifest.harnessRevision) && (manifest.sourceRevision === null || /^[a-f0-9]{40}$/.test(manifest.sourceRevision)), 'invalid release manifest')
  if (expectedVersion) check(manifest.version === expectedVersion, 'release version differs from the selected source')
  if (expectedRevision) check(manifest.sourceRevision === expectedRevision, 'release source revision differs from the selected source')
  if (tag) check(tag === `v${manifest.version}`, 'release tag does not match the artifacts')
  const expected = [...names.application, ...names.sidecars, names.sdk, names.sdk + '.sha256', 'release.json', ...(manifest.updateFeed === null ? [] : [names.metadata])].sort()
  check(Array.isArray(manifest.files) && JSON.stringify(manifest.files.map(file => filename(file.name)).sort()) === JSON.stringify(expected), 'release file inventory is incomplete or contains unexpected entries')
  check(JSON.stringify((await readdir(directory)).sort()) === JSON.stringify([...expected, manifestName, 'SHA256SUMS'].sort()), 'release directory differs from its inventory')
  for (const file of manifest.files) {
    const actual = await record(directory, file.name)
    check(file.bytes === actual.bytes && file.sha256 === actual.sha256, `${file.name} failed release integrity verification`)
  }
  check(await readFile(join(directory, 'SHA256SUMS'), 'utf8') === checksums([...manifest.files, await record(directory, manifestName)]), 'release SHA256SUMS does not match its inventory')
  const { release } = await applicationAssets(directory, manifest.version)
  check(release.platform === manifest.platform && release.architecture === manifest.architecture, 'application target differs from the release manifest')
  check(JSON.stringify(release.updateFeed) === JSON.stringify(manifest.updateFeed), 'application update feed differs from the release manifest')
  const sdkFile = manifest.files.find(file => file.name === names.sdk)
  check(await readFile(join(directory, names.sdk + '.sha256'), 'utf8') === checksums([sdkFile]), 'SDK checksum differs from the release inventory')
  await sdkMetadata(join(directory, names.sdk), manifest.version, manifest.harnessRevision)
  if (publication) {
    check(tag === `v${manifest.version}`, 'publication requires the exact release tag')
    const expectedFeed = desktopUpdateFeed(updateOrigin, manifest.platform, manifest.architecture) ?? null
    check(JSON.stringify(expectedFeed) === JSON.stringify(manifest.updateFeed), 'publication update origin differs from the packaged configuration')
    if (expectedFeed) {
      const hostname = new URL(expectedFeed.url).hostname.replace(/\.$/, '')
      check(hostname !== 'invalid' && !hostname.endsWith('.invalid'), 'a qualification-only .invalid update origin cannot be published')
    }
    check(manifest.sourceRevision !== null && (!expectedRevision || manifest.sourceRevision === expectedRevision), 'publication requires artifacts from the selected source revision')
  }
  return manifest
}

/** Extract a verified release's bundled Host for the existing real SSH upgrade journey. */
export async function prepareRemoteHostPredecessor(directory, output, { tag } = {}) {
  directory = resolve(directory); output = resolve(output)
  const release = await verifyRelease(directory, { tag })
  check(release.platform === 'linux' && release.architecture === 'x64', 'remote upgrade qualification requires a Linux x64 predecessor')
  const portableName = `rove-${release.version}-linux-x64.tar.gz`
  const prefix = `rove-${release.version}-linux-x64/resources/remote-host/`
  await mkdir(output)
  await tar.x({ file: join(directory, portableName), cwd: output, strip: 3, strict: true,
    filter: path => path.startsWith(prefix) })
  const metadata = await json(join(output, 'remote-host.json'))
  const archiveName = `rove-host-${release.version}-linux-x64.tar.gz`
  check(metadata.schemaVersion === 1 && metadata.applicationVersion === release.version
    && metadata.platform === release.platform && metadata.architecture === release.architecture
    && metadata.file === archiveName, 'bundled remote Host does not match its predecessor release')
  const archive = await record(output, archiveName)
  check(archive.bytes === metadata.bytes && archive.sha256 === metadata.sha256, 'bundled predecessor Host failed archive integrity verification')
  const payload = join(output, 'payload')
  await mkdir(payload)
  await tar.x({ file: join(output, archiveName), cwd: payload, strict: true })
  const application = await json(join(payload, 'package.json'))
  check(application.name === '@rove/desktop' && application.version === release.version, 'predecessor Host installer identity differs from its release')
  await details(join(payload, 'install.mjs'))
  await details(join(payload, 'runtime/node/node'))
  return { directory: output, version: release.version, archive,
    portable: release.files.find(file => file.name === portableName) }
}

async function main() {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: { tag: { type: 'string' }, publication: { type: 'boolean' }, 'update-origin': { type: 'string' } } })
  const [command, ...args] = positionals
  if (command === 'version' && args.length === 0 && Object.keys(values).every(key => key === 'publication')) {
    const current = await sourceVersion(repository)
    if (values.publication) check(process.env.GITHUB_REF_TYPE === 'tag' && process.env.GITHUB_REF_NAME === `v${current}`, 'dispatch publication from the exact v<version> tag')
    console.log(`version=${current}\ntag=v${current}\nprerelease=${Boolean(prerelease(current))}\nartifact=rove-linux-x64-${current}`)
    return
  }
  let manifest
  if (command === 'stage' && args.length === 3 && Object.keys(values).length === 0) manifest = await stageRelease(...args, { sourceRevision: process.env.GITHUB_SHA ?? null })
  else if (command === 'verify' && args.length === 1) manifest = await verifyRelease(args[0], { expectedVersion: await sourceVersion(repository), expectedRevision: process.env.GITHUB_SHA, tag: values.tag, publication: values.publication, updateOrigin: values['update-origin'] })
  else throw new Error('Usage: node scripts/release-delivery.mjs version [--publication] | stage <packaged-directory> <SDK.tgz> <new-directory> | verify <directory> [--tag v<version>] [--publication] [--update-origin https://origin]')
  console.log(`Verified Rove ${manifest.version} ${manifest.platform} ${manifest.architecture} application and SDK (${manifest.files.length} assets).`)
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => { console.error(error.message); process.exitCode = 1 })
