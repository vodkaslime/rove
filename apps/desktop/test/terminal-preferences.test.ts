import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import FileSettingsProvider from '@deepseek-ai/dsh-settings-file'
import { createRoveRuntime } from '@rove/runtime'
import * as TerminalPreferences from '../electron/terminal-preferences.js'
import type { TerminalColors } from '../electron/terminal-options.js'

test('terminal preferences validate and fence concurrent writes through original Settings', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-terminal-settings-'))
  const runtime = await createRoveRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const { ctx } = runtime
  await ctx.plugin(FileSettingsProvider, { path: join(root, 'settings.json'), watch: false })
  await ctx.plugin(TerminalPreferences)
  const view = () => ctx.settings.describe().find(row => row.ns === 'rove-terminal')!
  const initial = view()
  assert.equal((initial.value as { screenReaderMode: boolean }).screenReaderMode, false)
  for (const [key, value] of [['fontSize', 0], ['fontSize', 13.5], ['minimumContrastRatio', 0.9], ['minimumContrastRatio', 21.1], ['minimumContrastRatio', 4.55], ['minimumContrastRatio', '4.5'], ['scrollback', -1], ['scrollback', 100001], ['fontFamily', '   '], ['cursorStyle', 'unknown'], ['screenReaderMode', 'true']]) {
    await assert.rejects(ctx.settings.mutate('rove-terminal', [{ op: 'set', path: [key as string], value }], initial.revision))
  }
  for (const value of ['transparent', '#12345678', '#12', 'var(--foreground)', 42, null]) {
    await assert.rejects(ctx.settings.mutate('rove-terminal', [{ op: 'set', path: ['colors', 'background'], value }], initial.revision))
  }
  await ctx.settings.mutate('rove-terminal', [{ op: 'set', path: ['fontSize'], value: 18 }], initial.revision)
  await assert.rejects(ctx.settings.mutate('rove-terminal', [{ op: 'set', path: ['fontSize'], value: 20 }], initial.revision), /revision|conflict/i)
  assert.equal((view().value as { fontSize: number }).fontSize, 18)
})

test('older terminal settings gain readable contrast while explicit color choices persist and reset', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-terminal-contrast-settings-'))
  const path = join(root, 'settings.json')
  await writeFile(path, JSON.stringify({ 'rove-terminal': { fontSize: 17, cursorStyle: 'bar' } }))
  let runtime: Awaited<ReturnType<typeof createRoveRuntime>> | undefined
  t.after(async () => { await runtime?.dispose(); await rm(root, { recursive: true, force: true }) })
  const open = async () => {
    runtime = await createRoveRuntime({ rootDir: root, profile: null })
    await runtime.ctx.plugin(FileSettingsProvider, { path, watch: false })
    await runtime.ctx.plugin(TerminalPreferences)
    return runtime.ctx
  }
  let ctx = await open()
  const view = () => ctx.settings.describe().find(row => row.ns === 'rove-terminal')!
  const value = () => view().value as { fontSize: number; cursorStyle: string; minimumContrastRatio: number; colors: TerminalColors }
  assert.equal(value().minimumContrastRatio, 4.5)
  assert.equal(value().fontSize, 17)
  assert.equal(value().cursorStyle, 'bar')
  assert.deepEqual(value().colors, {})
  await ctx.settings.mutate('rove-terminal', [
    { op: 'set', path: ['minimumContrastRatio'], value: 1 },
    { op: 'set', path: ['colors', 'background'], value: '#101820' },
    { op: 'set', path: ['colors', 'brightBlue'], value: '#8af' },
  ], view().revision)
  await runtime!.dispose(); runtime = undefined
  assert.equal(JSON.parse(await readFile(path, 'utf8'))['rove-terminal'].minimumContrastRatio, 1)
  ctx = await open()
  assert.equal(value().minimumContrastRatio, 1)
  assert.deepEqual(value().colors, { background: '#101820', brightBlue: '#8af' })
  await ctx.settings.mutate('rove-terminal', [{ op: 'unset', path: ['colors', 'background'] }], view().revision)
  assert.deepEqual(value().colors, { brightBlue: '#8af' })
  await ctx.settings.mutate('rove-terminal', [{ op: 'set', path: ['minimumContrastRatio'], value: 7 }], view().revision)
  assert.equal(value().minimumContrastRatio, 7)
  await ctx.settings.mutate('rove-terminal', [{ op: 'unset', path: ['minimumContrastRatio'] }, { op: 'unset', path: ['colors'] }], view().revision)
  assert.equal(value().minimumContrastRatio, 4.5)
  assert.equal(value().fontSize, 17)
  assert.equal(value().cursorStyle, 'bar')
  assert.deepEqual(value().colors, {})
})
