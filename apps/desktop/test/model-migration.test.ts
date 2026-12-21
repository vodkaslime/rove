import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import { modelRoute, type ModelProfile } from '@rove/runtime/model-profile'
import { createDesktopRuntime } from '../../../packages/runtime/test/desktop-runtime.js'
import { createDesktopModels } from '../electron/model-profiles.js'
import { prepareModelMigration, migrateModelProfile } from '../electron/model-migration.js'
import { planningFixture } from '../../../tests/planning-fixture.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-model-migration-'))
  const server = await planningFixture()
  const settingsPath = join(root, 'settings.json'), credentialsPath = join(root, 'credentials.json')
  let runtime = await createDesktopRuntime({ rootDir: root, profile: null, deferSessionStart: true, composition: { settingsPath } })
  const encryptionKey = randomBytes(32)
  let locked = false, failRetirement = false, failSharedWrite = false
  const encryption = {
    isEncryptionAvailable: () => !locked, getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString(value: string) {
      const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', encryptionKey, iv)
      const body = Buffer.concat([cipher.update(value), cipher.final()])
      return Buffer.concat([iv, cipher.getAuthTag(), body])
    },
    decryptString(value: Buffer) {
      const decipher = createDecipheriv('aes-256-gcm', encryptionKey, value.subarray(0, 12))
      decipher.setAuthTag(value.subarray(12, 28))
      return Buffer.concat([decipher.update(value.subarray(28)), decipher.final()]).toString()
    },
  }
  const manager = await createDesktopModels({ settingsPath, credentialsPath, encryption, platform: 'linux', environment: {},
    apply: async (profile, catalog, select) => {
      await runtime.ctx.model.configure(profile, catalog)
      if (select && profile) await runtime.ctx.agentDefaultModel.saveSelection({ provider: catalog.selectedId ? modelRoute(catalog.selectedId) : 'rove', model: profile.model })
    },
    test: async () => ({ ok: true, latencyMs: 0 }),
    migration: {
      review: async id => ({ ...prepareModelMigration(runtime.ctx, id), settingsPath, credentialsPath: join(root, '.credentials.yaml') }),
      move: async (id, profile, revision) => {
        if (failSharedWrite) throw new Error('Fixture shared provider unavailable')
        const result = await migrateModelProfile(runtime.ctx, id, profile, revision)
        if (failRetirement) await manager.ctx.settings.mutate('rove-models', [{ op: 'set', path: ['profiles', id, 'name'], value: 'Changed during migration' }])
        return result
      },
    },
  })
  t.after(async () => { await manager.dispose(); await runtime.dispose(); await server.close(); await rm(root, { recursive: true, force: true }) })
  const source: ModelProfile = { provider: 'fixture', model: 'migration', endpoint: server.endpoint, apiKey: 'fixture-migration-secret', contextWindow: 32768, maxTokens: 2048, imageInput: true }
  const saved = await manager.models.save({ ...source, name: 'Shared development', revision: 0, key: { action: 'replace', value: source.apiKey! } })
  await manager.models.select(saved.id, saved.snapshot.revision)
  const originalCredentials = await readFile(join(root, '.credentials.yaml'), 'utf8')
  const review = async () => manager.models.reviewMigration(saved.id, (await manager.models.snapshot()).revision)
  const move = async () => {
    const revision = (await manager.models.snapshot()).revision
    const checked = await manager.models.reviewMigration(saved.id, revision)
    return manager.models.migrate(saved.id, revision, checked.providerRevision, true)
  }
  return { root, settingsPath, credentialsPath, originalCredentials, manager, source, id: saved.id, review, move,
    get ctx() { return runtime.ctx },
    setLocked(value: boolean) { locked = value }, setRetirementFailure(value: boolean) { failRetirement = value }, setSharedFailure(value: boolean) { failSharedWrite = value },
    async start() { await runtime.startSession() },
    async restart(sessionId: string) {
      await runtime.dispose()
      // Deliberately do not mount the native credential provider or catalog.
      runtime = await createDesktopRuntime({ rootDir: root, resumeSessionId: sessionId, profile: null, deferSessionStart: true, composition: { settingsPath } })
      await runtime.ctx.model.configure(null)
      await runtime.startSession()
    },
  }
}

