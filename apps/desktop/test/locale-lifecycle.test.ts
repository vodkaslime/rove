import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import FileSettings from '@deepseek-ai/dsh-settings-file'
import { desktopLanguage, languageSnapshot, nativeT, setNativeLanguage } from '../electron/locale.js'
import { localizeMenu } from '../electron/locale-menu.js'
import type { Menu } from 'electron'

test('native language and menu callbacks retain the committed presentation after Settings disposal', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-locale-lifecycle-'))
  const ctx = new Context()
  try {
    await ctx.plugin(FileSettings, { path: join(root, 'settings.json'), watch: false })
    const observed: string[] = []
    const read = await desktopLanguage(ctx, 'en-US', () => observed.push(read().id))
    setNativeLanguage(read)
    assert.equal(read().id, 'en')
    await ctx.settings.update('locale', { preference: 'zh' })
    assert.equal(read().id, 'zh-CN')
    assert.deepEqual(observed, ['zh-CN'])

    await ctx.fiber.dispose()
    assert.equal(ctx.get('settings'), undefined)
    // Electron can destroy WebContents after the native settings context drains.
    assert.equal(read().id, 'zh-CN')
    assert.equal(nativeT('Check for Updates…'), '检查更新…')
    const menu = { items: [{ id: 'rove-open-workspace', label: '' }] } as unknown as Menu
    localizeMenu(menu, false)
    assert.equal(menu.items[0]!.label, '打开工作区…')
  } finally {
    setNativeLanguage(() => languageSnapshot('en'))
    await ctx.fiber.dispose()
    await rm(root, { recursive: true, force: true })
  }
})
