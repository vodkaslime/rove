import { test, expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { revealProfileSection } from './workbench-actions.js'

for (const language of ['en', 'zh'] as const) {
  test(`saved profiles keep close and save controls reachable in ${language}, narrow windows and zoom`, async () => {
    test.setTimeout(90000)
    let requests = 0
    const f = await attachmentFixture(false, (_, response) => { requests++; response.writeHead(500).end() })
    await mkdir(join(f.root, 'profile'), { recursive: true })
    await writeFile(join(f.root, 'profile/settings.json'), JSON.stringify({ locale: { preference: language } }))
    const t = (key: keyof typeof en) => (language === 'zh' ? zh : en)[key]
    try {
      const page = await f.launch()
      const native = await f.app.browserWindow(page)
      const editor = page.locator('[data-composer-input]')
      const terminal = await page.locator('.terminal-session').getAttribute('data-terminal-id')
      await editor.fill('Keep this draft while editing connections.')
      await page.getByRole('button', { name: t('Agent options'), exact: true }).click()
      await page.getByRole('menuitem', { name: t('Saved profiles'), exact: true }).click()
      const dialog = page.locator('.model-dialog')
      const close = dialog.getByRole('button', { name: t('Close saved profiles'), exact: true })
      const save = dialog.getByRole('button', { name: t('Save and use'), exact: true })
      const fields = dialog.locator('.model-editor-fields')
      await expect(dialog.getByLabel(t('API key'), { exact: true })).toBeInViewport()
      await expect(save).toBeInViewport()
      await expect(dialog.locator('[data-model-options]')).not.toHaveAttribute('open')
      await dialog.getByLabel(t('Profile name'), { exact: true }).fill('Development connection with a long descriptive name')
      await revealProfileSection(dialog, 'options')
      await dialog.getByLabel(t('Context window (tokens)'), { exact: true }).fill('65536')
      await dialog.getByLabel(t('Image input'), { exact: true }).selectOption('enabled')
      await save.click()
      await expect(dialog.locator('.model-profile-row')).toHaveCount(1)
      expect((await page.evaluate(() => window.rove.model.profiles())).profiles[0]).toMatchObject({ contextWindow: 65536, imageInput: true })
      await dialog.locator('[data-model-options] > summary').click()
      await fields.evaluate(element => { element.scrollTop = 0 })
      await mkdir(test.info().outputPath(''), { recursive: true })
      for (const [name, width, height, zoom] of [
        ['regular', 1100, 800, 1], ['compact', 980, 640, 1],
        ['zoom', 980, 680, 1.25], ['narrow', 620, 760, 1], ['narrow-zoom', 620, 760, 1.25],
      ] as const) {
        await native.evaluate((window, size) => {
          window.setMinimumSize(320, 360)
          window.setContentSize(size.width, size.height)
          window.webContents.setZoomFactor(size.zoom)
        }, { width, height, zoom })
        await expect.poll(() => page.evaluate(() => innerWidth)).toBe(Math.round(width / zoom))
        await expect(close).toBeInViewport()
        await expect(save).toBeInViewport()
        const geometry = await close.evaluate(element => {
          const box = element.getBoundingClientRect(), icon = element.querySelector('svg')!.getBoundingClientRect()
          return { width: box.width, height: box.height, x: icon.x + icon.width / 2 - (box.x + box.width / 2), y: icon.y + icon.height / 2 - (box.y + box.height / 2) }
        })
        expect(geometry.width).toBeCloseTo(28)
        expect(geometry.height).toBeCloseTo(28)
        expect(Math.abs(geometry.x)).toBeLessThan(1)
        expect(Math.abs(geometry.y)).toBeLessThan(1)
        expect(await dialog.evaluate(element => {
          const box = element.getBoundingClientRect()
          return box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight && element.scrollWidth <= element.clientWidth
        })).toBe(true)
        await fields.evaluate(element => { element.scrollTop = 0 })
        // Electron's CDP screenshot clips the backing surface at non-unit zoom.
        const png = await native.evaluate(async window => (await window.webContents.capturePage()).toPNG().toString('base64'))
        await writeFile(test.info().outputPath(`profiles-${language}-${name}.png`), Buffer.from(png, 'base64'))
        await revealProfileSection(dialog, 'options')
        await revealProfileSection(dialog, 'actions')
        await fields.evaluate(element => { element.scrollTop = element.scrollHeight })
        await expect(close).toBeInViewport()
        await expect(save).toBeInViewport()
        await dialog.locator('[data-model-options] > summary').click()
        await dialog.locator('[data-profile-actions] > summary').click()
      }
      await native.evaluate(window => { window.setContentSize(1100, 800); window.webContents.setZoomFactor(1) })
      await dialog.getByLabel(t('Profile name'), { exact: true }).fill('Unsaved name')
      await dialog.getByRole('button', { name: t('New profile'), exact: true }).click()
      await expect(dialog.getByRole('alert')).toBeFocused()
      await dialog.getByRole('button', { name: t('Keep editing'), exact: true }).click()
      await expect(dialog.getByLabel(t('Profile name'), { exact: true })).toHaveValue('Unsaved name')
      await revealProfileSection(dialog, 'actions')
      await dialog.getByRole('button', { name: t('Reload editor'), exact: true }).click()
      await dialog.getByRole('button', { name: t('Discard edits'), exact: true }).click()
      await dialog.getByRole('button', { name: t('Move to Models…'), exact: true }).click()
      await expect(dialog.getByRole('region', { name: t('Review model migration'), exact: true })).toBeInViewport()
      await dialog.getByRole('button', { name: t('Keep saved profile'), exact: true }).click()
      await expect(dialog.getByRole('button', { name: t('Move to Models…'), exact: true })).toBeFocused()
      await dialog.getByRole('button', { name: t('Delete profile'), exact: true }).click()
      await expect(dialog.getByRole('alert')).toBeFocused()
      await dialog.getByRole('button', { name: t('Keep profile'), exact: true }).click()
      await close.click()
      await expect(dialog).toHaveCount(0)
      await expect(page.getByRole('button', { name: t('Agent options'), exact: true })).toBeFocused()
      await expect(editor).toHaveText('Keep this draft while editing connections.')
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminal!)
      expect(requests).toBe(0)
    } finally { await f.close() }
  })
}
