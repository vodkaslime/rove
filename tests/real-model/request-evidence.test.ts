import test from 'node:test'
import assert from 'node:assert/strict'
import { appendFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { SessionDocument } from '../../packages/runtime/src/sessions.js'
import { projectSessionHistory } from '../../packages/runtime/src/session-history.js'
import { encodeSegment } from '../../vendor/harness-session-persistence-jsonl/lib/types/format.js'
import { modelRequestCount } from './request-evidence.mjs'

test('request evidence survives original history projection and counts a new request after reopening', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-request-evidence-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const session = 'qualification/雪'
  assert.equal(await modelRequestCount(root, session), 0)
  const document = new SessionDocument(session, root, () => {})
  await document.append('model/request', { provider: 'fixture', model: 'fixture', messages: [], tools: [], stream: true })
  const before = await modelRequestCount(root, session)
  assert.equal(before, 1)
  const other = new SessionDocument('another-session', root, () => {})
  await other.append('model/request', { provider: 'other', model: 'other' })
  const reopened = new SessionDocument(session, root, () => {})
  await reopened.open()
  reopened.restore(projectSessionHistory(session, [], reopened.events).events)
  assert.equal(reopened.events.filter(event => event.type === 'model/request').length, 0)
  assert.equal(await modelRequestCount(root, session), before)
  await reopened.append('model/request', { provider: 'fixture', model: 'fixture', messages: [], tools: [], stream: true })
  assert.equal(await modelRequestCount(root, session), before + 1)
})

test('request observation waits for a complete append and does not conceal a corrupt completed record', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-request-append-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const session = 'append-observation'
  const document = new SessionDocument(session, root, () => {})
  await document.append('model/request', { provider: 'fixture', model: 'fixture' })
  const path = join(root, '.rove/sessions', `${encodeSegment(session)}.jsonl`)
  const retained = await readFile(path, 'utf8')
  const event = JSON.stringify({ sessionId: session, type: 'model/request', data: {} })
  await appendFile(path, event.slice(0, 12))
  assert.equal(await modelRequestCount(root, session), 1)
  await appendFile(path, event.slice(12) + '\n')
  assert.equal(await modelRequestCount(root, session), 2)
  await writeFile(path, retained + '{broken complete record}\n')
  await assert.rejects(modelRequestCount(root, session), SyntaxError)
})
