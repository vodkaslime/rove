import { test, expect, _electron as electron, type ElectronApplication, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule, returnToWorkspace } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('Quake covers real editor, memo, chat and independent module interactions without Terminal', async () => {
  test.setTimeout(180_000)
  const root = await mkdtemp(join(tmpdir(), 'rove-quake-modules-')), profile = join(root, 'profile'), workspace = join(root, 'workspace')
  await mkdir(profile); await mkdir(workspace)
  const settingsPath = join(profile, 'settings.json')
  await writeFile(settingsPath, JSON.stringify({ locale: { preference: 'en' } }))
  const fixture = join(workspace, '.rove/modules/quake-probe')
  await mkdir(fixture, { recursive: true })
  await writeFile(join(fixture, 'module.json'), JSON.stringify({ schemaVersion: 2, name: 'quake-probe', version: '1.0.0', description: 'Independent Quake caller', clientEntry: 'client.js', source: 'local', scope: 'workspace', capabilities: ['view.publish'] }))
  await writeFile(join(fixture, 'client.js'), `return { inject: ['slots'], apply(ctx) {
    ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: 'quake-probe', label: 'Quake probe' }, ({ workspaceRoot }) => React.createElement('div', null,
      React.createElement('button', { onClick: event => ctx.get('roveQuake')?.shake({ workspaceRoot, source: event.currentTarget }) }, 'Request shake'),
      React.createElement('button', { onClick: event => ctx.get('roveQuake')?.shake({ workspaceRoot: workspaceRoot + '/elsewhere', source: event.currentTarget }) }, 'Wrong workspace'),
      React.createElement('button', { onClick: () => ctx.get('roveQuake')?.shake({ workspaceRoot }) }, 'Shake without source'))));
  } }`)
  const env: Record<string, string> = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && !entry[0].startsWith('ROVE_')))
  Object.assign(env, { ROVE_WORKSPACE: workspace, ROVE_DATA_HOME: join(root, 'data'), ROVE_MODEL: 'quake-ui-fixture', ROVE_BASE_URL: 'https://example.invalid/v1', ROVE_API_KEY: '', SHELL: '/bin/bash' }); delete env.ELECTRON_RUN_AS_NODE
  let app: ElectronApplication | undefined
  const errors: string[] = []
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
    await waitForNativeStartup(page, 60000)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await app.evaluate(({ BrowserWindow }) => { const window = BrowserWindow.getAllWindows()[0]!; window.show(); window.focus() })
    // A real-browser observer of animation targets; no product test API.
    await page.evaluate(() => {
      const records: string[] = []
      Object.assign(window, { moduleQuakes: records })
      const animate = Element.prototype.animate
      Element.prototype.animate = function (frames, options) {
        const result = animate.call(this, frames, options)
        if (Array.isArray(frames) && frames.some(frame => frame.translate) && this.matches('.desktop-panels, .terminal-tabset, .agent-panel-content, dialog')) {
          records.push(this.matches('dialog') ? 'dialog' : this.matches('.desktop-panels') ? 'app' : this.matches('.agent-panel-content') ? 'agent' : 'pane')
        }
        return result
      }
    })
    const records = () => page.evaluate(() => (window as unknown as { moduleQuakes: string[] }).moduleQuakes)
    const count = async () => (await records()).length
    const enable = async (name: string) => { await selectModule(page, name); const button = page.getByRole('button', { name: 'Enable', exact: true }); if (await button.count()) await button.click() }
    const open = async (name: string) => {
      await selectModule(page, name); await page.getByRole('button', { name: 'Open view', exact: true }).click()
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    }
    const pulse = async (input: Locator, targets: string[], key = 'Enter') => {
      // Module navigation schedules its own focus; let it finish before typing.
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      await input.focus(); await expect(input).toBeFocused(); const before = await count(); await page.keyboard.press(key)
      await expect.poll(count).toBe(before + targets.length)
      expect((await records()).slice(before)).toEqual(targets)
      await expect(input).toBeFocused()
    }
    const configure = async () => { await selectModule(page, 'Quake'); await page.getByRole('button', { name: 'Configure', exact: true }).click(); return page.locator('[data-quake-settings]') }
    const set = async (label: string, value: string) => { const control = page.locator('[data-quake-settings]').getByLabel(label, { exact: true }); await control.selectOption(value); await expect(control).toBeEnabled() }
    await enable('Quake')
    await enable('Text editor'); await open('Text editor')
    await page.getByRole('region', { name: 'Document editor', exact: true }).getByRole('button', { name: 'New document', exact: true }).first().click()
    const editor = page.getByRole('region', { name: 'Document editor', exact: true }).locator('.bn-editor')
    await expect(editor).toBeVisible(); await editor.click(); await page.keyboard.insertText('Editor first line')
    await pulse(editor, ['app']); await page.keyboard.insertText('Editor second line')
    await expect(editor).toContainText('Editor second line')
    const settings = await configure()
    await expect(settings.getByLabel('Shake on Enter', { exact: true })).toHaveValue('all')
    const namespace = (await settings.getAttribute('data-quake-settings'))!
    await set('Shake area', 'pane'); await page.keyboard.press('Escape'); await open('Text editor')
    await pulse(editor, ['pane'])

    // The fixture model only unlocks composition; no request or inference is made.
    // Chat uses its own contenteditable and remains active while Modules is open.
    const chat = page.locator('.agent-panel-content [contenteditable="true"]').first()
    await expect(chat).toBeVisible(); await chat.fill('Unsent draft')
    await pulse(chat, ['agent'], 'Shift+Enter')
    await selectModule(page, 'Quake'); await pulse(chat, ['agent'], 'Shift+Enter')
    await chat.fill('')

    await enable('Memos'); await open('Memos')
    const memos = page.locator('.rove-memos')
    await memos.getByRole('button', { name: 'New memo', exact: true }).click()
    const memoInput = memos.getByRole('textbox', { name: 'New memo text', exact: true })
    await memoInput.fill('Memo first line'); await pulse(memoInput, ['dialog']); await page.keyboard.insertText('Memo second line')
    await memos.getByRole('button', { name: 'Create memo', exact: true }).click()
    const card = memos.locator('.memo-card').filter({ hasText: 'Memo first line' })
    await expect(card).toContainText('Memo second line'); await card.hover()
    await card.getByRole('button', { name: /^Edit memo:/ }).click()
    const dialogInput = page.getByRole('dialog', { name: 'Edit memo', exact: true }).getByRole('textbox', { name: 'Edit memo text', exact: true })
    await pulse(dialogInput, ['dialog']); await page.keyboard.press('Escape')

    // Existing two-field preferences acquire the new default without losing values.
    const legacy = JSON.parse(await readFile(settingsPath, 'utf8')); legacy[namespace] = { scope: 'app', strength: 'strong' }
    await writeFile(settingsPath, JSON.stringify(legacy))
    await configure(); await expect(settings.getByLabel('Shake area', { exact: true })).toHaveValue('app')
    await expect(settings.getByLabel('Shake on Enter', { exact: true })).toHaveValue('all')
    await expect(settings.getByLabel('Shake strength', { exact: true })).toHaveValue('strong')
    await page.keyboard.press('Escape'); await open('Memos'); await card.hover(); await card.getByRole('button', { name: /^Edit memo:/ }).click()
    await pulse(dialogInput, ['app', 'dialog']); await page.keyboard.press('Escape')

    await configure(); await set('Shake on Enter', 'terminal'); await page.keyboard.press('Escape'); await open('Text editor')
    let before = await count(); await editor.focus(); await page.keyboard.press('Enter'); expect(await count()).toBe(before)
    await configure(); await set('Shake on Enter', 'off'); await page.keyboard.press('Escape'); await returnToWorkspace(page)
    before = await count(); await page.locator('.xterm-helper-textarea').focus(); await page.keyboard.press('Enter'); expect(await count()).toBe(before)
    await enable('quake-probe'); await open('quake-probe')
    before = await count(); await page.getByRole('button', { name: 'Request shake', exact: true }).click()
    await expect.poll(count).toBe(before + 1); expect((await records()).at(-1)).toBe('app')
    before = await count(); await page.getByRole('button', { name: 'Wrong workspace', exact: true }).click(); expect(await count()).toBe(before)
    await page.getByRole('button', { name: 'Shake without source', exact: true }).click(); await expect.poll(count).toBe(before + 1)

    // Removing Terminal must not remove Quake's other input or event paths.
    await configure(); await set('Shake on Enter', 'all'); await set('Shake area', 'pane'); await page.keyboard.press('Escape')
    await selectModule(page, 'Terminal'); await page.getByRole('button', { name: 'Disable Terminal', exact: true }).click()
    await page.getByRole('dialog', { name: 'Disable Terminal', exact: true }).getByRole('button', { name: 'Disable and end sessions', exact: true }).click()
    await expect(page.locator('.terminal-session')).toHaveCount(0)
    await open('Text editor'); await pulse(editor, ['pane'])
    await open('quake-probe'); before = await count(); await page.getByRole('button', { name: 'Request shake', exact: true }).click(); await expect.poll(count).toBe(before + 1)
    expect((await records()).at(-1)).toBe('pane')
    await selectModule(page, 'Quake')
    await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/quake', exact: true }), 'Disable')
    await open('quake-probe'); before = await count(); await page.getByRole('button', { name: 'Request shake', exact: true }).click(); expect(await count()).toBe(before)
    await open('Text editor'); await editor.focus(); await page.keyboard.press('Enter'); expect(await count()).toBe(before)
    expect(errors).toEqual([])
  } finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
})
