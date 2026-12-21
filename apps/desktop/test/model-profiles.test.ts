import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { Context } from '@deepseek-ai/cordis'
import { credentialKey, credentialRef } from '@deepseek-ai/dsh-credentials'
import { DesktopCredentials, type SecretEncryption } from '../electron/credentials.js'
import { createDesktopModels } from '../electron/model-profiles.js'
import type { ModelProfile } from '@rove/runtime'

/** Test codec only; production receives Electron safeStorage directly. */
function encryption(): SecretEncryption {
  const key = randomBytes(32)
  return {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString(value) {
      const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv)
      const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
      return Buffer.concat([iv, cipher.getAuthTag(), body])
    },
    decryptString(value) {
      const decipher = createDecipheriv('aes-256-gcm', key, value.subarray(0, 12))
      decipher.setAuthTag(value.subarray(12, 28))
      return Buffer.concat([decipher.update(value.subarray(28)), decipher.final()]).toString('utf8')
    },
  }
}
async function directory(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-model-profiles-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}

test('OS credential provider keeps secrets out of metadata and coordinates independent writers', async t => {
  const root = await directory(t), path = join(root, 'credentials.json'), codec = encryption()
  const roots = [new Context(), new Context()]
  t.after(async () => { await Promise.all(roots.map(ctx => ctx.fiber.dispose())) })
  for (const ctx of roots) await ctx.plugin(DesktopCredentials, { path, encryption: codec, platform: 'linux', environment: {} })
  const [a, b] = roots.map(ctx => ctx.credentials)
  const first = credentialRef('FIRST_API_KEY'), second = credentialRef('SECOND_API_KEY')
  await Promise.all([a!.set(first, 'secret-first'), b!.set(second, 'secret-second')])
  assert.equal((await a!.resolve(first))?.value, 'secret-first')
  assert.equal((await a!.resolve(second))?.value, 'secret-second')
  assert.deepEqual(await a!.describe(first), { configured: true, source: 'os', writable: true })
  assert.doesNotMatch(await readFile(path, 'utf8'), /secret-first|secret-second/)
  if (process.platform !== 'win32') assert.equal((await stat(path)).mode & 0o777, 0o600)
  const record = credentialKey('fixture', 'refresh')
  await a!.modifyRecord(record, async () => ({ kind: 'grant', payload: { generation: 0, token: 'grant-secret' } }))
  await Promise.all([a!, b!].map(provider => provider.modifyRecord(record, async current => {
    assert.equal(current?.kind, 'grant')
    const payload = (current as { payload: { generation: number; token: string } }).payload
    return { kind: 'grant', payload: { ...payload, generation: payload.generation + 1 } }
  })))
  assert.deepEqual(await b!.readRecord(record), { kind: 'grant', payload: { generation: 2, token: 'grant-secret' } })
  assert.doesNotMatch(JSON.stringify(await b!.listRecords()), /grant-secret|generation/)
  assert.doesNotMatch(await readFile(path, 'utf8'), /grant-secret/)
  const prototype = credentialRef('__proto__')
  assert.equal(await a!.resolve(prototype), undefined)
  await a!.set(prototype, 'prototype-secret')
  assert.equal((await b!.resolve(prototype))?.value, 'prototype-secret')
  await b!.unset(first)
  assert.equal(await a!.resolve(first), undefined)
  await b!.deleteRecord(record)
  assert.deepEqual(await a!.listRecords(), [])
})

