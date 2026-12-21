import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import type { BrowserWindow } from 'electron'
import { waitForStartupPaint } from '../electron/startup-paint.js'

function windowFixture() {
  const paint = Promise.withResolvers<void>()
  const contents = Object.assign(new EventEmitter(), { executeJavaScript: () => paint.promise })
  const window = Object.assign(new EventEmitter(), {
    isDestroyed: () => false, isVisible: () => true, isMinimized: () => false, webContents: contents,
  })
  return { window, contents, paint, start: () => waitForStartupPaint(window as unknown as BrowserWindow),
    assertReleased() {
      assert.deepEqual(window.eventNames(), [])
      assert.deepEqual(contents.eventNames(), [])
    },
  }
}

test('startup preparation waits for actual browser paint and releases native listeners', async () => {
  const fixture = windowFixture()
  let settled = false
  const waiting = fixture.start().then(() => { settled = true })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(settled, false)
  fixture.paint.resolve()
  await waiting
  fixture.assertReleased()
})

for (const event of ['hide', 'minimize'] as const) test(`${event} releases startup without waiting for an invisible page`, async () => {
  const fixture = windowFixture()
  const waiting = fixture.start()
  fixture.window.emit(event)
  await waiting
  fixture.assertReleased()
  fixture.paint.resolve()
})

for (const event of ['destroyed', 'render-process-gone'] as const) test(`${event} rejects pending paint without retaining native listeners`, async () => {
  const fixture = windowFixture()
  const waiting = assert.rejects(fixture.start(), /before it could render/)
  fixture.contents.emit(event)
  await waiting
  fixture.assertReleased()
  fixture.paint.reject(new Error('The renderer context is gone'))
})

test('a renderer that never paints cannot indefinitely hold startup or shutdown', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const fixture = windowFixture()
  const waiting = assert.rejects(fixture.start(), /did not paint within 10 seconds/)
  context.mock.timers.tick(10_000)
  await waiting
  fixture.assertReleased()
  fixture.paint.resolve()
})

test('a synchronous native execution error releases its paint deadline and listeners', async () => {
  const fixture = windowFixture()
  fixture.contents.executeJavaScript = () => { throw new Error('Render frame was disposed') }
  await assert.rejects(fixture.start(), /Render frame was disposed/)
  fixture.assertReleased()
})
