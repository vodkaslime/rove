import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { checkSdkUpdate, discoverSdkRelease, downloadSdkRelease } from '../release.mjs'

const execute = promisify(execFile)
const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url))
const archive = Buffer.from('SDK archive fixture\0\xff\n', 'latin1')
const version = '0.1.0-alpha.10-dev.40'
const checksum = createHash('sha256').update(archive).digest('hex')
const manifest = (releaseVersion = version) => ({ schemaVersion: 1, version: releaseVersion,
  harnessRevision: 'a'.repeat(40), files: [{ name: `rove-create-plugin-${releaseVersion}.tgz`,
    bytes: archive.length, sha256: checksum }] })

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'rove-sdk-release-'))
  const state = { manifest: manifest(), archive, routes: new Map(), requests: [] }
  const server = createServer((req, res) => {
    state.requests.push(req.url)
    const route = state.routes.get(req.url)
    if (route) { Promise.resolve(route(req, res)).catch(error => res.destroy(error)); return }
    if (req.url === '/release-manifest.json') res.end(JSON.stringify(state.manifest))
    else if (req.url === `/${state.manifest.files[0].name}`) res.end(state.archive)
    else { res.writeHead(404); res.end() }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${server.address().port}`
  t.after(async () => {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
    await rm(root, { recursive: true, force: true })
  })
  return { root, state, origin, url: `${origin}/release-manifest.json`, destination: join(root, 'download') }
}

async function workspace(root, sdkVersion) {
  const project = join(root, 'author')
  await mkdir(join(project, '.rove-sdk'), { recursive: true })
  await writeFile(join(project, '.rove-sdk/release.json'), JSON.stringify({ schemaVersion: 1,
    roveVersion: sdkVersion, harnessRevision: 'b'.repeat(40), packageManager: 'pnpm@10.33.0',
    packages: [{ name: '@rove/plugin-tools', version: sdkVersion, file: 'rove-plugin-tools.tgz' }] }))
  return project
}

test('release checks compare numeric prereleases without changing the author project or fetching archives', async t => {
  const { root, state, url } = await fixture(t)
  for (const [current, expected] of [['0.1.0-alpha.10-dev.9', 'update-available'],
    [version, 'current'], ['0.1.0-alpha.10-dev.41', 'channel-older'], ['0.1.0', 'channel-older']]) {
    const project = await workspace(root, current)
    const file = join(project, '.rove-sdk/release.json')
    const before = await readFile(file)
    const result = await checkSdkUpdate(project, url)
    assert.equal(result.currentVersion, current)
    assert.equal(result.status, expected)
    assert.deepEqual(await readFile(file), before)
  }
  assert.deepEqual(state.requests, Array(4).fill('/release-manifest.json'))
  await workspace(root, 'latest')
  await assert.rejects(checkSdkUpdate(join(root, 'author'), url), /exact semantic version/)
  assert.equal(state.requests.length, 4)
})

test('release aliases resolve sibling SDK assets before redirects and download exact verified bytes', async t => {
  const { state, url, root, origin, destination } = await fixture(t)
  const alias = '/releases/latest/download/release-manifest.json'
  const name = state.manifest.files[0].name
  state.routes.set(alias, (_, res) => { res.writeHead(302, { location: '/signed/manifest' }); res.end() })
  state.routes.set('/signed/manifest', (_, res) => res.end(JSON.stringify(state.manifest)))
  state.routes.set(`/releases/latest/download/${name}`, (_, res) => {
    res.writeHead(307, { location: '/signed/archive' }); res.end()
  })
  state.routes.set('/signed/archive', (_, res) => res.end(archive))
  const result = await downloadSdkRelease(`${origin}${alias}`, destination)
  assert.equal(result.manifestUrl, `${origin}${alias}`)
  assert.equal(result.archiveUrl, `${origin}/releases/latest/download/${name}`)
  assert.deepEqual(await readFile(result.archive), archive)
  assert.equal(await readFile(`${result.archive}.sha256`, 'utf8'), `${checksum}  ${name}\n`)
  const receipt = JSON.parse(await readFile(join(destination, 'sdk-download.json'), 'utf8'))
  assert.equal(receipt.sha256, checksum)
  assert.equal(receipt.harnessRevision, 'a'.repeat(40))
  assert.deepEqual(await readdir(root), ['download'])
  assert.ok(!state.requests.includes(`/signed/${name}`))
  assert.equal((await discoverSdkRelease(url)).version, version)
})

test('invalid and ambiguous release manifests are rejected before any SDK request', async t => {
  const { state, url } = await fixture(t)
  const valid = manifest()
  for (const invalid of [null, { ...valid, schemaVersion: 2 }, { ...valid, version: 'v1.0.0' },
    { ...valid, harnessRevision: 'unknown' }, { ...valid, files: [] },
    { ...valid, files: [...valid.files, ...valid.files] },
    ...[{ bytes: 0 }, { bytes: 1.5 }, { sha256: 'bad' }].map(fields => ({ ...valid,
      files: [{ ...valid.files[0], ...fields }] }))]) {
    state.manifest = invalid
    await assert.rejects(discoverSdkRelease(url), /manifest|SDK archive entry/)
  }
  assert.ok(state.requests.every(path => path === '/release-manifest.json'))
})

test('malformed JSON, oversized manifests, failed HTTP responses and partial responses are rejected', async t => {
  const { state, url, origin } = await fixture(t)
  state.routes.set('/release-manifest.json', (_, res) => res.end('{'))
  await assert.rejects(discoverSdkRelease(url), /valid JSON/)
  state.routes.set('/release-manifest.json', (_, res) => res.end(' '.repeat(1024 * 1024 + 1)))
  await assert.rejects(discoverSdkRelease(url), /exceeds 1 MiB/)
  await assert.rejects(discoverSdkRelease(`${origin}/missing`), /HTTP 404/)
  state.routes.set('/release-manifest.json', (_, res) => { res.writeHead(206); res.end(JSON.stringify(manifest())) })
  await assert.rejects(discoverSdkRelease(url), /HTTP 206/)
})

test('redirect targets are validated before requests and redirect loops terminate', async t => {
  const { state, url, origin } = await fixture(t)
  const forbidden = origin.replace('127.0.0.1', '0.0.0.0') + '/forbidden'
  state.routes.set('/release-manifest.json', (_, res) => { res.writeHead(302, { location: forbidden }); res.end() })
  await assert.rejects(discoverSdkRelease(url), /HTTPS release/)
  assert.deepEqual(state.requests, ['/release-manifest.json'])
  for (const value of [forbidden, 'file:///tmp/release.json', url + '#fragment', url.replace('http://', 'http://name:secret@')]) {
    await assert.rejects(discoverSdkRelease(value), /HTTPS release/)
  }
  assert.equal(state.requests.length, 1)
  state.routes.set('/release-manifest.json', (_, res) => { res.writeHead(302, { location: '/release-manifest.json' }); res.end() })
  await assert.rejects(discoverSdkRelease(url), /ten redirects/)
  assert.equal(state.requests.length, 12)
})

test('corrupt, short, oversized and unavailable SDK downloads leave no destination or temporary files', async t => {
  const { state, url, root, destination } = await fixture(t)
  for (const bytes of [Buffer.alloc(archive.length), archive.subarray(1), Buffer.concat([archive, archive])]) {
    state.archive = bytes
    await assert.rejects(downloadSdkRelease(url, destination), /verification|exceeds its release size/)
    assert.deepEqual(await readdir(root), [])
  }
  state.routes.set(`/${state.manifest.files[0].name}`, (_, res) => { res.writeHead(503); res.end() })
  await assert.rejects(downloadSdkRelease(url, destination), /HTTP 503/)
  assert.deepEqual(await readdir(root), [])
  state.routes.set(`/${state.manifest.files[0].name}`, (_, res) => {
    res.writeHead(200, { 'content-length': archive.length })
    res.write(archive.subarray(0, 1))
    setImmediate(() => res.destroy())
  })
  await assert.rejects(downloadSdkRelease(url, destination), /terminated|fetch failed/)
  assert.deepEqual(await readdir(root), [])
})

test('existing and concurrently created download directories remain untouched', async t => {
  const { state, url, root, destination } = await fixture(t)
  await mkdir(destination)
  await writeFile(join(destination, 'author.txt'), 'keep')
  await assert.rejects(downloadSdkRelease(url, destination), /already exists/)
  assert.deepEqual(state.requests, [])
  assert.equal(await readFile(join(destination, 'author.txt'), 'utf8'), 'keep')
  await rm(destination, { recursive: true })
  state.routes.set(`/${state.manifest.files[0].name}`, async (_, res) => {
    await mkdir(destination)
    await writeFile(join(destination, 'author.txt'), 'concurrent work')
    res.end(archive)
  })
  await assert.rejects(downloadSdkRelease(url, destination), { code: 'EEXIST' })
  assert.deepEqual(await readdir(root), ['download'])
  assert.deepEqual(await readdir(destination), ['author.txt'])
  assert.equal(await readFile(join(destination, 'author.txt'), 'utf8'), 'concurrent work')
})

test('cancellation closes active download streams and removes temporary files', { timeout: 15_000 }, async t => {
  const { state, url, root, destination } = await fixture(t)
  const controller = new AbortController()
  let closed
  const disconnected = new Promise(resolve => { closed = resolve })
  state.routes.set(`/${state.manifest.files[0].name}`, (_, res) => {
    res.on('close', closed)
    res.write(archive.subarray(0, 1))
    controller.abort(new Error('cancelled by author'))
  })
  await assert.rejects(downloadSdkRelease(url, destination, { signal: controller.signal }), /cancelled by author/)
  await disconnected
  assert.deepEqual(await readdir(root), [])
})

test('CLI reports update status and a verified download without executing the downloaded bytes', async t => {
  const { root, url, destination } = await fixture(t)
  const project = await workspace(root, '0.1.0-alpha.10-dev.39')
  const checked = await execute(process.execPath, [cli, 'check-updates', project, url], { timeout: 15_000 })
  assert.equal(JSON.parse(checked.stdout).status, 'update-available')
  const downloaded = await execute(process.execPath, [cli, 'download-sdk', url, destination], { timeout: 15_000 })
  assert.deepEqual(await readFile(JSON.parse(downloaded.stdout).archive), archive)
  await assert.rejects(execute(process.execPath, [cli, 'download-sdk', url, destination]), error =>
    error.code === 1 && /already exists/.test(error.stderr))
  for (const args of [['check-updates'], ['download-sdk', url], ['check-updates', project, url, '--offline']]) {
    await assert.rejects(execute(process.execPath, [cli, ...args]), error => error.code === 1 && /Usage:/.test(error.stderr))
  }
})

test('CLI interruption exits 130 while preserving the project and removing an unfinished download', { timeout: 15_000 }, async t => {
  const { state, url, root, destination } = await fixture(t)
  const project = await workspace(root, version)
  const before = await readFile(join(project, '.rove-sdk/release.json'))
  let command
  state.routes.set(`/${state.manifest.files[0].name}`, (_, res) => {
    res.write(archive.subarray(0, 1))
    command.child.kill('SIGINT')
  })
  command = execute(process.execPath, [cli, 'download-sdk', url, destination], { timeout: 10_000 })
  await assert.rejects(command, error => error.code === 130 && /SDK download cancelled/.test(error.stderr))
  assert.deepEqual(await readdir(root), ['author'])
  state.routes.set('/release-manifest.json', (_, res) => {
    res.write('{')
    command.child.kill('SIGINT')
  })
  command = execute(process.execPath, [cli, 'check-updates', project, url], { timeout: 10_000 })
  await assert.rejects(command, error => error.code === 130 && /SDK update check cancelled/.test(error.stderr))
  assert.deepEqual(await readFile(join(project, '.rove-sdk/release.json')), before)
})
