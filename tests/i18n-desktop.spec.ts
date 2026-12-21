import { test, expect } from '@playwright/test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { terminalAction } from './workbench-actions.js'
import { attachmentFixture } from './attachment-scenarios.js'

test('independent local windows share the original preference without replacing terminals or drafts', async () => {
  test.setTimeout(60000)
  let requests = 0
  const f = await attachmentFixture(false, (_, response) => { requests++; response.writeHead(500).end() })
  const settingsPath = join(f.root, 'profile/settings.json'), secondRoot = join(f.root, 'second')
  await mkdir(join(f.root, 'profile'), { recursive: true }); await mkdir(secondRoot)
  await writeFile(settingsPath, JSON.stringify({ locale: { preference: 'en' } }))
  try {
    const first = await f.launch()
    const opening = f.app.waitForEvent('window')
    await first.evaluate(path => window.rove.workspaces.openWindow(path), secondRoot)
    const second = await opening
    for (const page of [first, second]) await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await first.locator('[data-composer-input]').fill('First window draft')
    await second.locator('[data-composer-input]').fill('Second window draft')
    const terminals = await Promise.all([first, second].map(page => page.locator('.terminal-session').getAttribute('data-terminal-id')))
    await second.getByRole('button', { name: 'Settings', exact: true }).click()
    await second.getByRole('dialog').getByRole('button', { name: 'English', exact: true }).click()
    await second.getByRole('menuitem', { name: '中文', exact: true }).click()
    for (const [index, page] of [first, second].entries()) {
      await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminals[index]!)
    }
    await expect(first.locator('[data-composer-input]')).toHaveText('First window draft')
    await expect(second.locator('[data-composer-input]')).toHaveText('Second window draft')
    expect(requests).toBe(0)
  } finally { await f.close() }
})

test('original Language settings switch the live client and survive restart without model requests', async () => {
  test.setTimeout(90000)
  let requests = 0
  const fixture = await attachmentFixture(false, (_, response) => { requests++; response.writeHead(500).end() })
  const settingsPath = join(fixture.root, 'profile/settings.json')
  await mkdir(join(fixture.root, 'profile'), { recursive: true })
  await writeFile(settingsPath, JSON.stringify({ locale: { preference: 'en' } }))
  try {
    let page = await fixture.launch()
    const screenshot = async (name: string) => {
      const window = await fixture.app.browserWindow(page)
      const bytes = await window.evaluate(async window => (await window.webContents.capturePage()).toPNG().toString('base64'))
      await mkdir(test.info().outputPath(''), { recursive: true })
      await writeFile(test.info().outputPath(name), Buffer.from(bytes, 'base64'))
    }
    const editor = page.locator('[data-composer-input]')
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const terminalId = await page.locator('.terminal-session').getAttribute('data-terminal-id')
    await editor.fill('Preserve this draft · 保留原文')
    await page.locator('[data-composer-card] input[type=file]').setInputFiles({ name: 'language-evidence.txt', mimeType: 'text/plain', buffer: Buffer.from('User-authored bytes stay unchanged.') })
    await expect(page.getByRole('group', { name: 'Pending attachments' })).toContainText('language-evidence.txt')
    await terminalAction(page, 'Attach screen')
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const settings = page.getByRole('dialog')
    await expect(settings.getByText('Language', { exact: true })).toBeVisible()
    await settings.getByRole('button', { name: 'English', exact: true }).click()
    await page.getByRole('menuitem', { name: '中文', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await expect(settings.getByText('语言', { exact: true })).toBeVisible()
    await expect.poll(async () => JSON.parse(await readFile(settingsPath, 'utf8')).locale.preference).toBe('zh')
    await expect(page.getByRole('button', { name: '模块', exact: true })).toBeVisible()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminalId!)
    await expect(editor).toHaveText('Preserve this draft · 保留原文')
    await expect(page.getByRole('button', { name: '文件', exact: true })).toBeVisible()
    await expect.poll(() => fixture.app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('rove-check-updates')?.label)).toBe('检查更新…')
    await screenshot('language-zh.png')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '模块', exact: true }).click()
    await expect(page.getByRole('heading', { name: '终端', exact: true })).toBeVisible()
    await page.getByRole('button', { name: '配置', exact: true }).click()
    await expect(page.getByRole('region', { name: '终端偏好' })).toContainText('终端字号')
    await screenshot('modules-zh.png')
    await (await fixture.app.browserWindow(page)).evaluate(window => window.setContentSize(980, 680))
    await page.locator('.module-library-list').getByRole('button').first().click()
    await page.getByRole('button', { name: '配置', exact: true }).click()
    await expect(page.getByRole('region', { name: '终端偏好' })).toBeVisible()
    await screenshot('modules-zh-compact.png')
    const nativeWindow = await fixture.app.browserWindow(page)
    await nativeWindow.evaluate(window => window.webContents.setZoomFactor(1.25))
    await expect(page.getByRole('button', { name: '工作区', exact: true })).toBeInViewport()
    await screenshot('modules-zh-zoom.png')
    await nativeWindow.evaluate(window => window.webContents.setZoomFactor(1))
    await page.getByRole('button', { name: '工作区', exact: true }).click()
    await expect(editor).toHaveText('Preserve this draft · 保留原文')
    await expect(page.locator('.terminal-context-drafts')).toHaveCount(1)
    await expect(page.locator('[data-composer-card]')).toContainText('language-evidence.txt')
    await fixture.stop()
    page = await fixture.launch()
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await page.getByRole('button', { name: '设置', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: '中文', exact: true }).click()
    await page.getByRole('menuitem', { name: 'English', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.getByRole('dialog').getByText('Language', { exact: true })).toBeVisible()
    await expect.poll(async () => JSON.parse(await readFile(settingsPath, 'utf8')).locale.preference).toBe('en')
    await screenshot('language-en.png')
    await (await fixture.app.browserWindow(page)).evaluate(window => window.webContents.setZoomFactor(1.25))
    await expect(page.getByRole('dialog').getByText('Language', { exact: true })).toBeInViewport()
    await expect.poll(() => page.getByRole('dialog').evaluate(element => {
      const bounds = element.getBoundingClientRect()
      return bounds.left >= 0 && bounds.right <= window.innerWidth && bounds.bottom <= window.innerHeight
    })).toBe(true)
    await screenshot('language-en-zoom.png')
    expect(requests).toBe(0)
  } finally { await fixture.close() }
})