test('moving a native profile retains its route, capabilities, default and canonical history without the desktop vault', { timeout: 30000 }, async t => {
  const f = await fixture(t)
  await f.start()
  await f.ctx.agent.run('Before migration')
  const session = f.ctx.agent.native().id, route = modelRoute(f.id)
  const review = await f.review()
  assert.equal(review.settingsPath, f.settingsPath)
  assert.equal(await readFile(join(f.root, '.credentials.yaml'), 'utf8'), f.originalCredentials)
  const moved = await f.move()
  assert.equal(moved.warning, undefined)
  assert.equal(moved.route, route)
  assert.deepEqual(moved.snapshot.profiles, [])
  assert.equal(f.ctx.agentDefaultModel.currentSelection().provider, route)
  const settings = JSON.parse(await readFile(f.settingsPath, 'utf8'))
  const profile = settings['llm-pi-ai'].providers[route]
  assert.equal(profile.models.length, 1)
  assert.equal(profile.models[0].id, 'migration')
  assert.deepEqual(profile.models[0].input, ['text', 'image'])
  assert.equal(profile.models[0].contextWindow, 32768)
  assert.equal(profile.models[0].maxTokens, 2048)
  assert.equal((await f.ctx.credentials.resolve(credentialRef(profile.apiKeyEnv)))?.value, f.source.apiKey)
  assert.doesNotMatch(JSON.stringify(settings), /fixture-migration-secret/)
  assert.doesNotMatch(JSON.stringify(moved), /fixture-migration-secret/)
  assert.doesNotMatch(await readFile(f.credentialsPath, 'utf8'), /fixture-migration-secret/)
  assert.deepEqual(JSON.parse(await readFile(f.credentialsPath, 'utf8')).refs, [])
  if (process.platform !== 'win32') assert.equal((await stat(join(f.root, '.credentials.yaml'))).mode & 0o777, 0o600)
  await f.ctx.agent.run('After migration')
  await f.restart(session)
  await f.ctx.agent.run('Continue without Electron')
  assert.equal(f.ctx.agent.native().session.requestHeader()?.config.provider, route)
  assert.match(JSON.stringify(f.ctx.agent.native().session.snapshotEvents()), /Before migration/)
  assert.doesNotMatch(JSON.stringify(f.ctx.agent.native().session.snapshotEvents()), /fixture-migration-secret/)
})

test('migration requires confirmation and current native/provider revisions and refuses locked keys or custom overrides', async t => {
  const f = await fixture(t)
  const snapshot = await f.manager.models.snapshot(), review = await f.review()
  await assert.rejects(f.manager.models.migrate(f.id, snapshot.revision, review.providerRevision, false), /Confirm/)
  await assert.rejects(f.manager.models.migrate(f.id, 0, review.providerRevision, true), /profiles changed/)
  f.setLocked(true)
  await assert.rejects(f.move(), /storage is unavailable/)
  f.setLocked(false)
  await f.ctx.settings.mutate('llm-pi-ai', [{ op: 'set', path: ['providers', 'unrelated'], value: { api: 'openai-completions', baseURL: f.source.endpoint, models: [{ id: 'another' }] } }])
  await assert.rejects(f.manager.models.migrate(f.id, snapshot.revision, review.providerRevision, true), /Models settings changed/)
  await f.ctx.settings.mutate('llm-pi-ai', [{ op: 'set', path: ['providers', modelRoute(f.id), 'baseURL'], value: 'https://example.invalid/v1' }])
  await assert.rejects(f.review(), /custom Models settings/)
  assert.equal((await f.manager.models.snapshot()).profiles.length, 1)
  assert.equal(await readFile(join(f.root, '.credentials.yaml'), 'utf8'), f.originalCredentials)
})

test('failed shared writes retain the native profile and partial retirement can finish without replacing the shared route', async t => {
  const f = await fixture(t)
  f.setSharedFailure(true)
  await assert.rejects(f.move(), /shared provider unavailable/)
  assert.equal((await f.manager.models.snapshot()).profiles.length, 1)
  f.setSharedFailure(false); f.setRetirementFailure(true)
  const partial = await f.move()
  assert.match(partial.warning!, /encrypted profile was retained/)
  assert.equal(partial.snapshot.profiles.length, 1)
  const shared = JSON.parse(await readFile(f.settingsPath, 'utf8'))['llm-pi-ai']
  f.setRetirementFailure(false)
  const moved = await f.move()
  assert.equal(moved.warning, undefined)
  assert.equal(moved.snapshot.profiles.length, 0)
  assert.deepEqual(JSON.parse(await readFile(f.settingsPath, 'utf8'))['llm-pi-ai'], shared)
})

test('a preexisting different shared key is never overwritten by migration', async t => {
  const f = await fixture(t)
  const ref = credentialRef(`${modelRoute(f.id).toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_API_KEY`)
  await f.ctx.credentials.set(ref, 'another-secret')
  await assert.rejects(f.move(), /different shared credential/)
  assert.equal((await f.ctx.credentials.resolve(ref))?.value, 'another-secret')
  assert.equal((await f.manager.models.snapshot()).profiles.length, 1)
  assert.equal(f.ctx.settings.describe().find(row => row.ns === 'llm-pi-ai')?.user, undefined)
})

test('moving a keyless profile retains another native default and both model routes', async t => {
  const f = await fixture(t)
  const local = await f.manager.models.save({ ...f.source, name: 'Local endpoint', model: 'local-model',
    revision: (await f.manager.models.snapshot()).revision, key: { action: 'remove' } })
  const review = await f.manager.models.reviewMigration(local.id, local.snapshot.revision)
  const moved = await f.manager.models.migrate(local.id, local.snapshot.revision, review.providerRevision, true)
  assert.equal(moved.warning, undefined)
  assert.deepEqual(moved.snapshot.profiles.map(profile => profile.id), [f.id])
  assert.equal(moved.snapshot.active.id, f.id)
  assert.equal(f.ctx.agentDefaultModel.currentSelection().provider, modelRoute(f.id))
  assert.deepEqual(f.ctx.llm.listProviders().map(provider => provider.id).sort(), [modelRoute(f.id), modelRoute(local.id)].sort())
  await f.start()
  await f.ctx.sessionController.selectModel({ sessionId: f.ctx.agent.native().id, provider: modelRoute(local.id), model: 'local-model' })
  await f.ctx.agent.run('Use the moved local endpoint')
  assert.equal(f.ctx.agent.native().session.requestHeader()?.config.provider, modelRoute(local.id))
})
