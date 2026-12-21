import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { cliInteractions } from '../../../tests/cli-interactions.mjs'
import { fixture, sdkClient, acpClient } from '../../../tests/automation-scenarios.mjs'
import { savedModels, secrets, keyRef } from '../../../tests/cli-models.mjs'

const secretPattern = new RegExp(Object.values(secrets).join('|'))
const connection = route => ({ path: `/v1/${route}/chat/completions`, authorization: `Bearer ${secrets[route]}` })
const prepare = options => input => savedModels(input, options)

async function assertPrivate(f) {
  assert.doesNotMatch(f.output ?? `${f.stdout}\n${f.stderr}`, secretPattern)
  assert.doesNotMatch(JSON.stringify(f.requests), secretPattern)
  const history = join(f.root, 'application', 'history')
  for (const path of await readdir(history, { recursive: true })) {
    if (path.endsWith('.jsonl')) assert.doesNotMatch(await readFile(join(history, path), 'utf8'), secretPattern)
  }
}

test('saved CLI providers use their own credentials and retain pending and used routes across restart', { timeout: 45000 }, async t => {
  const f = await cliInteractions(t, { prepare: prepare({ defaultProvider: 'alpha' }) })
  assert.match(f.output, /Model: alpha\/fixture/)
  let mark = f.send('/models'); await f.until('Saved beta', mark)
  mark = f.send('Use the saved default.'); await f.until('INTERACTION_DONE', mark)
  assert.deepEqual(f.connections, [connection('alpha')])
  mark = f.send('/model beta fixture'); await f.until('"provider": "beta"', mark)
  await f.exit()
  // Change the future default; this Session's pending choice must win before its first beta request.
  const cold = await cliInteractions(t, { root: f.root, sessionId: f.sessionId, prepare: prepare({ defaultProvider: 'alpha' }) })
  assert.match(cold.output, /Model: beta\/fixture/)
  mark = cold.send('Use my pending selection.'); await cold.until('INTERACTION_DONE', mark)
  assert.deepEqual(cold.connections, [connection('beta')])
  assert.match(JSON.stringify(cold.requests[0].messages), /Use the saved default/)
  await cold.exit()
  const used = await cliInteractions(t, { root: f.root, sessionId: f.sessionId, prepare: prepare({}) })
  assert.match(used.output, /Model: beta\/fixture/)
  mark = used.send('Keep this conversation on its last used connection.'); await used.until('INTERACTION_DONE', mark)
  assert.deepEqual(used.connections, [connection('beta')])
  await used.exit()
  const fresh = await cliInteractions(t, { root: f.root, prepare: prepare({}) })
  assert.match(fresh.output, /Model: alpha\/fixture/)
  mark = fresh.send('/model beta fixture'); await fresh.until('"provider": "beta"', mark)
  await fresh.exit()
  const next = await cliInteractions(t, { root: f.root, prepare: prepare({}) })
  assert.match(next.output, /Model: beta\/fixture/, 'Selecting a model also saves the original future default')
  await next.exit()
  for (const row of [f, cold, used, fresh, next]) await assertPrivate(row)
  assert.doesNotMatch(await readFile(join(f.root, 'configuration/settings.json'), 'utf8'), secretPattern)
})

test('saved CLI routes fail explicitly when removed or missing a credential and recover only after an explicit selection', { timeout: 45000 }, async t => {
  const f = await cliInteractions(t, { prepare: prepare({ defaultProvider: 'alpha', defaultPath: true }) })
  let mark = f.send('Record the original connection.'); await f.until('INTERACTION_DONE', mark)
  await f.exit()
  const removed = await cliInteractions(t, { root: f.root, sessionId: f.sessionId,
    prepare: prepare({ defaultProvider: 'beta', omitProvider: 'alpha', defaultPath: true }) })
  mark = removed.send('Do not silently switch this conversation.'); await removed.until('Agent error:', mark)
  assert.equal(removed.requests.length, 0)
  assert.match(removed.output.slice(mark), /alpha/)
  mark = removed.send('/model beta fixture'); await removed.until('"provider": "beta"', mark)
  mark = removed.send('Continue with the explicitly selected provider.'); await removed.until('INTERACTION_DONE', mark)
  assert.deepEqual(removed.connections, [connection('beta')])
  await removed.exit()
  const missing = await cliInteractions(t, { root: f.root, sessionId: f.sessionId,
    prepare: prepare({ defaultProvider: 'alpha', omitCredential: 'beta', defaultPath: true }),
    env: { OPENAI_API_KEY: 'unrelated-ambient-fixture-key' } })
  mark = missing.send('Do not borrow an ambient key.'); await missing.until('no credential for provider route "beta"', mark)
  assert.equal(missing.requests.length, 0)
  assert.match(missing.output.slice(mark), new RegExp(keyRef('beta')))
  mark = missing.send('/model alpha fixture'); await missing.until('"provider": "alpha"', mark)
  mark = missing.send('Recover using a configured connection.'); await missing.until('INTERACTION_DONE', mark)
  assert.deepEqual(missing.connections, [connection('alpha')])
  await missing.exit()
  for (const row of [f, removed, missing]) await assertPrivate(row)
  assert.doesNotMatch(await readFile(join(f.root, 'application/settings.json'), 'utf8'), secretPattern)
})

