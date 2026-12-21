import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Context } from '@deepseek-ai/cordis'
import FileSettings from '@deepseek-ai/dsh-settings-file'
import {
  CUSTOM_PALETTE_ID, DEFAULT_PALETTE_ID, PALETTE_IDS, PALETTE_SETTINGS_NAMESPACE, PALETTES,
  PaletteSettingsSchema, createCustomPalette, paletteContrastReport, paletteForSettings, resolvedPaletteTokens,
  validatePaletteSettings,
} from '../../../packages/desktop-integration/src/index.ts'

test('built-in palettes expose one complete semantic contract', () => {
  assert.equal(PALETTE_IDS.length, 9)
  for (const id of PALETTE_IDS) {
    const palette = PALETTES[id]
    assert.equal(palette.id, id)
    assert.ok(Object.keys(palette.tokens).length > 80)
    assert.equal(palette.colors.canvas.startsWith('#'), true)
    assert.equal(resolvedPaletteTokens(id)['--dsw-alias-bg-base'], palette.colors.canvas)
  }
})

test('custom palettes inherit a base and resolve through the same token contract', () => {
  const custom = createCustomPalette('aurora', 'Desk')
  const settings = { palette: CUSTOM_PALETTE_ID as const, custom }
  const resolved = paletteForSettings(settings)
  assert.equal(resolved.id, CUSTOM_PALETTE_ID)
  assert.equal(resolved.name, 'Desk')
  assert.equal(resolved.colors.canvas, custom.colors.canvas)
  assert.equal(resolved.tokens['--rove-terminal-cursor'], custom.colors.terminalCursor)
  assert.equal(resolved.tokens['--rove-focus'], custom.colors.focus)
  assert.equal(paletteContrastReport(settings).passes, true)
  validatePaletteSettings(settings)
})

test('appearance settings default to Rove Night and reject unreadable custom colors', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-palette-settings-'))
  const ctx = new Context()
  t.after(async () => { await ctx.fiber.dispose(); await rm(root, { recursive: true, force: true }) })
  await ctx.plugin(FileSettings, { path: join(root, 'settings.json'), watch: false })
  const scope = ctx.settings.register(PALETTE_SETTINGS_NAMESPACE, PaletteSettingsSchema, { validate: validatePaletteSettings })
  assert.deepEqual(scope.get(), { palette: DEFAULT_PALETTE_ID })
  const custom = createCustomPalette()
  await scope.update({ palette: CUSTOM_PALETTE_ID, custom })
  assert.equal(scope.get()?.palette, CUSTOM_PALETTE_ID)
  assert.deepEqual(scope.get()?.custom?.colors, custom.colors)
  custom.colors.text = custom.colors.canvas
  await assert.rejects(scope.update({ palette: CUSTOM_PALETTE_ID, custom }), /contrast/i)
  assert.equal(scope.get()?.palette, CUSTOM_PALETTE_ID)
})
