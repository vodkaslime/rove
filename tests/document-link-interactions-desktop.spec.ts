import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { libraryFileId } from '../packages/editor/src/shared/markdown-library.js'

const require = createRequire(resolve('apps/desktop/package.json'))
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'rove-link-interactions-')), profile = join(root, '.profile')
  await mkdir(profile); await mkdir(join(root, 'Notes'))
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const document = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-11T00:00:00.000Z', tags: [], properties: {}, blocks: [
    { id: 'links', type: 'paragraph', content: [
      { type: 'link', href: documentLink({ documentId: libraryFileId('alpha.md') }), content: [{ type: 'text', text: 'Alpha', styles: {} }] },
      { type: 'text', text: ' and ', styles: {} },
      { type: 'link', href: documentLink({ documentId: libraryFileId('beta.md') }), content: [{ type: 'text', text: 'Beta', styles: {} }] },
    ] },
    { id: 'new-link', type: 'paragraph', content: [{ type: 'text', text: 'New link: ', styles: {} }] },
  ] }
  await writeFile(join(root, 'Notes/native.rove.json'), JSON.stringify(document))
  await writeFile(join(root, 'alpha.md'), '# Alpha\n\nAlpha preview.\n'); await writeFile(join(root, 'beta.md'), '# Beta\n\nBeta preview.\n')
  const source = '\ufeff# Source\r\n\n'
  await writeFile(join(root, 'source.md'), source)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow(), errors: string[] = []
    page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    const close = async () => { await app!.close(); await rm(root, { recursive: true, force: true }) }
    return { page, app, root, settings, source, errors, close }
  } catch (error) { await app?.close(); await rm(root, { recursive: true, force: true }); throw error }
}

