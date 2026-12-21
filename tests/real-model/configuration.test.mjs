import test from 'node:test'
import assert from 'node:assert/strict'
import { liveConfiguration, redactEvidence } from './configuration.mjs'

const valid = { ROVE_QUALITY_LIVE: '1', ROVE_QUALITY_MODEL: 'selected-model', ROVE_QUALITY_BASE_URL: 'http://127.0.0.1:8000/v1',
  ROVE_QUALITY_APPLICATION: '/selected/build/apps/desktop', ROVE_QUALITY_KEYLESS: '1' }

test('ordinary execution and inherited application model settings cannot enable live qualification', () => {
  assert.throws(() => liveConfiguration({ ROVE_MODEL: 'ambient', ROVE_API_KEY: 'ambient-key' }), /ROVE_QUALITY_LIVE/)
  assert.throws(() => liveConfiguration({ ...valid, ROVE_QUALITY_MODEL: undefined, ROVE_MODEL: 'ambient' }), /ROVE_QUALITY_MODEL/)
  assert.throws(() => liveConfiguration({ ...valid, ROVE_QUALITY_KEYLESS: undefined, ROVE_API_KEY: 'ambient-key' }), /ROVE_QUALITY_API_KEY/)
})

test('a run identifies one selected source build or installed executable and explicit credentials', () => {
  assert.equal(liveConfiguration(valid).repetitions, 3)
  const packaged = liveConfiguration({ ...valid, ROVE_QUALITY_APPLICATION: undefined, ROVE_QUALITY_EXECUTABLE: '/selected/rove',
    ROVE_QUALITY_KEYLESS: undefined, ROVE_QUALITY_API_KEY: 'test-only-key', ROVE_QUALITY_REPETITIONS: '2' })
  assert.equal(packaged.executable, '/selected/rove')
  assert.equal(packaged.application, undefined)
  assert.equal(packaged.keyless, false)
  assert.equal(packaged.repetitions, 2)
  for (const patch of [{ ROVE_QUALITY_APPLICATION: undefined }, { ROVE_QUALITY_EXECUTABLE: '/another/rove' }, { ROVE_QUALITY_APPLICATION: 'relative/app' }]) {
    assert.throws(() => liveConfiguration({ ...valid, ...patch }), /exactly one absolute/)
  }
  assert.throws(() => liveConfiguration({ ...valid, ROVE_QUALITY_API_KEY: 'test-only-key' }), /but not both/)
  assert.throws(() => liveConfiguration({ ...valid, ROVE_QUALITY_KEYLESS: undefined, ROVE_QUALITY_API_KEY: '   ' }), /ROVE_QUALITY_API_KEY/)
})

test('retained text and JSON evidence redact the actual normalized credential', () => {
  const configuration = liveConfiguration({ ...valid, ROVE_QUALITY_KEYLESS: undefined, ROVE_QUALITY_API_KEY: ' test-"quoted\\key ' })
  assert.equal(configuration.apiKey, 'test-"quoted\\key')
  assert.equal(redactEvidence(`Provider echoed ${configuration.apiKey}`, configuration.apiKey), 'Provider echoed [REDACTED]')
  const serialized = JSON.stringify({ error: `Provider echoed ${configuration.apiKey}`, ordinary: 'unchanged' })
  assert.deepEqual(JSON.parse(redactEvidence(serialized, configuration.apiKey)), { error: 'Provider echoed [REDACTED]', ordinary: 'unchanged' })
  assert.equal(redactEvidence('keyless evidence', ''), 'keyless evidence')
})

test('invalid endpoints and repetition budgets refuse without including their values in errors', () => {
  for (const endpoint of ['invalid-secret', 'file:///tmp/model', 'https://user:private-key@example.test/v1', 'https://example.test/v1?key=private-key']) {
    assert.throws(() => liveConfiguration({ ...valid, ROVE_QUALITY_BASE_URL: endpoint }), error => !error.message.includes('private-key') && /HTTP\(S\)/.test(error.message))
  }
  for (const value of ['0', '11', '1.5', 'NaN']) assert.throws(() => liveConfiguration({ ...valid, ROVE_QUALITY_REPETITIONS: value }), /integer/)
})

test('local model capacities are explicit and invalid capacities fail before launching the application', () => {
  const inherited = liveConfiguration({ ...valid, ROVE_CONTEXT_WINDOW: '999999', ROVE_MAX_TOKENS: '999999' })
  assert.equal(inherited.contextWindow, undefined)
  assert.equal(inherited.maxTokens, undefined)
  const configured = liveConfiguration({ ...valid, ROVE_QUALITY_CONTEXT_WINDOW: '32768', ROVE_QUALITY_MAX_TOKENS: '8192' })
  assert.equal(configured.contextWindow, 32768)
  assert.equal(configured.maxTokens, 8192)
  for (const name of ['ROVE_QUALITY_CONTEXT_WINDOW', 'ROVE_QUALITY_MAX_TOKENS']) {
    for (const value of ['', '0', '-1', '0.5', 'Infinity', '9007199254740992', 'invalid-private-value']) {
      assert.throws(() => liveConfiguration({ ...valid, [name]: value }), error =>
        error.message.includes(name) && !error.message.includes('invalid-private-value') && /positive whole number/.test(error.message))
    }
  }
})

test('preset comparisons are explicit and do not change ordinary Workspace defaults or repetition counts', () => {
  const ordinary = liveConfiguration({ ...valid, ROVE_PRESET: 'ptc' })
  assert.equal(ordinary.preset, 'workspace')
  assert.equal(ordinary.presetLabel, 'Workspace')
  assert.equal(ordinary.repetitions, 3)
  for (const [preset, label] of [['workspace', 'Workspace'], ['creator', 'Creator mode'], ['ptc', 'PTC mode']]) {
    const chosen = liveConfiguration({ ...valid, ROVE_QUALITY_PRESET: preset })
    assert.equal(chosen.preset, preset)
    assert.equal(chosen.presetLabel, label)
    assert.equal(chosen.repetitions, ordinary.repetitions)
  }
  for (const preset of ['', 'PTC', '__proto__', 'invalid-private-value']) {
    assert.throws(() => liveConfiguration({ ...valid, ROVE_QUALITY_PRESET: preset }), error =>
      /ROVE_QUALITY_PRESET/.test(error.message) && !error.message.includes('invalid-private-value'))
  }
})
