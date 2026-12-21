import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { Context } from '@deepseek-ai/cordis'
import FileSettings from '@deepseek-ai/dsh-settings-file'
import { ThemeSettingsSchema } from '@deepseek-ai/dsh-client-ui-theme'
import { readAppearance } from '../electron/appearance.js'

test('appearance transport carries a palette-resolved snapshot', () => {
  const tokens = { '--dsw-alias-bg-base': '#ffffff', '--rove-focus': '#2e6b8a' }
  const snapshot = readAppearance({ palette: 'paper', appearance: 'light', colorScheme: 'light', fontSize: 14, tokens })
  assert.deepEqual(snapshot, { palette: 'paper', appearance: 'light', colorScheme: 'light', fontSize: 14, tokens })
  assert.equal(readAppearance({ colorScheme: 'light', fontSize: 14, tokens }), undefined)
})

test('original settings observers survive alternating native and Host atomic writes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-appearance-settings-')), path = join(root, 'settings.json')
  const native = new Context(), host = new Context()
  try {
    for (const ctx of [native, host]) await ctx.plugin(FileSettings, { path })
    const a = native.settings.register('ui-theme', ThemeSettingsSchema), b = host.settings.register('ui-theme', ThemeSettingsSchema)
    assert.deepEqual(a.get(), { preference: 'dark', fontSize: 14 })
    const wait = async (read: () => unknown, value: unknown) => {
      const until = Date.now() + 4000
      while (JSON.stringify(read()) !== JSON.stringify(value) && Date.now() < until) await delay(20)
      assert.deepEqual(read(), value)
    }
    await a.update({ fontSize: 15 })
    await wait(b.get, { preference: 'dark', fontSize: 15 })
    for (const preference of ['light', 'dark', 'system'] as const) {
      await b.update({ preference })
      await wait(a.get, { preference, fontSize: 15 })
      await a.update({ fontSize: 16 })
      await wait(b.get, { preference, fontSize: 16 })
      await a.update({ fontSize: 15 })
      await wait(b.get, { preference, fontSize: 15 })
    }
  } finally { await native.fiber.dispose(); await host.fiber.dispose(); await rm(root, { recursive: true, force: true }) }
})