test('basic-text fallback, locked encryption, environment overrides, and corrupt stores fail without plaintext writes', async t => {
  const root = await directory(t), path = join(root, 'credentials.json'), codec = encryption()
  const ctx = new Context()
  t.after(() => ctx.fiber.dispose())
  let backend = 'basic_text'
  await ctx.plugin(DesktopCredentials, { path, encryption: { ...codec, getSelectedStorageBackend: () => backend }, platform: 'linux', environment: { ENV_API_KEY: 'launch-secret' } })
  const ref = credentialRef('SAVED_API_KEY')
  await assert.rejects(ctx.credentials.set(ref, 'never-plaintext'), /storage is unavailable/)
  await assert.rejects(readFile(path), { code: 'ENOENT' })
  assert.deepEqual(await ctx.credentials.describe(credentialRef('ENV_API_KEY')), { configured: true, source: 'env', writable: false })
  await assert.rejects(ctx.credentials.set(credentialRef('ENV_API_KEY'), 'replacement'), /read-only/)
  backend = 'gnome_libsecret'
  await ctx.credentials.set(ref, 'saved-secret')
  const before = await readFile(path, 'utf8')
  backend = 'basic_text'
  assert.deepEqual(await ctx.credentials.describe(ref), { configured: true, source: 'os', writable: false })
  await assert.rejects(ctx.credentials.resolve(ref), /storage is unavailable/)
  assert.equal(await readFile(path, 'utf8'), before)
  backend = 'gnome_libsecret'
  await writeFile(path, 'broken-content-preserve-me')
  await assert.rejects(ctx.credentials.set(ref, 'do-not-overwrite'), /store is damaged/)
  assert.equal(await readFile(path, 'utf8'), 'broken-content-preserve-me')
})

async function manager(t: test.TestContext) {
  const root = await directory(t)
  const applied: Array<ModelProfile | null> = []
  const tested: ModelProfile[] = []
  const instances: Awaited<ReturnType<typeof createDesktopModels>>[] = []
  const options = { settingsPath: join(root, 'settings.json'), credentialsPath: join(root, 'credentials.json'), encryption: encryption(), platform: 'linux', environment: {},
    apply: async (profile: ModelProfile | null) => { applied.push(profile) }, test: async (profile: ModelProfile) => { tested.push(profile); return { ok: true as const, latencyMs: 1 } } }
  t.after(async () => { await Promise.all(instances.map(instance => instance.dispose())) })
  return { root, options, applied, tested, async open(overrides: Partial<typeof options> = {}) {
    const instance = await createDesktopModels({ ...options, ...overrides }); instances.push(instance); return instance
  } }
}
const profile = { name: 'Development', provider: 'compatible', model: 'fixture', endpoint: 'http://localhost:1234/v1', contextWindow: 65536, maxTokens: 4096, imageInput: true }

test('queued native model choices retain the admitting conversation while shared catalog writes remain application-wide', async t => {
  const root = await directory(t)
  const entered = Promise.withResolvers<void>(), released = Promise.withResolvers<void>()
  const applied: Array<{ model?: string; selectCurrent: boolean; targetSessionId?: string }> = []
  const instance = await createDesktopModels({ settingsPath: join(root, 'settings.json'), credentialsPath: join(root, 'credentials.json'),
    encryption: encryption(), platform: 'linux', environment: {},
    apply: async (profile, _catalog, selectCurrent, targetSessionId) => {
      if (targetSessionId === 'conversation-a') { entered.resolve(); await released.promise }
      applied.push({ model: profile?.model, selectCurrent, targetSessionId })
    },
    test: async () => ({ ok: true, latencyMs: 1 }),
  })
  t.after(() => instance.dispose())
  const first = instance.models.temporary({ ...profile, model: 'model-a' }, 'conversation-a')
  try {
    await entered.promise
    const second = instance.models.use({ profile: { ...profile, model: 'model-b' } }, 'conversation-b')
    released.resolve()
    await first; await second
    assert.deepEqual(applied.slice(-2), [
      { model: 'model-a', selectCurrent: true, targetSessionId: 'conversation-a' },
      { model: 'model-b', selectCurrent: true, targetSessionId: 'conversation-b' },
    ])
    const saved = await instance.models.save({ ...profile, revision: (await instance.models.snapshot()).revision, key: { action: 'remove' } })
    assert.equal(applied.at(-1)?.selectCurrent, false)
    assert.equal(applied.at(-1)?.targetSessionId, undefined)
    await instance.models.select(saved.id, saved.snapshot.revision, 'conversation-c')
    assert.deepEqual(applied.at(-1), { model: 'fixture', selectCurrent: true, targetSessionId: 'conversation-c' })
  } finally { released.resolve(); await first }
})

