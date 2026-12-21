import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('delayed image uploads persist after switching documents, hiding the canvas and disabling the module', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-document-upload-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-upload-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  for (const title of ['Alpha', 'Beta']) {
    const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title, createdAt: '2026-12-11T00:00:00.000Z', updatedAt: '2026-12-11T00:00:00.000Z', tags: [], properties: {},
      blocks: [{ id: title + '-text', type: 'paragraph', content: [{ type: 'text', text: title + ' text', styles: {} }] }] }
    await writeFile(join(root, 'Notes', title + '.rove.json'), JSON.stringify(note))
  }
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page: Page, first = true
  const errors: string[] = [], consoleErrors: string[] = []; let stderr = '', release: (() => Promise<void>) | undefined
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const disk = async (name: string) => JSON.parse(await readFile(join(root, 'Notes', name + '.rove.json'), 'utf8')) as NoteDocument
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    await expect(editor()).toBeVisible()
  }
  const open = async (name: string) => {
    await editor().getByRole('button', { name: 'Switch document', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Switch document', exact: true })
    await dialog.getByRole('combobox').fill(name); await page.keyboard.press('Enter')
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(name)
  }
  const upload = async (name: string, bytes: Buffer) => {
    await page.evaluate(name => {
      const original = Worker.prototype.postMessage
      const state = window as unknown as { uploadWaiting: boolean; releaseUpload?: () => void }
      state.uploadWaiting = false
      Worker.prototype.postMessage = function(message: unknown, ...rest: unknown[]) {
        const request = message as { url?: string }
        if (request?.url && new URL(request.url).pathname === '/api/session/uploadFileBinary' && new URL(request.url).searchParams.get('name') === name) {
          state.uploadWaiting = true
          state.releaseUpload = () => { Worker.prototype.postMessage = original; Reflect.apply(original, this, [message, ...rest]); delete state.releaseUpload }
        } else Reflect.apply(original, this, [message, ...rest])
      }
    }, name)
    release = () => page.evaluate(() => (window as unknown as { releaseUpload?: () => void }).releaseUpload?.())
    const target = editor().locator('[data-id="Alpha-text"] .bn-inline-content')
    const transfer = await page.evaluateHandle(({ name, base64 }) => {
      const value = new DataTransfer(); value.items.add(new File([Uint8Array.from(atob(base64), char => char.charCodeAt(0))], name, { type: 'image/png' })); return value
    }, { name, base64: bytes.toString('base64') })
    await target.scrollIntoViewIfNeeded(); const rect = (await target.boundingBox())!
    await target.dispatchEvent('drop', { dataTransfer: transfer, clientX: rect.x + 8, clientY: rect.y + 8 }); await transfer.dispose()
    await expect.poll(() => page.evaluate(() => (window as unknown as { uploadWaiting: boolean }).uploadWaiting), { timeout: 15000 }).toBe(true)
    await expect(editor().getByRole('status').filter({ hasText: 'Uploading…' })).toBeVisible()
  }
  const savedImage = async (name: string, bytes: Buffer) => {
    await expect.poll(async () => (await disk('Alpha')).blocks.find(block => block.type === 'image' && block.props?.name === name)?.props?.url).toMatch(/^rove-asset:/)
    const url = String((await disk('Alpha')).blocks.find(block => block.type === 'image' && block.props?.name === name)!.props!.url)
    expect(await readFile(join(root, decodeURIComponent(url.slice('rove-asset:'.length).split('#')[0]!)))).toEqual(bytes)
    expect((await disk('Beta')).blocks.some(block => block.type === 'image')).toBe(false)
  }
  try {
    await launch(); await open('Alpha')
    const png = await editor().getByRole('textbox', { name: 'Document title', exact: true }).screenshot()
    await upload('after-switch.png', png)
    await open('Beta'); await expect(page!.locator('.bn-editor')).toHaveCount(1)
    await release!(); await savedImage('after-switch.png', png)
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Beta')
    await open('Alpha'); await expect(editor().locator('.bn-editor img')).toHaveCount(1)
    await upload('after-source.png', png)
    await editor().getByRole('button', { name: 'Close document Alpha', exact: true }).click()
    await expect(editor().getByRole('alert')).toContainText('Wait for attachments')
    await editor().getByLabel('Document actions', { exact: true }).click()
    await editor().getByRole('button', { name: 'Open source editor', exact: true }).click()
    await expect(page!.locator('.bn-editor')).toHaveCount(0)
    await release!(); await savedImage('after-source.png', png)
    await page!.getByRole('region', { name: 'Text editor', exact: true }).getByRole('tab', { name: 'Alpha', exact: true }).click()
    await expect(editor().locator('.bn-editor img')).toHaveCount(2)
    await upload('after-disable.png', png)
    await selectModule(page!, 'Text editor')
    await moduleAction(page!, page!.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await release!()
    // Host private RPC is withdrawn by the original module stop. The durable
    // upload receipt survives in recovery and is imported by the next instance.
    await expect.poll(() => page!.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('rove.documents.pending.v2.')).some(key => localStorage.getItem(key)?.includes('rovePendingAttachment')))).toBe(true)
    await page!.getByRole('button', { name: 'Enable', exact: true }).click()
    await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    await savedImage('after-disable.png', png)
    await expect(editor().locator('.bn-editor img')).toHaveCount(3)
    await app!.close(); app = undefined; await launch()
    await expect(editor().locator('.bn-editor img')).toHaveCount(3)
    await expect.poll(() => editor().locator('.bn-editor img').evaluateAll(images => images.every(image => (image as HTMLImageElement).naturalWidth > 0))).toBe(true)
    await page!.screenshot({ path: join(artifacts, '01-reopened-attachments.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page!.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page!) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await release?.().catch(() => {}); await app?.close(); await rm(root, { recursive: true, force: true }) }
})
