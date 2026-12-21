import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { en } from '../packages/runtime/src/i18n/en.js'

declare global { interface Window { revealDelayedWorkspaceView?: () => void } }
const require = createRequire(resolve('apps/desktop/package.json'))
const source = `return { inject: ['slots'], apply(ctx) {
  ctx.slots.inject('rove.workspace', () => {
    let shown = false;
    const reveal = () => {
      if (shown) return;
      shown = true;
      ctx.slots.register({ name: 'rove.workspace', id: 'delayed-companion-view', label: 'Delayed companion' },
        () => React.createElement('section', { 'aria-label': 'Delayed companion' }, 'The companion is ready.'));
    };
    window.revealDelayedWorkspaceView = reveal;
    ctx.effect(() => () => { if (window.revealDelayedWorkspaceView === reveal) delete window.revealDelayedWorkspaceView; });
  });
} }`

test('a module view becoming available preserves the selected editor and writing focus until explicitly opened', async ({}, info) => {
  test.setTimeout(90000)
  const root = await mkdtemp(join(tmpdir(), 'rove-view-focus-'))
  const profile = join(root, 'profile'), settings = join(profile, 'settings.json')
  const module = join(root, '.rove/modules/delayed-companion'), path = join(root, 'Notes/writing.rove.json')
  for (const folder of [profile, module, join(root, 'Notes')]) await mkdir(folder, { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  await writeFile(join(module, 'module.json'), JSON.stringify({ schemaVersion: 2, name: 'delayed-companion', version: '1.0.0',
    description: 'A deterministic delayed-view fixture', clientEntry: 'client.js', source: 'local', scope: 'workspace', capabilities: [] }))
  await writeFile(join(module, 'client.js'), source)
  const note = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Keep writing',
    createdAt: '2026-12-16T00:00:00Z', updatedAt: '2026-12-16T00:00:00Z', tags: [], properties: {},
    blocks: [{ id: 'writing', type: 'paragraph', content: [{ type: 'text', text: 'Original writing.', styles: {} }] }] }
  await writeFile(path, JSON.stringify(note))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow(), errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page)
    await page.getByRole('button', { name: en['Hide Agent sidebar'], exact: true }).click()
    await selectModule(page, en['Text editor'])
    await page.getByRole('button', { name: en['Enable'], exact: true }).click()
    await page.getByRole('button', { name: en['Open view'], exact: true }).click()
    const editor = page.getByRole('region', { name: en['Document editor'], exact: true })
    await expect(editor.getByRole('textbox', { name: en['Document title'], exact: true })).toHaveValue(note.title)
    await selectModule(page, 'delayed-companion')
    await moduleAction(page, page.getByRole('article', { name: 'Saved module delayed-companion', exact: true }), en['Review source'])
    const review = page.getByRole('dialog', { name: en['Review module'], exact: true })
    await review.getByRole('button', { name: en['Run and start with workspace'], exact: true }).click()
    await expect.poll(() => page.evaluate(() => !!window.revealDelayedWorkspaceView)).toBe(true)
    await selectModule(page, en['Text editor'])
    await page.getByRole('button', { name: en['Open view'], exact: true }).click()
    const body = editor.locator('.tiptap[contenteditable=true]')
    await body.locator('[data-id="writing"] .bn-inline-content').click()
    await page.keyboard.press('End')
    await page.keyboard.insertText(' Before the companion.')
    await expect.poll(() => readFile(path, 'utf8')).toContain('Before the companion.')
    const before = await readFile(path, 'utf8')
    const selection = () => page.evaluate(() => ({ text: window.getSelection()?.anchorNode?.textContent, offset: window.getSelection()?.anchorOffset }))
    const caret = await selection()
    await page.evaluate(() => window.revealDelayedWorkspaceView!())
    const companionTab = page.getByRole('tab', { name: 'Delayed companion', exact: true })
    await expect(companionTab).toBeVisible()
    await page.screenshot({ path: info.outputPath('after-view-registration.png') })
    await expect(page.getByRole('tab', { name: en['Text editor'], exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect(companionTab).toHaveAttribute('aria-selected', 'false')
    await expect(body).toBeFocused()
    expect(await selection()).toEqual(caret)
    expect(await readFile(path, 'utf8')).toBe(before)
    await page.keyboard.insertText(' Continued writing.')
    await expect.poll(() => readFile(path, 'utf8')).toContain('Before the companion. Continued writing.')
    await selectModule(page, 'delayed-companion')
    await page.getByRole('button', { name: en['Open view'], exact: true }).click()
    await expect(companionTab).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('region', { name: 'Delayed companion', exact: true })).toBeVisible()
    await selectModule(page, en['Text editor'])
    await page.getByRole('button', { name: en['Open view'], exact: true }).click()
    await expect(body).toContainText('Before the companion. Continued writing.')
    await page.screenshot({ path: info.outputPath('explicit-editor-return.png') })
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