test('interactive CLI missing original Session services fails and disposes its preparing root', { timeout: 20000 }, async t => {
  const f = await cliInteractions(t, { startupFailure: true, async prepare({ root }) {
    const path = join(root, 'without-controller.yml')
    await writeFile(path, JSON.stringify([{ id: 'session-controller', disabled: true }]))
    return { ROVE_CONFIG_PATCH: path }
  } })
  assert.deepEqual(await f.ended, { code: 1, signal: null }, f.output)
  assert.match(f.output, /requires the original sessionController service/)
  assert.deepEqual((await readdir(join(f.root, 'temporary'))).filter(name => name.startsWith('rove-composition-')), [])
})

test('unconfigured CLI reports unavailable Agent execution while manual module commands remain usable', { timeout: 20000 }, async t => {
  const f = await cliInteractions(t, { env: { ROVE_MODEL: null, ROVE_API_KEY: null, ROVE_BASE_URL: null, ROVE_PROVIDER: null } })
  let mark = f.send('Create a CPU monitor module.')
  await f.until('Agent error:', mark)
  assert.equal(f.requests.length, 0)
  assert.deepEqual(await readdir(join(f.root, '.rove/modules')), [])
  mark = f.send('/module create manual-note note Created by an explicit command')
  await f.until('manual-note', mark)
  const manifest = JSON.parse(await readFile(join(f.root, '.rove/modules/manual-note/module.json'), 'utf8'))
  assert.equal(manifest.description, 'Created by an explicit command')
  await f.exit()
})

test('SDK initializes explicitly against saved provider settings with no environment model', { timeout: 25000 }, async t => {
  const f = await fixture(t, 'sdk', { prepare: prepare({ defaultProvider: 'alpha' }) }), client = sdkClient(f)
  t.after(() => client.transport.close())
  await assert.rejects(client.transport.request('initialize', { cwd: f.root, provider: 'missing', model: 'fixture' }))
  await client.transport.request('initialize', { cwd: f.root, provider: 'beta', model: 'fixture' })
  await client.prompt('saved-provider-sdk', 'use saved beta')
  assert.deepEqual(f.connections, [connection('beta')])
  await client.transport.request('shutdown', {}); await f.cleanExit()
  await assertPrivate(f)
})

test('ACP uses saved defaults and exposes both provider routes while a resumed session keeps its logged selection', { timeout: 35000 }, async t => {
  const f = await fixture(t, 'acp', { prepare: prepare({ defaultProvider: 'alpha' }) }), client = acpClient(f)
  await client.initialize()
  const first = await client.create()
  assert.match(JSON.stringify(first.configOptions), /Saved alpha/)
  assert.match(JSON.stringify(first.configOptions), /Saved beta/)
  await client.prompt(first.sessionId, 'record saved alpha')
  assert.deepEqual(f.connections, [connection('alpha')])
  const choices = first.configOptions.find(option => option.id === 'model')
  const beta = choices.options.find(group => group.group === 'beta').options[0]
  await client.request('session/set_config_option', { sessionId: first.sessionId, configId: choices.id, value: beta.value })
  await client.prompt(first.sessionId, 'record explicitly selected beta')
  assert.deepEqual(f.connections, [connection('alpha'), connection('beta')])
  await client.close(first.sessionId); f.child.stdin.end(); await f.cleanExit()
  const cold = await fixture(t, 'acp', { root: f.root, prepare: prepare({ defaultProvider: 'alpha' }) }), restored = acpClient(cold)
  await restored.initialize(); await restored.resume(first.sessionId)
  await restored.prompt(first.sessionId, 'resume selected beta')
  assert.deepEqual(cold.connections, [connection('beta')])
  assert.match(JSON.stringify(cold.requests[0].messages), /record saved alpha/)
  const fresh = await restored.create()
  await restored.prompt(fresh.sessionId, 'use the new saved default')
  assert.deepEqual(cold.connections, [connection('beta'), connection('alpha')])
  await restored.close(first.sessionId); await restored.close(fresh.sessionId)
  cold.child.stdin.end(); await cold.cleanExit()
  await assertPrivate(f); await assertPrivate(cold)
})