test('an ordinary Cordis language pack updates live consumers and withdraws without clearing state or preference', async () => {
  test.setTimeout(90000)
  let requests = 0
  const fixture = await attachmentFixture(false, (_, response) => { requests++; response.writeHead(500).end() })
  const source = join(fixture.root, 'language-pack')
  const patch = join(fixture.root, 'language.patch.json')
  await mkdir(source)
  await writeFile(join(source, 'package.json'), JSON.stringify({ name: '@rove-example/language-pack', version: '1.0.0', type: 'module',
    exports: { '.': './index.js', './client': './client.js', './package.json': './package.json' }, dsh: { client: { platform: 'web', inject: [] } } }))
  await writeFile(join(source, 'index.js'), 'export function apply() {}\n')
  await writeFile(join(source, 'client.js'), `window.__ModuleLoader__.load({ id: '@rove-example/language-pack', factory(require) {
    const React = require('react');
    return { inject: ['locale', 'slots'], apply(ctx) {
      const mount = () => ctx.plugin({ apply(scope) {
        scope.effect(() => ctx.locale.addLanguage({ id: 'fr', label: 'Français', fallback: 'zh' }));
        scope.effect(() => ctx.locale.register('rove', 'fr', { Modules: 'Modules FR', 'Check for Updates…': 'Mises à jour…' }));
      } });
      let owner = mount();
      ctx.slots.inject('rove.header.actions', () => ctx.slots.register({ name: 'rove.header.actions', id: 'language-probe' }, function Probe() {
        const [count, setCount] = React.useState(0), [enabled, setEnabled] = React.useState(true);
        return React.createElement('div', { 'data-language-probe': '' },
          React.createElement('button', { onClick: () => setCount(count + 1) }, 'Probe: ' + count),
          React.createElement('button', { onClick: async () => { if (enabled) await owner.dispose(); else owner = mount(); setEnabled(!enabled); } }, enabled ? 'Withdraw pack' : 'Restore pack'));
      }));
    } };
  } });`)
  await writeFile(patch, JSON.stringify([{ insert: [{ id: 'language-fixture', name: join(source, 'index.js') }] }]))
  fixture.env.ROVE_CONFIG_PATCH = patch
  await mkdir(join(fixture.root, 'profile'), { recursive: true })
  const settings = join(fixture.root, 'profile/settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  try {
    const page = await fixture.launch()
    await page.getByRole('button', { name: 'Probe: 0', exact: true }).click()
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'English', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Français', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Modules FR', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '工作区', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Probe: 1', exact: true })).toBeVisible()
    await expect.poll(() => fixture.app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('rove-check-updates')?.label)).toBe('Mises à jour…')
    const terminalId = await page.locator('.terminal-session').getAttribute('data-terminal-id')
    await page.getByRole('button', { name: 'Withdraw pack', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.getByRole('button', { name: 'Modules', exact: true })).toBeVisible()
    expect(JSON.parse(await readFile(settings, 'utf8')).locale.preference).toBe('fr')
    await page.getByRole('button', { name: 'Restore pack', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
    await expect(page.getByRole('button', { name: 'Modules FR', exact: true })).toBeVisible()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminalId!)
    await expect(page.getByRole('button', { name: 'Probe: 1', exact: true })).toBeVisible()
    expect(requests).toBe(0)
  } finally { await fixture.close() }
})
