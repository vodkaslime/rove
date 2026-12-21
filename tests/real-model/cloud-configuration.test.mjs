import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { cloudConfiguration, cloudSettings } from './cloud-configuration.mjs'
import { liveConfiguration } from './configuration.mjs'

const selected = { provider: 'custom', baseUrl: 'https://cloud.example.test/v1', model: 'selected-cloud-model',
  wireApi: 'responses', reasoningEffort: 'xhigh', apiKeyEnv: 'SELECTED_KEY',
  localInferenceAllowed: false, modelDownloadsAllowed: false, fallback: null }

test('the selected cloud configuration becomes original Harness settings without storing its key', () => {
  const configuration = cloudConfiguration(selected, { SELECTED_KEY: ' selected-test-key ', OPENAI_API_KEY: 'unselected-key' })
  assert.equal(configuration.apiKey, 'selected-test-key')
  assert.equal(configuration.api, 'openai-responses')
  const settings = cloudSettings(configuration)
  const provider = settings['llm-pi-ai'].providers.custom
  assert.equal(provider.api, 'openai-responses')
  assert.equal(provider.baseURL, selected.baseUrl)
  assert.equal(provider.apiKeyEnv, 'SELECTED_KEY')
  assert.equal(provider.reasoning, 'xhigh')
  assert.deepEqual(provider.models, [{ id: selected.model, reasoningEfforts: { xhigh: 'xhigh' } }])
  assert.deepEqual(settings['agent-default-model'], { provider: 'custom', model: selected.model, reasoningEffort: 'xhigh' })
  assert.equal(provider.retryPolicy.maxRetries, 0)
  assert.doesNotMatch(JSON.stringify(settings), /selected-test-key|unselected-key/)
})

test('a missing selected key or a changed protocol never selects an ambient or local fallback', () => {
  assert.throws(() => cloudConfiguration(selected, { OPENAI_API_KEY: 'ambient-key' }), /SELECTED_KEY/)
  for (const patch of [{ wireApi: 'chat' }, { localInferenceAllowed: true }, { modelDownloadsAllowed: true },
    { fallback: 'local' }, { apiKey: 'secret-not-to-log' }, { apiKeyEnv: 'bad name' },
    { reasoningEffort: 'unknown' }, { model: '' }, { provider: '__proto__' },
    { baseUrl: 'http://127.0.0.1:8000/v1' }, { baseUrl: 'https://localhost/v1' },
    { baseUrl: 'https://user:secret-not-to-log@cloud.example.test/v1' }]) {
    assert.throws(() => cloudConfiguration({ ...selected, ...patch }, { SELECTED_KEY: 'test-key' }),
      error => !error.message.includes('secret-not-to-log'))
  }
})

test('live cloud qualification identifies the application and rejects legacy model overrides before launch', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-cloud-configuration-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const path = join(root, 'selected.json')
  await writeFile(path, JSON.stringify(selected))
  const env = { ROVE_QUALITY_LIVE: '1', ROVE_QUALITY_CLOUD_CONFIG: path,
    ROVE_QUALITY_APPLICATION: '/selected/application', SELECTED_KEY: 'cloud-test-key' }
  const configuration = liveConfiguration(env)
  assert.equal(configuration.model, selected.model)
  assert.equal(configuration.api, 'openai-responses')
  assert.equal(configuration.cloud.reasoningEffort, 'xhigh')
  assert.equal(configuration.keyless, false)
  assert.equal(configuration.repetitions, 3)
  assert.throws(() => liveConfiguration({ ...env, ROVE_QUALITY_LIVE: undefined }), /ROVE_QUALITY_LIVE/)
  for (const name of ['ROVE_QUALITY_MODEL', 'ROVE_QUALITY_BASE_URL', 'ROVE_QUALITY_API_KEY',
    'ROVE_QUALITY_KEYLESS', 'ROVE_QUALITY_CONTEXT_WINDOW', 'ROVE_QUALITY_MAX_TOKENS']) {
    assert.throws(() => liveConfiguration({ ...env, [name]: 'private-override' }),
      error => error.message.includes(name) && !error.message.includes('private-override'))
  }
  assert.throws(() => liveConfiguration({ ...env, ROVE_QUALITY_CLOUD_CONFIG: 'relative.json' }), /absolute/)
  await writeFile(path, '{ secret-not-to-log')
  assert.throws(() => liveConfiguration(env), error => /JSON/.test(error.message) && !error.message.includes('secret-not-to-log'))
})