test('a stationary pointer opens each native document preview on first entry and closes on exit', async () => {
  test.setTimeout(120000)
  const f = await fixture(), { page } = f
  try {
    const editor = page.getByRole('region', { name: 'Document editor', exact: true }), title = editor.getByRole('textbox', { name: 'Document title', exact: true })
    const preview = page.getByRole('region', { name: 'Linked document', exact: true })
    await expect(title).toHaveValue('Native')
    await editor.locator('[data-id="new-link"] .bn-inline-content').click(); await page.keyboard.press('End'); await page.keyboard.type('[[Alpha')
    await expect(page.locator('.bn-suggestion-menu [role=option]').first()).toContainText('Alpha'); await page.keyboard.press('Enter')
    const inserted = editor.locator('[data-id="new-link"] a')
    await expect(inserted).toHaveAttribute('href', documentLink({ documentId: libraryFileId('alpha.md') }))
    await expect.poll(async () => JSON.parse(await readFile(join(f.root, 'Notes/native.rove.json'), 'utf8')).blocks[1].content.some((item: { type: string }) => item.type === 'link')).toBe(true)
    await title.click()
    // Reproduce a first-entry event before React has attached the new floating
    // reference: mouseover identifies it, with no later enter/move to rescue it.
    const entry = await page.evaluateHandle(() => {
      const stop = (event: Event) => event.stopImmediatePropagation()
      document.addEventListener('mouseenter', stop, true); document.addEventListener('mousemove', stop, true)
      return { restore() { document.removeEventListener('mouseenter', stop, true); document.removeEventListener('mousemove', stop, true) } }
    })
    try { await inserted.hover() } finally { await entry.evaluate(handle => handle.restore()); await entry.dispose() }
    expect(await inserted.evaluate(node => node.matches(':hover'))).toBe(true)
    await expect(preview).toContainText('Alpha preview.')
    for (const name of ['Alpha', 'Beta', 'Alpha', 'Beta']) {
      await page.mouse.move(5, 5); await expect(preview).toHaveCount(0)
      const link = editor.locator('[data-id="links"]').getByRole('link', { name, exact: true })
      await link.hover()
      // No second mousemove: merely resting on the newly selected link must work.
      await expect(preview).toContainText(name + ' preview.')
      await preview.getByRole('button', { name: 'Open document', exact: true }).hover(); await expect(preview).toBeVisible()
    }
    await page.mouse.move(5, 5); await expect(preview).toHaveCount(0)
    await inserted.hover(); await expect(preview).toContainText('Alpha preview.')
    await page.keyboard.press('Escape'); await expect(preview).toHaveCount(0)
    await expect(title).toBeFocused()
    // Observe beyond the hover delay: dismissal must not reopen a resting link.
    await page.waitForTimeout(400); await expect(preview).toHaveCount(0)
    await page.mouse.move(5, 5); await inserted.hover(); await expect(preview).toContainText('Alpha preview.')
    await preview.getByRole('button', { name: 'Open document', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Text editor', exact: true })).toBeVisible(); await expect(preview).toHaveCount(0)
    for (let round = 0; round < 2; round++) {
      await page.getByRole('region', { name: 'Text editor', exact: true }).getByRole('button', { name: 'Switch document', exact: true }).click()
      const picker = page.getByRole('dialog', { name: 'Switch document', exact: true })
      await picker.getByRole('combobox').fill('Native'); await expect(picker.getByRole('option')).toHaveCount(1); await picker.getByRole('combobox').press('Enter')
      await expect(title).toHaveValue('Native'); await title.click()
      await editor.locator('[data-id="links"]').getByRole('link', { name: 'Beta', exact: true }).hover()
      await expect(preview).toContainText('Beta preview.')
      if (round === 1) {
        await mkdir(resolve('.artifacts/document-link-interactions'), { recursive: true })
        await page.screenshot({ path: resolve('.artifacts/document-link-interactions/preview-dark.png') })
      }
      await preview.getByRole('button', { name: 'Open document', exact: true }).click()
      await expect(page.getByRole('region', { name: 'Text editor', exact: true })).toBeVisible(); await expect(preview).toHaveCount(0)
    }
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    expect(f.errors).toEqual([])
  } finally { await f.close() }
})

test('explicit Markdown link completion accepts immediate Enter and retains source, undo and dismissal', async () => {
  test.setTimeout(120000)
  const f = await fixture(), { page } = f
  try {
    const note = page.getByRole('region', { name: 'Document editor', exact: true })
    await note.getByLabel('Document actions', { exact: true }).click(); await note.getByRole('button', { name: 'Open source editor', exact: true }).click()
    await openSourceFile(page, 'source.md')
    const editor = page.getByRole('region', { name: 'Text editor', exact: true }), text = editor.getByRole('textbox', { name: 'Editor text', exact: true })
    await text.press('Control+End')
    // Dispatch at the first rendered selected candidate, before the upstream
    // default 75ms interaction guard. This exercises the real editor keymap.
    const acceptance = await page.evaluateHandle(() => {
      let resolve!: (result: { handled: boolean; key: string }) => void
      const result = new Promise<{ handled: boolean; key: string }>(done => { resolve = done })
      const observer = new MutationObserver(() => {
        const option = document.querySelector('.cm-tooltip-autocomplete [role="option"][aria-selected="true"]')
        if (!option?.textContent?.includes('Alpha') || !document.querySelector('.cm-content')?.textContent?.endsWith('[[Alpha')) return
        observer.disconnect()
        const target = document.querySelector('.cm-content')!
        const event = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true })
        resolve({ handled: !target.dispatchEvent(event), key: event.key })
      })
      observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected'] })
      return { result, stop() { observer.disconnect() } }
    })
    try {
      await page.keyboard.type('[[Alpha')
      expect(await acceptance.evaluate(handle => handle.result)).toEqual({ handled: true, key: 'Enter' })
      await expect.poll(() => readFile(join(f.root, 'source.md'), 'utf8')).toBe(f.source + '[Alpha](alpha.md)')
      await text.press('Control+z'); await expect.poll(() => readFile(join(f.root, 'source.md'), 'utf8')).toBe(f.source + '[[Alpha')
      await text.press('Control+Shift+z'); await expect.poll(() => readFile(join(f.root, 'source.md'), 'utf8')).toBe(f.source + '[Alpha](alpha.md)')
      await text.press('Enter'); await page.keyboard.type('[[Beta')
      await expect(page.locator('.cm-tooltip-autocomplete [role=option]')).toContainText(['Beta'])
      await text.press('Escape'); await expect(page.locator('.cm-tooltip-autocomplete')).toHaveCount(0)
      await text.press('Enter'); await expect(text).toContainText('[[Beta')
      expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
      expect(f.errors).toEqual([])
    } finally { await acceptance.evaluate(handle => handle.stop()); await acceptance.dispose() }
  } finally { await f.close() }
})
