import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { Memo, MemoSnapshot } from '../packages/memo/src/types.js'
const require = createRequire(resolve('apps/desktop/package.json'))

async function memoRpc<T>(page: Page, method: string, args: unknown = {}): Promise<T> {
  return page.evaluate(async ({ method, args }) => {
    const module = (await window.rove.state()).modules.find(item => item.packageName === '@rove/memo')!
    const rpcId = crypto.randomUUID()
    const response = await window.rove.remote.request(rpcId, '/api/dynamicCordisRunner/invoke', {
      type: 'client-request', rpcId, method: 'dynamicCordisRunner/invoke', payload: { args: { pluginId: module.pluginId, pluginRunId: module.runId, method, args } },
    }) as { result: { ok: boolean; value: { ok: boolean; value: { ok: boolean; value: T } } } }
    if (!response.result.ok || !response.result.value.ok || !response.result.value.value.ok) throw new Error(JSON.stringify(response))
    return response.result.value.value.value
  }, { method, args })
}

test('memo forms commit only on submission and discard unsubmitted writing across every exit', async () => {
  test.setTimeout(120_000)
  const directory = await mkdtemp(join(tmpdir(), 'rove-memo-explicit-'))
  const workspace = join(directory, 'workspace'), profile = join(directory, 'profile')
  await mkdir(workspace); await mkdir(profile)
  await writeFile(join(profile, 'settings.json'), JSON.stringify({ locale: { preference: 'en' } }))
  const env = Object.fromEntries(Object.entries(process.env).filter(([key, value]) => value !== undefined && !key.startsWith('ROVE_') && key !== 'ELECTRON_RUN_AS_NODE')) as Record<string, string>
  Object.assign(env, { ROVE_WORKSPACE: workspace, ROVE_DATA_HOME: join(directory, 'data'), ROVE_MODEL: '', SHELL: '/bin/bash' })
  let app: ElectronApplication | undefined, page: Page | undefined
  const errors: string[] = []
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(10000); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page, 60000)
  }
  const view = () => page!.locator('.rove-memos'), form = () => view().locator('.memo-composer')
  const input = () => form().getByRole('textbox', { name: /memo text$/i })
  const snapshot = () => memoRpc<MemoSnapshot>(page!, 'snapshot')
  const open = async (enable = false) => {
    await selectModule(page!, 'Memos')
    if (enable) await page!.getByRole('button', { name: 'Enable', exact: true }).click()
    await page!.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(view()).toBeVisible()
  }
  const start = async (text: string) => {
    await view().getByRole('button', { name: 'New memo', exact: true }).click()
    await expect(input()).toHaveText(''); await expect(form().locator('.memo-upload')).toHaveCount(0)
    await expect(form().getByRole('button', { name: 'Create memo', exact: true })).toBeDisabled()
    await input().press('Control+Enter')
    await expect(form()).toContainText('Write something to remember.')
    await input().fill(text)
  }
  try {
    await launch()
    // Upgrade removes only this workspace's abandoned recovery data; none becomes a memo.
    await page!.evaluate(async root => {
      localStorage.setItem('rove.memos.drafts.v1.' + encodeURIComponent(root), JSON.stringify({ drafts: [{ text: 'Never resurrect this writing' }] }))
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('rove.memos.uploads', 1)
        request.onupgradeneeded = () => { const store = request.result.createObjectStore('files', { keyPath: 'id' }); store.createIndex('root', 'root') }
        request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error)
      })
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction('files', 'readwrite')
          tx.objectStore('files').put({ id: 'abandoned', root, file: new File(['never uploaded'], 'abandoned.txt') })
          tx.objectStore('files').put({ id: 'other-workspace', root: root + '-other', file: new File(['unrelated'], 'other.txt') })
          tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error)
        })
      } finally { db.close() }
    }, workspace)
    await open(true)
    await expect.poll(() => page!.evaluate(root => localStorage.getItem('rove.memos.drafts.v1.' + encodeURIComponent(root)), workspace)).toBeNull()
    await expect.poll(() => page!.evaluate(async () => {
      const db = await new Promise<IDBDatabase>(resolve => { const request = indexedDB.open('rove.memos.uploads'); request.onsuccess = () => resolve(request.result) })
      try { return await new Promise<IDBValidKey[]>(resolve => { const request = db.transaction('files').objectStore('files').getAllKeys(); request.onsuccess = () => resolve(request.result) }) }
      finally { db.close() }
    })).toEqual(['other-workspace'])
    expect((await snapshot()).items).toHaveLength(0)
    for (const exit of ['Cancel', 'Close memo', 'Escape']) {
      await start('Do not create on ' + exit)
      await input().press('End'); await input().press('Enter'); await input().pressSequentially('A second line')
      await form().getByLabel('Choose memo attachments', { exact: true }).setInputFiles({ name: 'unsubmitted.txt', mimeType: 'text/plain', buffer: Buffer.from('Only in memory') })
      await form().getByRole('textbox', { name: 'Memo title', exact: true }).click()
      await page!.waitForTimeout(750)
      expect((await snapshot()).items).toHaveLength(0)
      if (exit === 'Escape') await page!.keyboard.press('Escape')
      else await form().getByRole('button', { name: exit, exact: true }).click()
      await expect(form()).toHaveCount(0)
    }
    await start('Create exactly one card')
    await page!.screenshot({ path: test.info().outputPath('explicit-create-dark.png') })
    await form().getByRole('button', { name: 'Create memo', exact: true }).click()
    await expect(form()).toHaveCount(0); await expect(view().locator('.memo-card')).toHaveCount(1)
    const committed = (await snapshot()).items[0]!
    await view().locator('.memo-card').hover(); await view().getByRole('button', { name: /^Edit memo:/ }).click()
    await input().fill('Cancel this edit'); await form().getByRole('button', { name: 'Cancel', exact: true }).click()
    expect((await snapshot()).items[0]!.text).toBe(committed.text)
    await view().locator('.memo-card').hover(); await view().getByRole('button', { name: /^Edit memo:/ }).click()
    await input().fill('Explicitly saved edit'); await form().getByRole('button', { name: 'Save', exact: true }).click()
    await expect(form()).toHaveCount(0); expect((await snapshot()).items[0]!.text).toContain('Explicitly saved edit')
    await start('Discard on application close'); await app!.close(); app = undefined
    await launch(); await open(); await expect(form()).toHaveCount(0)
    expect((await snapshot()).items).toHaveLength(1)
    await start('Discard on module disable')
    const memoModule = (await page!.evaluate(() => window.rove.state())).modules.find(item => item.packageName === '@rove/memo')!
    await page!.evaluate(name => window.rove.modules.remove(name), memoModule.name)
    await expect(form()).toHaveCount(0); await open(true); await start('Fresh after enabling again')
    await page!.keyboard.press('Escape'); expect((await snapshot()).items).toHaveLength(1)
    await expect.poll(() => page!.evaluate(root => localStorage.getItem('rove.memos.drafts.v1.' + encodeURIComponent(root)), workspace)).toBeNull()
    expect(errors).toEqual([])
  } catch (error) { if (page && !page.isClosed()) await page.screenshot({ path: test.info().outputPath('failure.png') }).catch(() => {}); throw error }
  finally { try { await app?.close() } finally { await rm(directory, { recursive: true, force: true }) } }
})

