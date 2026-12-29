import test from 'node:test'
import assert from 'node:assert/strict'
import { activityEvents, activityLabel } from '../renderer/src/personal-agent-model.js'

const t = ((key: string) => key) as never

test('personal Agent activity hides internal trace events', () => {
  const entries = [
    { type: 'event', event: { type: 'internal/debug', time: 1, seq: 1, data: {} } },
    { type: 'event', event: { type: 'tool/call', time: 2, seq: 2, data: { name: 'terminal.exec' } } },
    { type: 'event', event: { type: 'assistant/message', time: 3, seq: 3, data: { text: 'Done' } } },
  ]
  const events = activityEvents(entries as never)
  assert.deepEqual(events.map(event => event.type), ['assistant/message', 'tool/call'])
})

test('personal Agent activity uses product language for tool work', () => {
  const item = activityLabel({ type: 'tool/call', time: 1, seq: 1, data: { name: 'terminal.exec' } }, t)
  assert.deepEqual(item, { title: 'Rove is taking an action', detail: 'Terminal', tone: 'working' })
})
