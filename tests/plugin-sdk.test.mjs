import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { test } from 'node:test'
import { inventory } from '../packages/create-plugin/sdk.mjs'
import { verifySdkUpgrade } from './plugin-sdk-upgrade.mjs'
import { verifySdkReleaseDownload } from './plugin-sdk-release.mjs'

const repository = resolve('.')
const { version } = JSON.parse(await readFile(join(repository, 'package.json'), 'utf8'))

function run(executable, args, cwd, env = {}, started = () => {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd, env: { ...process.env, NODE_PATH: '', ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    const append = data => { output = (output + data).slice(-30000) }
    child.stdout.on('data', append); child.stderr.on('data', append)
    child.once('error', reject)
    child.once('close', (code, signal) => resolve({ code, signal, output }))
    started(child)
  })
}

function ok(result) { assert.equal(result.code, 0, result.output) }

test('the SDK archive creates, upgrades and builds portable plugins without a Rove checkout', { timeout: 480000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-sdk-consumer-'))
  const archives = join(root, 'release archives')
  const installer = join(root, 'standalone initializer')
  const author = join(root, 'plugin author')
  const relocated = join(root, 'relocated author')
  let passed = false
  await mkdir(installer)
  await writeFile(join(installer, 'package.json'), JSON.stringify({ name: 'sdk-consumer', private: true }))
  try {
    if (process.env.ROVE_TEST_SDK_ARCHIVE) {
      await mkdir(archives)
      const selected = resolve(process.env.ROVE_TEST_SDK_ARCHIVE)
      await cp(selected, join(archives, `rove-create-plugin-${version}.tgz`))
      await cp(selected + '.sha256', join(archives, `rove-create-plugin-${version}.tgz.sha256`))
    } else ok(await run(process.execPath, ['scripts/pack-plugin-sdk.mjs', archives], repository))
    const archive = join(archives, `rove-create-plugin-${version}.tgz`)
    const checksum = createHash('sha256').update(await readFile(archive)).digest('hex')
    assert.equal(await readFile(archive + '.sha256', 'utf8'), `${checksum}  ${basename(archive)}\n`)
    ok(await run('pnpm', ['add', '--ignore-scripts', archive], installer))
    const distribution = join(installer, 'node_modules/@rove/create-plugin')
    const cli = join(distribution, 'cli.mjs')
    const license = await readFile(join(repository, 'LICENSE'), 'utf8')
    assert.equal(JSON.parse(await readFile(join(distribution, 'package.json'), 'utf8')).license, 'MIT')
    assert.equal(await readFile(join(distribution, 'LICENSE'), 'utf8'), license)
    assert.ok(!(await realpath(distribution)).startsWith(repository))
    ok(await run('pnpm', ['--package', archive, 'dlx', 'rove-create-plugin', join(root, 'dlx author'), '--no-install'], root))
    const invalid = await run(process.execPath, [cli, join(root, 'invalid arguments'), '--unknown'], root)
    assert.equal(invalid.code, 1)
    assert.match(invalid.output, /Usage:/)
    ok(await run(process.execPath, [cli, author], root))
    const lock = await readFile(join(author, 'pnpm-lock.yaml'), 'utf8')
    assert.equal(lock, await readFile(join(distribution, 'template/pnpm-lock.yaml'), 'utf8'))
    assert.ok(!lock.includes(repository))
    assert.ok(!lock.includes(installer))
    const sdk = JSON.parse(await readFile(join(author, '.rove-sdk/release.json'), 'utf8'))
    assert.equal(await readFile(join(author, '.rove-sdk/LICENSE'), 'utf8'), license)
    assert.equal(sdk.roveVersion, version)
    assert.ok(sdk.packages.some(item => item.name === '@deepseek-ai/dsh-typert-generator'))
    assert.ok(sdk.packages.some(item => item.name === '@rove/plugin-tools'))

    const before = await readFile(join(author, 'package.json'), 'utf8')
    const exists = await run(process.execPath, [cli, author], root)
    assert.equal(exists.code, 1, exists.output)
    assert.match(exists.output, /Destination already exists/)
    assert.equal(await readFile(join(author, 'package.json'), 'utf8'), before)

    const deferred = join(root, 'install later')
    ok(await run(process.execPath, [cli, deferred, '--no-install'], root))
    await assert.rejects(readFile(join(deferred, 'node_modules/.modules.yaml')), { code: 'ENOENT' })
    assert.equal(await readFile(join(deferred, 'pnpm-lock.yaml'), 'utf8'), lock)

    // A damaged distribution must fail before creating the user's destination.
    const archivePath = join(distribution, 'template/.rove-sdk', sdk.packages[0].file)
    const original = await readFile(archivePath)
    const damaged = Buffer.from(original)
    damaged[damaged.length - 1] ^= 1
    await writeFile(archivePath, damaged)
    const refusedPath = join(root, 'corrupt SDK destination')
    const corrupt = await run(process.execPath, [cli, refusedPath, '--no-install'], root)
    assert.equal(corrupt.code, 1, corrupt.output)
    assert.match(corrupt.output, /integrity check failed/)
    await assert.rejects(realpath(refusedPath), { code: 'ENOENT' })
    await writeFile(archivePath, original)

    // An empty offline registry cache produces a real recoverable install failure.
    const failed = join(root, 'failed install')
    const offline = await run(process.execPath, [cli, failed, '--offline'], root, { npm_config_store_dir: join(root, 'empty store') })
    assert.equal(offline.code, 1, offline.output)
    assert.match(offline.output, /Workspace retained/)
    assert.equal(await readFile(join(failed, 'pnpm-lock.yaml'), 'utf8'), lock)
    ok(await run('pnpm', ['install', '--ignore-scripts', '--frozen-lockfile'], failed))

    if (process.platform !== 'win32') {
      // Hold a real registry request so cancellation exercises the owned pnpm
      // process, rather than merely interrupting template copying.
      const requested = Promise.withResolvers()
      const server = createServer(() => requested.resolve())
      await new Promise(done => server.listen(0, '127.0.0.1', done))
      let child
      const cancelledPath = join(root, 'cancelled install')
      const cancelled = run(process.execPath, [cli, cancelledPath], root, {
        npm_config_store_dir: join(root, 'cancelled store'),
        npm_config_registry: `http://127.0.0.1:${server.address().port}/`,
      }, process => { child = process })
      let timer
      try {
        await Promise.race([requested.promise, new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Initializer did not reach the registry')), 15000)
        })])
        child.kill('SIGTERM')
        const result = await cancelled
        assert.equal(result.code, 130, result.output)
        assert.match(result.output, /Workspace creation cancelled/)
        assert.match(result.output, /Workspace retained/)
        assert.equal(await readFile(join(cancelledPath, 'pnpm-lock.yaml'), 'utf8'), lock)
      } finally {
        clearTimeout(timer)
        child.kill('SIGTERM')
        server.closeAllConnections()
        await new Promise(done => server.close(done))
        await cancelled
      }
    }

    const legacy = join(root, 'legacy author')
    const migrated = join(root, 'migrated author')
    await cp(join(repository, 'tests/fixtures/legacy-sdk'), legacy, { recursive: true })
    const originalFiles = await inventory(legacy)
    const nested = await run(process.execPath, [cli, 'migrate', legacy, join(legacy, 'nested')], root)
    assert.equal(nested.code, 1, nested.output)
    assert.match(nested.output, /outside the original workspace/)
    ok(await run(process.execPath, [cli, 'migrate', legacy, migrated], root))
    assert.deepEqual(await inventory(legacy), originalFiles)
    const migration = JSON.parse(await readFile(join(migrated, '.rove-sdk/migration.json'), 'utf8'))
    assert.equal(migration.phase, 'built')
    assert.deepEqual(migration.remainingReferences, [])
    assert.ok(migration.changedFiles.includes('packages/example/counter/src/index.ts'))
    const migratedManifest = JSON.parse(await readFile(join(migrated, 'packages/example/counter/package.json'), 'utf8'))
    assert.equal(migratedManifest.peerDependencies['@deepseek-ai/cordis'], '4.0.2')
    assert.equal(migratedManifest.peerDependencies['@rove/cordis'], undefined)
    assert.ok(!(await readFile(join(migrated, 'packages/example/counter/src/index.ts'), 'utf8')).includes('@rove/cordis'))
    assert.match(await readFile(join(migrated, 'packages/example/counter/lib/typert.remote-client.d.ts'), 'utf8'), /increment: \(amount: number\)/)
    ok(await run('pnpm', ['install', '--ignore-scripts', '--offline', '--frozen-lockfile'], migrated))

    const broken = join(root, 'broken legacy')
    await cp(legacy, broken, { recursive: true })
    const brokenSource = join(broken, 'packages/example/counter/src/index.ts')
    await writeFile(brokenSource, (await readFile(brokenSource, 'utf8')).replace('private value = 0', 'private value: number = "broken"'))
    const failedMigration = join(root, 'migration to repair')
    const migrationFailure = await run(process.execPath, [cli, 'migrate', broken, failedMigration], root)
    assert.equal(migrationFailure.code, 1, migrationFailure.output)
    assert.match(migrationFailure.output, /Migration stopped during building/)
    assert.equal(JSON.parse(await readFile(join(failedMigration, '.rove-sdk/migration.json'), 'utf8')).phase, 'building')
    assert.match(await readFile(brokenSource, 'utf8'), /@rove\/cordis/)
    const repaired = join(failedMigration, 'packages/example/counter/src/index.ts')
    await writeFile(repaired, (await readFile(repaired, 'utf8')).replace('private value: number = "broken"', 'private value = 0'))
    ok(await run('pnpm', ['build'], failedMigration))

    const downloaded = await verifySdkReleaseDownload({ root, archive, cli, author, run, ok })
    const upgraded = await verifySdkUpgrade({ root, cli: downloaded.cli, distribution: downloaded.distribution, run, ok, checkUpdate: downloaded.checkUpdate })

    // The creator and release archives are no longer present when building.
    await rm(installer, { recursive: true, force: true })
    await rm(archives, { recursive: true, force: true })
    await rm(downloaded.installer, { recursive: true, force: true })
    await rm(downloaded.download, { recursive: true, force: true })
    ok(await run('pnpm', ['install', '--ignore-scripts', '--offline', '--frozen-lockfile'], upgraded.relocated))
    ok(await run('pnpm', ['build'], upgraded.relocated))
    const upgradedExports = join(root, 'upgraded exports')
    await mkdir(upgradedExports)
    ok(await run('pnpm', ['pack', '--pack-destination', upgradedExports], join(upgraded.relocated, upgraded.plugin)))
    assert.ok((await readFile(join(upgradedExports, 'rove-example-counter-0.1.0.tgz'))).length > 0)
    ok(await run('pnpm', ['build'], author))
    const library = 'packages/example/counter/lib'
    assert.match(await readFile(join(author, library, 'client.js'), 'utf8'), /window\.__ModuleLoader__\.load/)
    assert.match(await readFile(join(author, library, 'typert.remote-client.d.ts'), 'utf8'), /increment: \(amount: number\)/)
    assert.match(await readFile(join(author, library, 'typert.client.js'), 'utf8'), /exampleCounterView/)
    await cp(author, relocated, { recursive: true, filter: path =>
      !['node_modules', 'lib'].includes(basename(path)) && !path.endsWith('.tsbuildinfo') })
    ok(await run('pnpm', ['install', '--ignore-scripts', '--offline', '--frozen-lockfile'], relocated))
    ok(await run('pnpm', ['build'], relocated))
    for (const artifact of ['index.js', 'client.js', 'client.js.map', 'typert.host.js', 'typert.client.js', 'typert.remote-client.js']) {
      assert.equal(await readFile(join(relocated, library, artifact), 'utf8'), await readFile(join(author, library, artifact), 'utf8'), artifact)
    }
    const exports = join(root, 'plugin exports')
    await mkdir(exports)
    ok(await run('pnpm', ['pack', '--pack-destination', exports], join(relocated, 'packages/example/counter')))
    assert.ok((await readFile(join(exports, 'rove-example-counter-0.1.0.tgz'))).length > 0)
    passed = true
  } finally {
    if (passed) await rm(root, { recursive: true, force: true })
    else console.error(`SDK qualification evidence retained: ${root}`)
  }
})