test('memo cards support explicit creation and editing, media, recall and the module lifecycle', async () => {
  test.setTimeout(240_000)
  const directory = await mkdtemp(join(tmpdir(), 'rove-memo-cards-')), workspace = join(directory, 'workspace'), profile = join(directory, 'profile')
  await mkdir(workspace); await mkdir(profile)
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const env = Object.fromEntries(Object.entries(process.env).filter(([key, value]) => value !== undefined && !key.startsWith('ROVE_'))) as Record<string, string>
  Object.assign(env, { ROVE_WORKSPACE: workspace, ROVE_DATA_HOME: join(directory, 'data'), ROVE_MODEL: '', SHELL: '/bin/bash' }); delete env.ELECTRON_RUN_AS_NODE
  let app: ElectronApplication | undefined, page: Page | undefined, stderr = ''
  const errors: string[] = []
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr += chunk.toString() })
    page = await app.firstWindow(); page.setDefaultTimeout(10000); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
    await waitForNativeStartup(page, 60_000)
  }
  const view = () => page!.locator('.rove-memos'), cards = () => view().locator('.memo-card'), compose = () => view().locator('.memo-composer')
  const input = () => compose().getByRole('textbox', { name: /memo text$/i })
  const dialog = () => page!.getByRole('dialog', { name: 'Edit memo', exact: true })
  const invoke = <T,>(method: string, args: unknown = {}) => memoRpc<T>(page!, method, args)
  const snapshot = () => invoke<MemoSnapshot>('snapshot')
  const open = async () => { if (await view().isVisible()) return; await selectModule(page!, 'Memos'); await page!.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(view()).toBeVisible() }
  const create = async (text: string, title?: string) => {
    await view().getByRole('button', { name: 'New memo', exact: true }).click()
    if (title) await compose().getByRole('textbox', { name: 'Memo title', exact: true }).fill(title)
    await input().fill(text)
  }
  const finish = async () => { await compose().getByRole('button', { name: /^(Create memo|Save)$/, exact: true }).click(); await expect(compose()).toHaveCount(0) }
  const edit = async (title: string) => { const card = cards().filter({ hasText: title }); await card.hover(); await card.getByRole('button', { name: /^Edit memo:/ }).click(); await expect(dialog()).toBeVisible() }
  const menu = async (title: string, action: string) => { const card = cards().filter({ hasText: title }); await card.hover(); await card.getByLabel('Memo actions', { exact: true }).click(); await card.getByRole('button', { name: action, exact: true }).click() }
  try {
    await launch(); await selectModule(page!, 'Memos')
    if (await page!.getByRole('button', { name: 'Enable', exact: true }).isVisible()) await page!.getByRole('button', { name: 'Enable', exact: true }).click()
    await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(view()).toBeVisible(); await expect(compose()).toHaveCount(0); await expect(view().getByRole('button', { name: 'New memo', exact: true })).toBeVisible(); await expect(view()).toContainText('A thought, a screenshot, something for later.')
    await page!.screenshot({ path: test.info().outputPath('01-empty-dark.png') })
    await create('Build something small and useful.', 'Small things')
    const colors = () => compose().getByRole('group', { name: 'Memo color', exact: true })
    await expect(colors()).toBeVisible()
    await colors().getByRole('button', { name: 'Sand', exact: true }).click()
    await expect(colors().getByRole('button', { name: 'Sand', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(compose()).toHaveAttribute('data-color', 'sand')
    await page!.getByRole('dialog', { name: 'New memo', exact: true }).screenshot({ path: test.info().outputPath('01b-create-color-dark.png') })
    expect((await snapshot()).items).toHaveLength(0)
    // Enter writes a line; only an explicit submit creates the note.
    await input().press('End'); await input().press('Enter'); await input().pressSequentially('Keep the interface quiet.')
    await expect(compose()).toBeVisible(); await expect(input()).toContainText('Keep the interface quiet.')
    await input().press('Control+Enter'); await expect(compose()).toHaveCount(0); await expect(view().getByRole('button', { name: 'New memo', exact: true })).toBeFocused(); await expect(cards()).toHaveCount(1)
    expect((await snapshot()).items[0]!.text).toContain('Keep the interface quiet.')
    expect((await snapshot()).items[0]!.color).toBe('sand')
    await expect(cards()).toHaveAttribute('data-color', 'sand')

    // Previewing a color is part of the edit; Cancel must leave the saved card intact.
    await edit('Small things')
    await expect(colors().getByRole('button', { name: 'Sand', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await colors().getByRole('button', { name: 'Lilac', exact: true }).focus()
    await page!.keyboard.press('Enter')
    await expect(compose()).toHaveAttribute('data-color', 'lilac')
    expect((await snapshot()).items[0]!.color).toBe('sand')
    await compose().getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(compose()).toHaveCount(0)
    await expect(cards()).toHaveAttribute('data-color', 'sand')
    expect((await snapshot()).items[0]!.color).toBe('sand')
    await create('第二个想法 🌙')
    expect(await input().evaluate(element => {
      element.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
      const allowed = element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true }))
      element.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })); return allowed
    })).toBe(true)
    await expect(compose()).toBeVisible(); await finish(); await expect(cards()).toHaveCount(2)

    await edit('Small things'); await input().fill('Useful, and delightful.')
    await input().press('Control+a'); await compose().getByRole('button', { name: 'Bold', exact: true }).click()
    await expect(input().locator('strong')).toContainText('Useful, and delightful.')
    await compose().getByRole('button', { name: 'Undo', exact: true }).click(); await expect(input().locator('strong')).toHaveCount(0)
    await compose().getByRole('button', { name: 'Redo', exact: true }).click(); await expect(input().locator('strong')).toHaveCount(1)
    await compose().getByRole('textbox', { name: 'Add label', exact: true }).fill('ideas'); await compose().getByRole('textbox', { name: 'Add label', exact: true }).press('Enter')
    await compose().getByRole('button', { name: 'Sage', exact: true }).click(); await compose().getByRole('button', { name: 'Pin memo', exact: true }).click()
    await expect(compose()).toHaveAttribute('data-color', 'sage')
    await dialog().screenshot({ path: test.info().outputPath('01c-edit-color-dark.png') })
    await compose().locator('.memo-reminder-picker > summary').click(); await compose().getByRole('button', { name: 'Choose date and time…', exact: true }).click()
    await compose().getByLabel('Memo date', { exact: true }).fill('2027-01-08'); await compose().getByLabel('Memo time', { exact: true }).fill('15:30')
    await compose().getByRole('checkbox', { name: 'Remind me', exact: true }).check(); await compose().getByRole('combobox', { name: 'Repeat', exact: true }).selectOption('monthly')
    await compose().getByRole('button', { name: 'Apply', exact: true }).click(); await finish()
    const styled = (await snapshot()).items.find(item => item.title === 'Small things')!
    expect(styled).toMatchObject({ pinned: true, color: 'sage', labels: ['ideas'], repeat: 'monthly', date: '2027-01-08' })
    await expect(cards().filter({ hasText: 'Small things' }).locator('strong')).toContainText('Useful, and delightful.')
    await edit('Small things')
    await expect(colors().getByRole('button', { name: 'Sage', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await compose().getByRole('button', { name: 'Cancel', exact: true }).click()
    const memoActions = cards().filter({ hasText: 'Small things' }).getByLabel('Memo actions', { exact: true })
    await memoActions.click()
    await expect(cards().filter({ hasText: 'Small things' }).getByRole('button', { name: 'Archive', exact: true })).toBeVisible()
    await expect(view().getByRole('group', { name: 'Memo color', exact: true })).toHaveCount(0)
    await memoActions.click()

    await create('Coffee, camera, a quiet afternoon.', 'Weekend')
    await compose().getByRole('button', { name: 'Checklist', exact: true }).click(); await finish()
    const checklist = cards().filter({ hasText: 'Weekend' }).getByRole('checkbox')
    await expect(checklist).toBeEnabled(); await checklist.check()
    await expect.poll(async () => (await snapshot()).items.find(item => item.title === 'Weekend')?.text).toContain('[x]')

    // Paste an image through the real original attachment uploader.
    await create('A palette for the next little idea.', 'Visual notes')
    const png = await page!.evaluate(() => { const canvas = document.createElement('canvas'); canvas.width = 520; canvas.height = 250; const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#18383f'; ctx.fillRect(0,0,520,250); ctx.fillStyle = '#83afa5'; ctx.fillRect(28,30,210,140); ctx.fillStyle='#d7bc83'; ctx.fillRect(254,30,238,140); ctx.fillStyle='#eef0e4'; ctx.font='22px sans-serif'; ctx.fillText('A little room for ideas.',28,216); return canvas.toDataURL('image/png').split(',')[1]! })
    await compose().evaluate((element, data) => { const transfer = new DataTransfer(); transfer.items.add(new File([Uint8Array.from(atob(data), c=>c.charCodeAt(0))], 'palette.png', {type:'image/png'})); element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles:true, cancelable:true })) }, png)
    await expect(compose().locator('.memo-upload img')).toBeVisible(); await expect(compose().locator('.memo-upload')).toHaveCount(1)
    await compose().getByLabel('Choose memo attachments', { exact: true }).setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Keep these exact bytes.') })
    await expect(compose().locator('.memo-upload')).toHaveCount(2); await finish()
    await cards().filter({ hasText: 'Visual notes' }).getByRole('button', { name: 'Open attachment palette.png', exact: true }).click()
    await expect(page!.getByRole('dialog', { name: 'Attachment preview', exact: true })).toBeVisible(); await page!.keyboard.press('Escape')
    await expect(page!.getByRole('dialog', { name: 'Attachment preview', exact: true })).toHaveCount(0)
    await page!.screenshot({ path: test.info().outputPath('02-populated-dark.png') })
    await page!.getByRole('button', { name: 'Maximize pane', exact: true }).last().click(); await page!.screenshot({ path: test.info().outputPath('02b-board-dark-wide.png') }); await page!.getByTitle('Restore panes', { exact: true }).click()

    // Same-view filters and global search can repeatedly reveal the same memo.
    await view().getByRole('searchbox').fill('no matching text'); await expect(cards()).toHaveCount(0)
    await page!.keyboard.press('Control+Shift+f'); const search = page!.getByRole('dialog', { name: 'Search Rove', exact: true })
    await search.getByRole('combobox').fill('delightful'); await expect(search.getByText('Small things', { exact: true }).first()).toBeVisible(); await page!.keyboard.press('Enter')
    await expect(search).toHaveCount(0); await expect(cards().filter({ hasText: 'Small things' })).toBeFocused(); await expect(cards()).toHaveCount(4)
    await view().getByRole('searchbox').fill('unmatched again'); await page!.keyboard.press('Control+f'); await search.getByRole('combobox').fill('delightful'); await expect(search.getByText('Small things', { exact: true }).first()).toBeVisible(); await page!.keyboard.press('Enter'); await expect(search).toHaveCount(0); await expect(cards()).toHaveCount(4)
    await menu('Weekend', 'Archive'); await expect(cards()).toHaveCount(3); await view().getByRole('button', { name: 'Undo', exact: true }).click(); await expect(cards()).toHaveCount(4)
    await menu('Weekend', 'Archive'); await view().getByLabel('Memo filter', { exact: true }).selectOption('archive'); await expect(cards()).toHaveCount(1); await menu('Weekend', 'Unarchive')
    await view().getByLabel('Memo filter', { exact: true }).selectOption('notes'); await expect(cards()).toHaveCount(4)
    await menu('第二个想法', 'Delete memo'); await expect(cards()).toHaveCount(3); await view().getByLabel('Memo filter', { exact: true }).selectOption('trash'); await cards().getByRole('button', { name: 'Restore', exact: true }).last().click()
    await view().getByLabel('Memo filter', { exact: true }).selectOption('notes'); await expect(cards()).toHaveCount(4)

    // A second writer must not overwrite active local writing.
    await edit('Small things'); const before = (await snapshot()).items.find(item => item.id === styled.id)!
    await invoke('patch', { id: before.id, revision: before.revision, patch: { text: 'Updated by another writer' } })
    await input().fill('My concurrent writing must survive'); await compose().getByRole('button', { name: 'Save', exact: true }).click(); await expect(dialog()).toContainText('Changed elsewhere. Your writing is kept.'); await expect(input()).toHaveText('My concurrent writing must survive')
    await dialog().getByRole('button', { name: 'Keep mine as a new memo', exact: true }).click(); await expect(dialog()).toHaveCount(0); await expect(cards()).toHaveCount(5)
    expect((await snapshot()).items.find(item => item.id === before.id)!.text).toBe('Updated by another writer')

    // Source capture is offered only by the active memo module.
    const terminal = { id: (await page!.locator('.terminal-session').first().getAttribute('data-terminal-id'))! }
    await page!.evaluate(async id => { await window.rove.terminal.write(id, 'printf "memo-source-capture\\n"\r') }, terminal!.id)
    await page!.getByRole('tab', { name: /Terminal/ }).first().click()
    await page!.getByRole('button', { name: /Terminal actions for/ }).click(); await page!.getByRole('menuitem', { name: 'Save screen to Memos', exact: true }).click()
    await expect(view()).toBeVisible(); await expect.poll(async () => (await snapshot()).items.some(item => item.source?.kind === 'terminal' && item.text.includes('memo-source-capture'))).toBe(true)
    const captureCard = cards().filter({ hasText: 'memo-source-capture' }); await captureCard.locator('.memo-source-chip').click(); await captureCard.getByRole('button', { name: 'Open source', exact: true }).click()
    await expect(page!.locator('.terminal-session')).toBeVisible(); await open()

    // Backups include assets and repeated import does not overwrite newer notes.
    const count = (await snapshot()).items.length, file = await invoke<{ attachmentId: string; name: string; bytes: number }>('export')
    const result = await invoke<{ imported: number; skipped: number }>('import', { file, mediaType: 'application/zip' }); expect(result.imported).toBe(0); expect(result.skipped).toBe(count)
    await view().getByLabel('Memo library actions', { exact: true }).click()
    await app!.evaluate(({ BrowserWindow }, destination) => { BrowserWindow.getAllWindows()[0]!.webContents.session.once('will-download', (_, item) => item.setSavePath(destination)) }, test.info().outputPath('memos-backup.zip'))
    await view().getByRole('button', { name: 'Export backup', exact: true }).click()
    await expect.poll(async () => (await readFile(test.info().outputPath('memos-backup.zip')).catch(() => Buffer.alloc(0))).length).toBeGreaterThan(100)
    await expect(view().locator('.memo-error')).toHaveCount(0)
    await view().getByLabel('Choose memo backup', { exact: true }).setInputFiles(test.info().outputPath('memos-backup.zip'))
    await expect(view()).toContainText('Backup imported. Existing notes were preserved.'); expect((await snapshot()).items.length).toBe(count)
    await view().getByLabel('Memo library actions', { exact: true }).click()

    // The reminder lives outside the view and supports snooze plus recurrence.
    const current = (await snapshot()).items.find(item => item.id === styled.id)!, reminderAt = new Date(Date.now() + 1300).toISOString()
    await invoke('patch', { id: current.id, revision: current.revision, patch: { title: 'Outside the memo view', date: reminderAt.slice(0,10), at: null, timeZone: 'UTC', remindAt: reminderAt, repeat: 'daily' } })
    await page!.getByTitle('Close Memos view', { exact: true }).click(); await expect(view()).toHaveCount(0)
    const toast = page!.getByRole('complementary', { name: 'Memo reminder', exact: true }); await expect(toast).toContainText('Outside the memo view', { timeout: 10000 })
    await toast.getByRole('button', { name: 'In one hour', exact: true }).click(); await expect(toast).toHaveCount(0); await open()
    const snoozed = (await snapshot()).items.find(item => item.id === styled.id)!; expect(Date.parse(snoozed.remindAt!)).toBeGreaterThan(Date.now()+3500000)
    const due = new Date(Date.now()-1000).toISOString(); await invoke('patch', { id: snoozed.id, revision: snoozed.revision, patch: { remindAt: due } })
    await expect(toast).toBeVisible(); await toast.getByRole('button', { name: 'Dismiss reminder', exact: true }).click(); await expect(toast).toHaveCount(0)
    expect((await snapshot()).items.find(item => item.id === styled.id)!.repeat).toBe('daily')

    await create('Submitted writing survives restart', 'Saved note'); await finish(); await app!.close(); app = undefined
    await launch(); await open(); await expect(compose()).toHaveCount(0); await expect(cards().filter({ hasText: 'Submitted writing survives restart' })).toHaveCount(1)
    const preserved = (await snapshot()).items.find(item => item.id === styled.id)!.text
    await edit('Outside the memo view'); await input().fill('An unsubmitted edit must not survive a crash')
    const crashing = app!, mainPid = await crashing.evaluate(() => process.pid), closed = crashing.waitForEvent('close'); process.kill(mainPid, 'SIGKILL'); await closed; app = undefined
    await launch(); await open(); await expect(compose()).toHaveCount(0)
    expect((await snapshot()).items.find(item=>item.id===styled.id)!.text).toBe(preserved)
    await cards().filter({ hasText:'Visual notes' }).scrollIntoViewIfNeeded(); await expect(cards().filter({ hasText:'Visual notes' }).locator('.memo-image img')).toHaveJSProperty('naturalWidth', 520)
    const finalCount = (await snapshot()).items.filter(item=>!item.deletedAt&&!item.archivedAt).length
    await selectModule(page!, 'Memos'); await moduleAction(page!, page!.getByRole('article', { name: /^Installed module / }), 'Disable'); await expect(view()).toHaveCount(0); await expect(page!.locator('style[data-rove-memos]')).toHaveCount(0)
    await app!.close(); app = undefined
    const config = JSON.parse(await readFile(settings,'utf8')); config.locale={preference:'zh'}; config['rove-appearance']={palette:'paper'}; await writeFile(settings,JSON.stringify(config))
    await launch(); await page!.getByRole('button',{name:zh['Modules'],exact:true}).click(); await page!.getByRole('navigation',{name:zh['Choose a module'],exact:true}).getByRole('button').filter({has:page!.getByText(zh['Memos'],{exact:true})}).click()
    await page!.getByRole('button',{name:zh['Enable'],exact:true}).click(); await page!.getByRole('button',{name:zh['Open view'],exact:true}).click(); await expect(cards()).toHaveCount(finalCount)
    await expect(page!.locator('html')).toHaveAttribute('style', /color-scheme: light/)
    await page!.screenshot({path:test.info().outputPath('03-chinese-light-wide.png')})
    await app!.evaluate(({BrowserWindow})=>{const window=BrowserWindow.getAllWindows()[0]!;window.setMinimumSize(480,480);window.setSize(620,780)})
    await page!.getByRole('button',{name:zh['Hide Agent sidebar'],exact:true}).click();await page!.screenshot({path:test.info().outputPath('04-chinese-light-narrow.png')}); expect(await view().evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true)
    await view().getByRole('button',{name:zh['New memo'],exact:true}).click(); await expect(compose()).toBeInViewport()
    const localizedColors = compose().getByRole('group', { name: zh['Memo color'], exact: true })
    await expect(localizedColors).toBeInViewport()
    await localizedColors.getByRole('button', { name: zh['Rose'], exact: true }).click()
    await expect(compose()).toHaveAttribute('data-color', 'rose')
    expect(await compose().evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
    await page!.screenshot({path:test.info().outputPath('05-chinese-editor-narrow.png')})
    expect(errors).toEqual([])
  } catch(error) { if(page&&!page.isClosed()) await page.screenshot({path:test.info().outputPath('failure.png')}).catch(()=>{});throw error }
  finally { await test.info().attach('desktop-stderr',{body:stderr,contentType:'text/plain'});await test.info().attach('renderer-errors',{body:errors.join('\n'),contentType:'text/plain'});try{await app?.close()}finally{await rm(directory,{recursive:true,force:true})} }
})

test('memo submission retries attachments and editor excerpts retain their source through module changes', async () => {
  test.setTimeout(150_000)
  const root = await mkdtemp(join(tmpdir(), 'rove-memo-submit-')), workspace = join(root, 'workspace'), profile = join(root, 'profile')
  await mkdir(join(workspace,'Notes'),{recursive:true}); await mkdir(profile)
  await writeFile(join(profile,'settings.json'),JSON.stringify({locale:{preference:'en'}}))
  const document = {format:'rove-document',schemaVersion:1,id:crypto.randomUUID(),title:'Editor source',createdAt:'2026-12-18T00:00:00Z',updatedAt:'2026-12-18T00:00:00Z',tags:[],properties:{},blocks:[{id:'intro',type:'paragraph',content:[{type:'text',text:'Keep this selected idea close.',styles:{}}]}]}
  await writeFile(join(workspace,'Notes/source.rove.json'),JSON.stringify(document))
  const env=Object.fromEntries(Object.entries(process.env).filter(([key,value])=>value!==undefined&&!key.startsWith('ROVE_')&&key!=='ELECTRON_RUN_AS_NODE')) as Record<string,string>
  Object.assign(env,{ROVE_WORKSPACE:workspace,ROVE_DATA_HOME:join(root,'data'),ROVE_MODEL:'',SHELL:'/bin/bash'})
  const objects=join(root,'data/attachments/v1/file-objects'), held=objects+'.held'
  const blockUploads=async()=>{await mkdir(join(root,'data/attachments/v1'),{recursive:true});await rename(objects,held).catch(error=>{if(error.code!=='ENOENT')throw error});await writeFile(objects,'Fixture: attachment storage unavailable')}
  const allowUploads=async()=>{await rm(objects);await rename(held,objects).catch(error=>{if(error.code!=='ENOENT')throw error})}
  let app:ElectronApplication|undefined,page:Page|undefined;const errors:string[]=[]
  const launch=async()=>{app=await electron.launch({executablePath:require('electron'),args:['--disable-gpu',`--user-data-dir=${profile}`,resolve('apps/desktop')],env});page=await app.firstWindow();page.setDefaultTimeout(10000);page.on('pageerror',error=>errors.push(error.message));await waitForNativeStartup(page,60000)}
  const open=async(name:string,enable=false)=>{if(name==='Memos'&&!enable&&await view().isVisible())return;await selectModule(page!,name);if(enable)await page!.getByRole('button',{name:'Enable',exact:true}).click();await page!.getByRole('button',{name:'Open view',exact:true}).click()}
  const view=()=>page!.locator('.rove-memos'),compose=()=>view().locator('.memo-composer')
  const create=async(text:string)=>{await view().getByRole('button',{name:'New memo',exact:true}).click();await compose().getByRole('textbox',{name:'New memo text',exact:true}).fill(text)}
  const finish=async()=>{await compose().getByRole('button',{name:/^(Create memo|Save)$/,exact:true}).click();await expect(compose()).toHaveCount(0)}
  const file={name:'recover.txt',mimeType:'text/plain',buffer:Buffer.from('Local attachment survives a failed upload.')}
  try{
    await launch(); await open('Memos',true)
    await create('A canceled file never uploads.')
    await compose().getByLabel('Choose memo attachments',{exact:true}).setInputFiles(file)
    await expect(compose().locator('.memo-upload')).toContainText('Attached to this form')
    expect((await memoRpc<MemoSnapshot>(page!,'snapshot')).items).toHaveLength(0)
    await compose().getByRole('button',{name:'Cancel',exact:true}).click(); await expect(compose()).toHaveCount(0)
    await create('Retry without losing the writing.'); await blockUploads()
    await compose().getByLabel('Choose memo attachments',{exact:true}).setInputFiles({...file,name:'retry.txt'})
    await compose().getByRole('button',{name:'Create memo',exact:true}).click()
    await expect(compose().locator('.memo-upload')).toContainText('Attachment upload failed.')
    await expect(compose()).toContainText('Memo not saved. Retry or cancel.')
    expect((await memoRpc<MemoSnapshot>(page!,'snapshot')).items).toHaveLength(0)
    await page!.screenshot({path:test.info().outputPath('submission-failure.png')})
    await allowUploads(); await finish()
    const saved=(await memoRpc<MemoSnapshot>(page!,'snapshot')).items[0]!
    expect(saved.attachments[0]!.file.name).toBe('retry.txt')
    await create('A failed request can be canceled.'); await blockUploads()
    await compose().getByLabel('Choose memo attachments',{exact:true}).setInputFiles({...file,name:'cancel.txt'})
    await compose().getByRole('button',{name:'Create memo',exact:true}).click();await expect(compose()).toContainText('Memo not saved.')
    await page!.keyboard.press('Escape');await expect(compose()).toHaveCount(0);await allowUploads()
    await app!.close();app=undefined;await launch();await open('Memos');await expect(compose()).toHaveCount(0)
    expect((await memoRpc<MemoSnapshot>(page!,'snapshot')).items).toHaveLength(1)
    await create('A small code snippet.')
    await compose().getByRole('button',{name:'Code block',exact:true}).click();await expect(compose().locator('pre')).toBeVisible()
    await compose().getByRole('button',{name:'Code block',exact:true}).click();await expect(compose().locator('pre')).toHaveCount(0)
    await compose().getByRole('button',{name:'Code block',exact:true}).click();await finish()
    await expect(view().locator('.memo-card').filter({hasText:'A small code snippet.'}).locator('pre')).toBeVisible()
    await create('An ordinary link')
    await compose().getByRole('textbox',{name:'New memo text',exact:true}).press('Control+a');await compose().getByRole('button',{name:'Insert link',exact:true}).click()
    await compose().getByRole('textbox',{name:'Link URL',exact:true}).fill('https://example.org/memo');await compose().locator('.memo-link-form').getByRole('button',{name:'Insert link',exact:true}).click();await finish()
    await expect(view().locator('.memo-card a')).toHaveAttribute('href','https://example.org/memo')
    await create('A file dropped beside a thought.')
    await compose().evaluate(element=>{const transfer=new DataTransfer();transfer.items.add(new File(['Exact dropped bytes.'],'dropped.txt',{type:'text/plain'}));element.dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}))})
    await expect(compose().locator('.memo-upload')).toContainText('dropped.txt');await finish()
    await create('')
    await compose().getByRole('textbox',{name:'New memo text',exact:true}).evaluate(element=>{const transfer=new DataTransfer();transfer.setData('text/plain',Array.from({length:100},(_,index)=>`A longer thought, line ${index+1}.`).join('\n'));element.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true}))})
    await expect(compose().getByRole('textbox',{name:'New memo text',exact:true})).toContainText('A longer thought, line 100.');await finish()
    expect((await memoRpc<MemoSnapshot>(page!,'snapshot')).items.find(item=>item.text.includes('A longer thought'))!.text).toContain('A longer thought, line 100.')
    const longCard=view().locator('.memo-card').filter({hasText:'A longer thought, line 100.'});await longCard.getByRole('button',{name:'Read more',exact:true}).click()
    await expect(compose().getByRole('textbox',{name:'Edit memo text',exact:true})).toContainText('A longer thought, line 100.');await page!.keyboard.press('Escape');await expect(compose()).toHaveCount(0);await expect(longCard.getByRole('button',{name:'Read more',exact:true})).toBeFocused()

    await open('Text editor',true)
    const editor=page!.getByRole('region',{name:'Document editor',exact:true})
    await editor.getByRole('button',{name:'Switch document',exact:true}).click();const picker=page!.getByRole('dialog',{name:'Switch document',exact:true});await picker.getByRole('combobox').fill('Editor source');await picker.getByRole('combobox').press('Enter')
    const line=editor.locator('[data-id="intro"] .bn-inline-content');await expect(line).toContainText('Keep this selected idea close.');await line.click();await page!.waitForTimeout(220);await page!.keyboard.press('Home');await page!.keyboard.down('Shift');await page!.keyboard.press('End');await page!.keyboard.up('Shift')
    await expect.poll(()=>page!.evaluate(()=>window.getSelection()?.toString())).toBe('Keep this selected idea close.')
    await page!.getByRole('button',{name:'Selection extensions',exact:true}).click();const extensions=page!.getByRole('dialog',{name:'Selection extensions',exact:true})
    await extensions.getByRole('searchbox').fill('Save to Memos');await extensions.getByRole('searchbox').press('Enter')
    await expect(extensions).toContainText('Saved to Memos.');await extensions.getByRole('button',{name:'Close document panel',exact:true}).click();await open('Memos')
    await expect(view().locator('.memo-card').filter({hasText:'Keep this selected idea close.'})).toBeVisible()
    const captured=view().locator('.memo-card').filter({hasText:'Keep this selected idea close.'});await captured.locator('.memo-source-chip').click();await captured.getByRole('button',{name:'Open source',exact:true}).click();await expect(line).toBeVisible()
    expect(JSON.parse(await readFile(join(workspace,'Notes/source.rove.json'),'utf8'))).toEqual(document)
    await selectModule(page!,'Text editor');await moduleAction(page!,page!.getByRole('article',{name:'Installed module @rove/editor',exact:true}),'Disable');await open('Memos')
    await captured.getByRole('button',{name:'Open source',exact:true}).click();await expect(captured).toContainText('The source is no longer open. Your captured copy is kept.')
    await page!.screenshot({path:test.info().outputPath('editor-source-fallback.png')})
    await open('Text editor',true);await selectModule(page!,'Memos');await moduleAction(page!,page!.getByRole('article',{name:'Installed module @rove/memo',exact:true}),'Disable');await open('Text editor')
    await expect(page!.locator('style[data-rove-memos]')).toHaveCount(0)
    await editor.getByLabel('Document actions',{exact:true}).click();await expect(editor.locator('details[open]').getByRole('button',{name:'Document extensions',exact:true})).toHaveCount(0)
    expect(errors).toEqual([])
  }catch(error){if(page&&!page.isClosed())await page.screenshot({path:test.info().outputPath('failure.png')}).catch(()=>{});throw error}
  finally{try{await app?.close()}finally{await rm(root,{recursive:true,force:true})}}
})
