import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('attachment file rename updates native and Markdown, retains image reads and writing undo, and survives restart', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-attachment-renames-desktop-')), profile = join(root, 'profile'), settings = join(profile, 'settings.json')
  const artifacts = await mkdtemp(resolve('.artifacts/attachment-renames-desktop-'))
  console.log('Attachment rename evidence: ' + artifacts)
  await mkdir(profile); await mkdir(join(root, 'Notes')); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="260" height="120"><rect width="260" height="120" fill="#315466"/><text x="18" y="68" fill="white">Local attachment</text></svg>')
  const path = 'Notes/assets/' + createHash('sha256').update(bytes).digest('hex') + '/original.svg', destination = path.replace('original.svg', 'renamed image.svg')
  await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), bytes)
  await writeFile(join(root, path.replace('original.svg', 'occupied.svg')), 'Independent file')
  const now = new Date().toISOString(), notePath = join(root, 'Notes/note.rove.json')
  await writeFile(notePath, JSON.stringify({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Attachment naming', createdAt: now, updatedAt: now, tags: [], properties: {}, blocks: [
    { id: 'image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(path) + '#image%2Fsvg%2Bxml', name: 'original.svg', caption: '', previewWidth: 260 } },
    { id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Writing remains editable.', styles: {} }] },
  ] }))
  const markdown = '\ufeff# Reference\r\n![Original](' + path.slice('Notes/'.length) + ')\n\n`original.svg`\r\n'
  await writeFile(join(root, 'Notes/reference.md'), markdown)
  let app: ElectronApplication | undefined, page!: Page, first = true
  const errors: string[] = []
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const library = () => page.getByRole('dialog', { name: 'Document attachments', exact: true })
  const rename = () => page.getByRole('dialog', { name: 'Rename attachment file', exact: true })
  const image = () => editor().locator('[data-id="image"] img').first()
  const openAttachments = async () => {
    await editor().getByLabel('Document actions', { exact: true }).click()
    await editor().locator('details[open]').getByRole('button', { name: 'Document attachments', exact: true }).click()
    await expect(library().getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    await expect(editor().getByLabel('Document title', { exact: true })).toHaveValue('Attachment naming')
  }
  try {
    await launch()
    await expect.poll(() => image().evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true)
    await editor().locator('[data-id="body"] .bn-inline-content').first().click(); await page.keyboard.press('End'); await page.keyboard.type(' Before rename.')
    await expect.poll(async () => JSON.parse(await readFile(notePath, 'utf8')).blocks[1].content[0].text).toContain('Before rename.')
    await openAttachments(); await library().getByRole('button', { name: 'Rename attachment file', exact: true }).click()
    await rename().getByLabel('File name', { exact: true }).fill('occupied.svg'); await rename().getByRole('button', { name: 'Preview rename', exact: true }).click()
    await expect(rename().getByRole('alert')).toContainText('already exists')
    expect(await readFile(join(root, path))).toEqual(bytes)
    await rename().getByLabel('File name', { exact: true }).fill('renamed image.svg'); await rename().getByRole('button', { name: 'Preview rename', exact: true }).click()
    await expect(rename()).toContainText('2 affected files')
    await page.screenshot({ path: join(artifacts, '01-rename-preview.png') })
    await rename().getByRole('button', { name: 'Rename and update links', exact: true }).click()
    await expect(rename()).toHaveCount(0); await expect(library().getByRole('status').filter({ hasText: 'Attachment file renamed.' })).toBeVisible()
    await expect(library().getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled()
    await expect(stat(join(root, path))).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await readFile(join(root, destination))).toEqual(bytes)
    expect(await readFile(join(root, 'Notes/reference.md'), 'utf8')).toBe(markdown.replace('original.svg)', 'renamed%20image.svg)'))
    const saved = JSON.parse(await readFile(notePath, 'utf8'))
    expect(saved.blocks[0].props.url).toContain(encodeURIComponent(destination)); expect(saved.blocks[0].props.name).toBe('renamed image.svg')
    await expect(library().getByRole('navigation', { name: 'Attachments', exact: true })).not.toContainText('Unavailable')
    await page.screenshot({ path: join(artifacts, '02-renamed-attachment.png') })
    await library().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await expect.poll(() => image().evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true)
    await editor().locator('.bn-editor').focus(); await page.keyboard.press('Control+z')
    await expect.poll(async () => JSON.parse(await readFile(notePath, 'utf8')).blocks[1].content[0].text).toBe('Writing remains editable.')
    await expect.poll(() => image().evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true)
    await app!.close(); app = undefined; await launch()
    await expect.poll(() => image().evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true)
    await openAttachments(); await expect(library().getByRole('navigation', { name: 'Attachments', exact: true })).toContainText('renamed image.svg')
    await expect(library().getByRole('navigation', { name: 'Attachments', exact: true })).not.toContainText('Missing file')
    await library().getByRole('button', { name: 'Rename attachment file', exact: true }).click()
    const preferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(620, 520); win.setSize(780, 720) }))
    await expect.poll(() => page.evaluate(() => innerWidth)).toBeLessThanOrEqual(780)
    const chinese = page.getByRole('dialog', { name: '重命名附件文件', exact: true })
    await expect(chinese.getByRole('button', { name: '预览重命名', exact: true })).toBeVisible()
    await chinese.getByLabel('文件名', { exact: true }).fill('最终图片.svg')
    await chinese.getByRole('button', { name: '预览重命名', exact: true }).click()
    await expect(chinese.getByRole('button', { name: '重命名并更新链接', exact: true })).toBeEnabled()
    const bounds = await chinese.boundingBox()
    expect(bounds).toBeTruthy(); expect(bounds!.x).toBeGreaterThanOrEqual(0); expect(bounds!.width).toBeLessThanOrEqual(780)
    await page.screenshot({ path: join(artifacts, '03-chinese-light-narrow.png') })
    await chinese.getByRole('button', { name: '取消', exact: true }).click()
    expect(await readFile(join(root, destination))).toEqual(bytes)
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ path, destination, diskBytes: (await readFile(join(root, destination))).toString('base64'), markdown: await readFile(join(root, 'Notes/reference.md'), 'utf8'), errors }, null, 2))
  } catch (error) { await page?.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); throw error }
  finally { await app?.close().catch(() => {}); await rm(root, { recursive: true, force: true }) }
})
