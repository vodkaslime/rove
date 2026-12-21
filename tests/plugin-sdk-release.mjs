import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'

async function withReleaseServer(manifest, bytes, action) {
  const alias = '/releases/latest/download/'
  const requests = []
  const server = createServer((req, res) => {
    requests.push(req.url)
    if (req.url === alias + 'release-manifest.json') {
      res.writeHead(302, { location: '/asset/manifest' }); res.end()
    } else if (req.url === '/asset/manifest') res.end(JSON.stringify(manifest))
    else if (req.url === alias + manifest.files[0].name) res.end(bytes)
    else { res.writeHead(404); res.end() }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${server.address().port}${alias}release-manifest.json`
  try { return await action({ url, requests, alias }) }
  finally {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
}

/** Check/download a real release archive and install its initializer independently. */
export async function verifySdkReleaseDownload({ root, archive, cli, author, run, ok }) {
  const bytes = await readFile(archive)
  const sdk = JSON.parse(await readFile(join(author, '.rove-sdk/release.json'), 'utf8'))
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const manifest = { schemaVersion: 1, version: sdk.roveVersion, harnessRevision: sdk.harnessRevision,
    files: [{ name: basename(archive), bytes: bytes.length, sha256 }] }
  const download = join(root, 'downloaded SDK')
  let selected
  await withReleaseServer(manifest, bytes, async ({ url, requests, alias }) => {
    const before = await readFile(join(author, '.rove-sdk/release.json'))
    const checked = await run(process.execPath, [cli, 'check-updates', author, url], root)
    ok(checked)
    const status = JSON.parse(checked.output)
    assert.equal(status.status, 'current')
    assert.equal(status.currentVersion, sdk.roveVersion)
    assert.equal(status.release.harnessRevision, sdk.harnessRevision)
    assert.deepEqual(requests, [alias + 'release-manifest.json', '/asset/manifest'])
    const downloaded = await run(process.execPath, [cli, 'download-sdk', url, download], root)
    ok(downloaded)
    selected = JSON.parse(downloaded.output).archive
    assert.equal(selected, join(download, basename(archive)))
    assert.deepEqual(await readFile(selected), bytes)
    assert.equal(await readFile(selected + '.sha256', 'utf8'), `${sha256}  ${basename(archive)}\n`)
    assert.equal(JSON.parse(await readFile(join(download, 'sdk-download.json'), 'utf8')).manifestUrl, url)
    assert.deepEqual(await readFile(join(author, '.rove-sdk/release.json')), before)
  })
  const installer = join(root, 'downloaded SDK initializer')
  await mkdir(installer)
  await writeFile(join(installer, 'package.json'), JSON.stringify({ name: 'downloaded-sdk-consumer', private: true }))
  ok(await run('pnpm', ['add', '--ignore-scripts', selected], installer))
  const distribution = join(installer, 'node_modules/@rove/create-plugin')
  assert.ok((await realpath(distribution)).startsWith(await realpath(installer)))
  const downloadedCli = join(distribution, 'cli.mjs')
  const checkUpdate = async (project, expectedVersion, expectedStatus) => withReleaseServer(manifest, bytes, async ({ url, requests, alias }) => {
    const metadata = join(project, '.rove-sdk/release.json')
    const before = await readFile(metadata)
    assert.equal(JSON.parse(before).roveVersion, expectedVersion)
    const checked = await run(process.execPath, [downloadedCli, 'check-updates', project, url], root)
    ok(checked)
    const result = JSON.parse(checked.output)
    assert.equal(result.currentVersion, expectedVersion)
    assert.equal(result.status, expectedStatus)
    assert.equal(result.release.version, sdk.roveVersion)
    assert.equal(result.release.harnessRevision, sdk.harnessRevision)
    assert.equal(result.release.sha256, sha256)
    assert.deepEqual(requests, [alias + 'release-manifest.json', '/asset/manifest'])
    assert.deepEqual(await readFile(metadata), before)
    console.log(`SDK release check: ${expectedVersion} -> ${sdk.roveVersion}: ${result.status}`)
  })
  console.log(`Downloaded SDK archive SHA-256: ${sha256}`)
  return { installer, download, distribution, cli: downloadedCli, checkUpdate }
}