test('profiles preserve keys on edit, restart the selected model, reject stale writes, and support keyless endpoints', async t => {
  const f = await manager(t)
  let { models, dispose } = await f.open()
  const saved = await models.save({ ...profile, revision: (await models.snapshot()).revision, key: { action: 'replace', value: 'saved-profile-secret' } })
  assert.doesNotMatch(JSON.stringify(saved), /saved-profile-secret/)
  assert.doesNotMatch(await readFile(f.options.settingsPath, 'utf8'), /saved-profile-secret|apiKey/)
  assert.doesNotMatch(await readFile(f.options.credentialsPath, 'utf8'), /saved-profile-secret/)
  await assert.rejects(models.save({ ...profile, id: saved.id, revision: 0, key: { action: 'replace', value: 'stale-secret' } }), /changed since/)
  const appliedBefore = f.applied.length
  await assert.rejects(models.select(saved.id, 0), /changed/)
  assert.equal(f.applied.length, appliedBefore)
  await models.select(saved.id, saved.snapshot.revision)
  assert.equal(f.applied.at(-1)?.apiKey, 'saved-profile-secret')
  const edited = await models.save({ ...profile, name: 'Renamed', id: saved.id, revision: (await models.snapshot()).revision, key: { action: 'keep' } })
  await dispose()
  ;({ models, dispose } = await f.open())
  assert.equal((await models.snapshot()).active.source, 'saved')
  assert.equal(f.applied.at(-1)?.apiKey, 'saved-profile-secret')
  assert.equal((await models.snapshot()).profiles[0]?.name, 'Renamed')
  assert.equal(f.applied.at(-1)?.contextWindow, 65536)
  assert.equal(f.applied.at(-1)?.maxTokens, 4096)
  assert.equal(f.applied.at(-1)?.imageInput, true)
  assert.equal((await models.snapshot()).profiles[0]?.imageInput, true)
  assert.equal((await models.snapshot()).profiles[0]?.contextWindow, 65536)
  assert.equal((await models.test({ id: saved.id, profile: { ...profile, endpoint: 'http://different-host/v1' }, useSavedKey: true })).ok, false)
  assert.equal(f.tested.length, 0, 'a saved key must not be sent to a changed draft endpoint')
  await models.test({ id: saved.id })
  assert.equal(f.tested[0]?.apiKey, 'saved-profile-secret')
  const local = await models.save({ ...profile, name: 'Local', revision: (await models.snapshot()).revision, key: { action: 'keep' } })
  await models.select(local.id, local.snapshot.revision)
  assert.equal(f.applied.at(-1)?.apiKey, undefined)
  await models.remove(saved.id, (await models.snapshot()).revision)
  assert.equal((await models.snapshot()).profiles.length, 1)
  assert.ok(edited.id === saved.id)
})

test('failed credential writes remain reviewable and a missing or locked saved key never falls back to an unauthenticated request', async t => {
  const f = await manager(t)
  const failingCodec = { ...f.options.encryption, encryptString: () => { throw new Error('platform failure') } }
  let instance = await f.open({ encryption: failingCodec })
  const failed = await instance.models.save({ ...profile, revision: 0, key: { action: 'replace', value: 'new-secret' } })
  assert.match(failed.credentialError ?? '', /encryption failed/)
  assert.equal(failed.snapshot.profiles[0]?.credential.configured, false)
  const before = f.applied.length
  await assert.rejects(instance.models.select(failed.id, failed.snapshot.revision), /saved API key is missing/)
  assert.equal(f.applied.length, before)
  await instance.dispose()
  instance = await f.open()
  const repaired = await instance.models.save({ ...profile, id: failed.id, revision: (await instance.models.snapshot()).revision, key: { action: 'replace', value: 'repaired-secret' } })
  await instance.models.select(repaired.id, repaired.snapshot.revision)
  await instance.dispose()
  instance = await f.open({ encryption: { ...f.options.encryption, isEncryptionAvailable: () => false } })
  assert.equal(f.applied.at(-1), null)
  assert.match((await instance.models.snapshot()).warning ?? '', /storage is unavailable/)
  await instance.models.temporary({ ...profile, apiKey: 'memory-only-secret' })
  assert.equal(f.applied.at(-1)?.apiKey, 'memory-only-secret')
  assert.doesNotMatch(await readFile(f.options.credentialsPath, 'utf8'), /memory-only-secret/)
  await instance.dispose()
  await rm(f.options.credentialsPath)
  instance = await f.open()
  assert.equal(f.applied.at(-1), null)
  assert.match((await instance.models.snapshot()).warning ?? '', /saved API key is missing/)
})
