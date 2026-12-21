import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('interrupted attachment deletion reopens with downloadable copies and requires a new explicit review', async () => {
  test.setTimeout(120000)
  const root = await mkdtemp(join(tmpdir(), 'rove-retention-recovery-')), profile = join(root, 'profile'), settings = join(profile, 'settings.json')
  const artifacts = await mkdtemp(resolve('.artifacts/attachment-retention-recovery-desktop-'))
  console.log('Attachment retention recovery evidence: ' + artifacts)
  await mkdir(profile); await mkdir(join(root, 'Notes')); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const now = new Date().toISOString(), notePath = join(root, 'Notes/recovery.rove.json')
  await writeFile(notePath, JSON.stringify({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Continue writing', createdAt: now, updatedAt: now,
    tags: [], properties: {}, blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'My writing survives attachment maintenance.', styles: {} }] }] }))
  const child = spawn(process.execPath, ['--import', 'tsx/esm', resolve('packages/editor/test/fixtures/attachment-deletion-crash.ts'), root], { stdio: ['ignore', 'pipe', 'pipe'] })
  const exited = once(child, 'exit'); let hostOutput = ''
  child.stdout.on('data', value => { hostOutput += value }); child.stderr.on('data', value => { hostOutput += value })
  let app: ElectronApplication | undefined, page: Page | undefined, first = true
  const errors: string[] = []
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  const editor = () => page!.getByRole('region', { name: 'Document editor', exact: true })
  const library = () => page!.getByRole('dialog', { name: 'Document attachments', exact: true })
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Continue writing')
    await editor().getByLabel('Document actions', { exact: true }).click()
    await editor().getByRole('button', { name: 'Document attachments', exact: true }).click()
    await expect(library().getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled()
    await library().getByRole('button', { name: 'Attachment Trash', exact: true }).click()
  }
  try {
    await expect.poll(async () => {
      if (child.exitCode !== null) throw new Error(hostOutput || 'Deletion Host exited before its checkpoint.')
      return readFile(join(root, 'deletion-checkpoint.json'), 'utf8').then(JSON.parse).catch(error => { if (error.code === 'ENOENT') return undefined; throw error })
    }, { timeout: 30000 }).toEqual({ key: expect.any(String) })
    const { key } = JSON.parse(await readFile(join(root, 'deletion-checkpoint.json'), 'utf8')) as { key: string }
    child.kill('SIGKILL'); expect((await exited)[1]).toBe('SIGKILL')
    const retained = join(root, '.rove/documents/attachment-trash', key), manifest = await readFile(join(retained, 'entry.json'), 'utf8')
    expect(JSON.parse(manifest).deleting).toBe(true)
    expect((await readdir(retained)).sort()).toEqual(['entry.json', 'reviewed'])
    await launch()
    await expect(library().getByText(/^crash\.txt ·.*Deletion interrupted/)).toBeVisible()
    await library().getByText(/^crash\.txt ·/).click()
    await expect(library().getByRole('link', { name: 'Download reviewed copy', exact: true })).toBeVisible()
    await expect(library().getByRole('link', { name: 'Download captured file', exact: true })).toHaveCount(0)
    const destination = join(artifacts, 'remaining-reviewed.txt')
    await app!.browserWindow(page!).then(window => window.evaluate((win, path) => {
      win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path))
    }, destination))
    await library().getByRole('link', { name: 'Download reviewed copy', exact: true }).click()
    await expect.poll(() => readFile(destination, 'utf8').catch(() => undefined)).toBe('Remaining reviewed copy')
    await page!.screenshot({ path: join(artifacts, '01-interrupted-deletion.png') })
    await app!.close(); app = undefined; await launch()
    await expect(library().getByText(/^crash\.txt ·.*Deletion interrupted/)).toBeVisible()
    expect(await readFile(join(retained, 'entry.json'), 'utf8')).toBe(manifest)
    expect(await readFile(join(retained, 'reviewed'), 'utf8')).toBe('Remaining reviewed copy')
    await library().getByRole('button', { name: 'Manage retained copies', exact: true }).click()
    const retention = library().getByRole('region', { name: 'Attachment retention', exact: true })
    await retention.getByLabel('Review copies older than', { exact: true }).selectOption('0')
    await retention.getByRole('button', { name: 'Review retained copies', exact: true }).click()
    await expect(retention.getByRole('checkbox', { name: /^crash\.txt/ })).not.toBeChecked()
    await retention.getByRole('checkbox', { name: /^crash\.txt/ }).check()
    await retention.getByRole('button', { name: 'Delete selected copies…', exact: true }).click()
    await retention.getByRole('button', { name: 'Cancel', exact: true }).click()
    expect(await readFile(join(retained, 'reviewed'), 'utf8')).toBe('Remaining reviewed copy')
    await retention.getByRole('button', { name: 'Delete selected copies…', exact: true }).click()
    await retention.getByRole('button', { name: 'Delete copies permanently', exact: true }).click()
    await expect(retention.getByRole('status')).toContainText('Removed ')
    expect(await readdir(join(root, '.rove/documents/attachment-trash'))).toEqual([])
    await library().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await editor().getByRole('textbox', { name: 'Document title', exact: true }).fill('Writing after recovery')
    await expect.poll(async () => JSON.parse(await readFile(notePath, 'utf8')).title).toBe('Writing after recovery')
    expect(errors).toEqual([])
    expect((await page!.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ hostSignal: 'SIGKILL', remainingDownload: await readFile(destination, 'utf8'), restartRetainsManifest: true,
      explicitDeletion: true, originalDocument: JSON.parse(await readFile(notePath, 'utf8')), errors }, null, 2))
  } catch (error) { await page?.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); throw error }
  finally {
    if (child.exitCode === null && child.signalCode === null) { child.kill('SIGKILL'); await exited }
    await writeFile(join(artifacts, 'host.log'), hostOutput); await app?.close().catch(() => {}); await rm(root, { recursive: true, force: true })
  }
})
