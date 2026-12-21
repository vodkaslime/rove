import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { access, cp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'

async function sourceInventory(root, prefix = '') {
  const files = []
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue
    const path = join(root, entry.name), name = prefix + entry.name
    if (entry.isDirectory()) files.push(...await sourceInventory(path, name + '/'))
    else files.push({ path: name, sha256: createHash('sha256').update(await readFile(path)).digest('hex') })
  }
  return files.sort((a, b) => a.path.localeCompare(b.path))
}

/** Exercise the distributed updater on an edited, compiled author workspace. */
export async function verifySdkUpgrade({ root, cli, distribution, run, ok, checkUpdate }) {
  let predecessor = cli
  if (process.env.ROVE_TEST_PREVIOUS_SDK) {
    const archive = resolve(process.env.ROVE_TEST_PREVIOUS_SDK)
    const hash = createHash('sha256').update(await readFile(archive)).digest('hex')
    assert.equal(await readFile(archive + '.sha256', 'utf8'), `${hash}  ${basename(archive)}\n`)
    const installer = join(root, 'previous SDK initializer')
    await mkdir(installer)
    await writeFile(join(installer, 'package.json'), JSON.stringify({ name: 'previous-sdk', private: true }))
    ok(await run('pnpm', ['add', '--ignore-scripts', archive], installer))
    predecessor = join(installer, 'node_modules/@rove/create-plugin/cli.mjs')
    console.log(`Previous SDK archive SHA-256: ${hash}`)
  }
  const source = join(root, 'edited SDK author')
  const upgraded = join(root, 'upgraded SDK author')
  ok(await run(process.execPath, [predecessor, source], root))
  const plugin = 'packages/example/counter'
  const host = join(plugin, 'src/index.ts')
  const manifestPath = join(source, 'package.json')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  manifest.devDependencies.picocolors = '1.1.1'
  manifest.pnpm.overrides.picocolors = '1.1.1'
  manifest.scripts['check:author'] = 'node --version'
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
  const hostSource = (await readFile(join(source, host), 'utf8')).replace('private value = 0', 'private value = 7')
  assert.match(hostSource, /private value = 7/)
  await writeFile(join(source, host), hostSource)
  await mkdir(join(source, plugin, 'src/lib'))
  await writeFile(join(source, plugin, 'src/lib/author.ts'), 'export const authorNote = "Keep this source"\n')
  await writeFile(join(source, '.rove-sdk/author-notes.txt'), 'Keep this custom SDK note.\n')
  await writeFile(join(source, plugin, 'src/author.bin'), Buffer.from([0, 255, 1, 128]))
  ok(await run('pnpm', ['install', '--ignore-scripts', '--no-frozen-lockfile'], source))
  ok(await run('pnpm', ['build'], source))
  await writeFile(join(source, plugin, 'lib/obsolete.js'), 'export const stale = true\n')
  // An unused package previously owned by the SDK must not remain in the copy.
  const releasePath = join(source, '.rove-sdk/release.json')
  const previous = JSON.parse(await readFile(releasePath, 'utf8'))
  const beforeCheck = await sourceInventory(source)
  await checkUpdate(source, previous.roveVersion, process.env.ROVE_TEST_PREVIOUS_SDK ? 'update-available' : 'current')
  assert.deepEqual(await sourceInventory(source), beforeCheck)
  previous.packages.push({ name: '@example/obsolete-sdk-fixture', version: '0.0.0', file: 'obsolete-sdk-fixture.tgz' })
  await writeFile(join(source, '.rove-sdk/obsolete-sdk-fixture.tgz'), 'unused recorded SDK fixture\n')
  await writeFile(releasePath, JSON.stringify(previous, null, 2) + '\n')
  const before = await sourceInventory(source)

  const licensePath = join(source, '.rove-sdk/LICENSE')
  const license = await readFile(licensePath).catch(error => { if (error.code !== 'ENOENT') throw error })
  const licenseDestination = join(root, 'changed license upgrade')
  await writeFile(licensePath, 'Author license changes must not be overwritten.\n')
  const licenseCollision = await run(process.execPath, [cli, 'upgrade', source, licenseDestination], root)
  assert.equal(licenseCollision.code, 1, licenseCollision.output)
  assert.match(licenseCollision.output, /overwrite an unowned file: \.rove-sdk\/LICENSE/)
  assert.equal(await readFile(licensePath, 'utf8'), 'Author license changes must not be overwritten.\n')
  await assert.rejects(access(licenseDestination), { code: 'ENOENT' })
  if (license) await writeFile(licensePath, license)
  else await rm(licensePath)
  assert.deepEqual(await sourceInventory(source), before)

  const nested = await run(process.execPath, [cli, 'upgrade', source, join(source, 'nested')], root)
  assert.equal(nested.code, 1, nested.output)
  assert.match(nested.output, /outside the original workspace/)
  const occupied = join(root, 'occupied upgrade')
  await mkdir(occupied)
  await writeFile(join(occupied, 'keep.txt'), 'Retain the destination.\n')
  const refused = await run(process.execPath, [cli, 'upgrade', source, occupied], root)
  assert.equal(refused.code, 1, refused.output)
  assert.match(refused.output, /Destination already exists/)
  assert.equal(await readFile(join(occupied, 'keep.txt'), 'utf8'), 'Retain the destination.\n')
  const ownership = await readFile(releasePath)
  const unowned = structuredClone(previous)
  // Keep required metadata while removing another archive's ownership record.
  const collided = previous.packages.find(item => item.name !== '@rove/plugin-tools' && item.name !== '@example/obsolete-sdk-fixture')
  unowned.packages = previous.packages.filter(item => item.name !== collided.name)
  await writeFile(releasePath, JSON.stringify(unowned))
  const collision = await run(process.execPath, [cli, 'upgrade', source, join(root, 'SDK archive collision')], root)
  assert.equal(collision.code, 1, collision.output)
  assert.match(collision.output, /overwrite an unowned file/)
  await writeFile(releasePath, ownership)
  if (process.platform !== 'win32') {
    await symlink(join(source, host), join(source, 'linked-source.ts'))
    const linked = await run(process.execPath, [cli, 'upgrade', source, join(root, 'linked upgrade')], root)
    assert.equal(linked.code, 1, linked.output)
    assert.match(linked.output, /does not follow source links/)
    await rm(join(source, 'linked-source.ts'))
  }

  ok(await run(process.execPath, [cli, 'upgrade', source, upgraded, '--offline'], root))
  assert.deepEqual(await sourceInventory(source), before)
  const report = JSON.parse(await readFile(join(upgraded, '.rove-sdk/upgrade.json'), 'utf8'))
  assert.equal(report.phase, 'built')
  assert.equal(report.previousSdk.roveVersion, previous.roveVersion)
  assert.ok(report.omittedFiles.includes('.rove-sdk/obsolete-sdk-fixture.tgz'))
  assert.ok(report.omittedFiles.includes(plugin + '/lib'))
  assert.equal(await readFile(join(upgraded, host), 'utf8'), hostSource)
  assert.equal(await readFile(join(upgraded, plugin, 'src/lib/author.ts'), 'utf8'), 'export const authorNote = "Keep this source"\n')
  assert.deepEqual(await readFile(join(upgraded, plugin, 'src/author.bin')), Buffer.from([0, 255, 1, 128]))
  assert.equal(await readFile(join(upgraded, '.rove-sdk/author-notes.txt'), 'utf8'), 'Keep this custom SDK note.\n')
  await assert.rejects(readFile(join(upgraded, '.rove-sdk/obsolete-sdk-fixture.tgz')), { code: 'ENOENT' })
  await assert.rejects(readFile(join(upgraded, plugin, 'lib/obsolete.js')), { code: 'ENOENT' })
  const updatedManifest = JSON.parse(await readFile(join(upgraded, 'package.json'), 'utf8'))
  assert.equal(updatedManifest.devDependencies.picocolors, '1.1.1')
  assert.equal(updatedManifest.pnpm.overrides.picocolors, '1.1.1')
  assert.equal(updatedManifest.scripts['check:author'], 'node --version')
  const selected = JSON.parse(await readFile(join(distribution, 'template/.rove-sdk/release.json'), 'utf8'))
  assert.deepEqual(JSON.parse(await readFile(join(upgraded, '.rove-sdk/release.json'), 'utf8')), selected)
  const upgradedBeforeCheck = await sourceInventory(upgraded)
  await checkUpdate(upgraded, selected.roveVersion, 'current')
  assert.deepEqual(await sourceInventory(upgraded), upgradedBeforeCheck)
  assert.deepEqual(await readFile(join(upgraded, '.rove-sdk/LICENSE')), await readFile(join(distribution, 'template/.rove-sdk/LICENSE')))
  for (const item of selected.packages) {
    assert.deepEqual(await readFile(join(upgraded, '.rove-sdk', item.file)), await readFile(join(distribution, 'template/.rove-sdk', item.file)))
  }
  assert.match(await readFile(join(upgraded, plugin, 'lib/typert.remote-client.d.ts'), 'utf8'), /increment: \(amount: number\)/)
  ok(await run('pnpm', ['install', '--ignore-scripts', '--offline', '--frozen-lockfile'], upgraded))

  const failed = join(root, 'offline upgrade')
  const offline = await run(process.execPath, [cli, 'upgrade', source, failed, '--offline'], root,
    { npm_config_store_dir: join(root, 'empty upgrade store') })
  assert.equal(offline.code, 1, offline.output)
  assert.match(offline.output, /Upgrade stopped during installing/)
  assert.equal(JSON.parse(await readFile(join(failed, '.rove-sdk/upgrade.json'), 'utf8')).phase, 'installing')
  assert.deepEqual(await sourceInventory(source), before)
  ok(await run('pnpm', ['install', '--ignore-scripts', '--no-frozen-lockfile'], failed))
  ok(await run('pnpm', ['build'], failed))

  if (process.platform !== 'win32') {
    const requested = Promise.withResolvers()
    const server = createServer(() => requested.resolve())
    await new Promise(done => server.listen(0, '127.0.0.1', done))
    const cancelledPath = join(root, 'cancelled SDK upgrade')
    let child, timer
    const cancelled = run(process.execPath, [cli, 'upgrade', source, cancelledPath], root, {
      npm_config_store_dir: join(root, 'cancelled upgrade store'),
      npm_config_registry: `http://127.0.0.1:${server.address().port}/`,
    }, process => { child = process })
    try {
      await Promise.race([requested.promise, new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('SDK upgrade did not reach the registry')), 15000)
      })])
      child.kill('SIGTERM')
      const result = await cancelled
      assert.equal(result.code, 130, result.output)
      assert.match(result.output, /SDK upgrade cancelled/)
      assert.match(result.output, /Upgrade stopped during installing/)
      assert.equal(JSON.parse(await readFile(join(cancelledPath, '.rove-sdk/upgrade.json'), 'utf8')).phase, 'installing')
      assert.deepEqual(await sourceInventory(source), before)
    } finally {
      clearTimeout(timer)
      child.kill('SIGTERM')
      server.closeAllConnections()
      await new Promise(done => server.close(done))
      await cancelled
    }
  }

  const broken = join(root, 'broken SDK author')
  await cp(source, broken, { recursive: true, filter: path => basename(path) !== 'node_modules' })
  await writeFile(join(broken, host), hostSource.replace('private value = 7', 'private value: number = "broken"'))
  const brokenBefore = await sourceInventory(broken)
  const failedBuild = join(root, 'upgrade to repair')
  const buildFailure = await run(process.execPath, [cli, 'upgrade', broken, failedBuild, '--offline'], root)
  assert.equal(buildFailure.code, 1, buildFailure.output)
  assert.match(buildFailure.output, /Upgrade stopped during building/)
  assert.equal(JSON.parse(await readFile(join(failedBuild, '.rove-sdk/upgrade.json'), 'utf8')).phase, 'building')
  assert.deepEqual(await sourceInventory(broken), brokenBefore)
  await writeFile(join(failedBuild, host), hostSource)
  ok(await run('pnpm', ['build'], failedBuild))

  // The upgraded project remains independent after both its predecessor and
  // source checkout disappear. The caller also removes the initializer.
  await rm(source, { recursive: true, force: true })
  const relocated = join(root, 'relocated upgraded SDK')
  await cp(upgraded, relocated, { recursive: true, filter: path => basename(path) !== 'node_modules' })
  await rm(upgraded, { recursive: true, force: true })
  return { relocated, plugin }
}
