import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile, chmod, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
const require = createRequire(resolve('apps/desktop/package.json'))

test('two independent desktop clients retain denied-write drafts and merge concurrent replies through original file review', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-comment-clients-')), evidence = test.info().outputPath('evidence'), notes = join(root, 'Notes')
  await mkdir(notes); await mkdir(evidence, { recursive: true })
  const threadId = crypto.randomUUID(), commentId = crypto.randomUUID(), at = '2026-12-15T00:00:00.000Z', path = join(notes, 'shared.rove.json')
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Shared discussion', createdAt: at, updatedAt: at, tags: [], properties: {}, blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'A useful passage.', styles: {} }] }],
    comments: { [threadId]: { id: threadId, createdAt: at, initialCommentId: commentId, quote: 'useful', anchors: [{ blockId: 'body', from: 3, to: 9, text: 'useful' }], comments: { [commentId]: { id: commentId, userId: crypto.randomUUID(), createdAt: at, updatedAt: at, body: [{ id: 'comment-body', type: 'paragraph', content: [{ type: 'text', text: 'Discuss this together.', styles: {} }] }] } } } } }
  await writeFile(path, JSON.stringify(note)); const original = await readFile(path, 'utf8')
  const apps: ElectronApplication[] = [], pages: Page[] = [], errors: string[] = []; let succeeded = false
  const shell = (page: Page) => page.getByRole('region', { name: 'Document editor', exact: true })
  const panel = (page: Page) => page.getByRole('complementary', { name: 'Document comments', exact: true })
  const launch = async (name: string) => {
    const profile = join(root, '.' + name); await mkdir(profile)
    const settings = join(profile, 'settings.json'); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '', XDG_DATA_HOME: join(profile, 'data') }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    const app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env }); apps.push(app)
    const page = await app.firstWindow(); pages.push(page); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click(); await selectModule(page, 'Text editor')
    const enable = page.getByRole('button', { name: 'Enable', exact: true }); if (await enable.isVisible()) await enable.click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(shell(page).getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(note.title)
    await shell(page).getByRole('button', { name: 'Document comments', exact: true }).click(); await expect(panel(page)).toContainText('Discuss this together.'); await expect(panel(page)).not.toContainText('The referenced passage is no longer attached.')
    return page
  }
  const reply = async (page: Page, text: string) => {
    await page.bringToFront(); await panel(page).getByRole('button', { name: 'Reply to discussion', exact: true }).click()
    const composer = panel(page).locator('.bn-editor[contenteditable=true]'); await composer.click(); await page.keyboard.type(text)
    await panel(page).getByRole('button', { name: 'Post comment', exact: true }).click()
    await expect(shell(page).getByRole('button', { name: 'Retry save', exact: true })).toBeVisible()
  }
  try {
    const first = await launch('first'), second = await launch('second')
    await chmod(notes, 0o555)
    await reply(first, 'First client reply.'); await reply(second, 'Second client reply.')
    expect(await readFile(path, 'utf8')).toBe(original)
    await first.screenshot({ path: join(evidence, '01-denied-write-draft.png') })
    await chmod(notes, 0o755)
    await first.bringToFront(); await shell(first).getByRole('button', { name: 'Retry save', exact: true }).click()
    await expect.poll(async () => (await readFile(path, 'utf8')).includes('First client reply.')).toBe(true)
    await second.bringToFront(); await shell(second).getByRole('button', { name: 'Review disk version', exact: true }).click()
    const review = second.getByRole('dialog', { name: 'Compare external changes', exact: true })
    await expect(review).toContainText('These changes can be combined without conflicts.')
    await review.getByRole('button', { name: 'Apply merge', exact: true }).click()
    await expect.poll(async () => { const value = await readFile(path, 'utf8'); return value.includes('First client reply.') && value.includes('Second client reply.') }).toBe(true)
    await expect(panel(second)).toContainText('First client reply.'); await expect(panel(second)).toContainText('Second client reply.')
    await expect(panel(first)).toContainText('Second client reply.')
    const saved = JSON.parse(await readFile(path, 'utf8')) as NoteDocument, comments = Object.values(saved.comments![threadId]!.comments)
    expect(comments).toHaveLength(3); expect(new Set(comments.map(comment => comment.userId)).size).toBe(3)
    await expect(panel(second)).not.toContainText('The referenced passage is no longer attached.')
    await expect(panel(second).locator('[data-comment-id]').first()).toContainText('Discuss this together.')
    await second.screenshot({ path: join(evidence, '02-merged-clients.png') })
    await panel(second).getByRole('button', { name: 'Edit comment', exact: true }).first().click()
    const secondDraft = panel(second).locator('.bn-editor[contenteditable=true]')
    await secondDraft.click(); await second.keyboard.press('Control+a'); await second.keyboard.type('Keep my unsubmitted draft.')
    await first.bringToFront(); await panel(first).getByRole('button', { name: 'Edit comment', exact: true }).first().click()
    const firstDraft = panel(first).locator('.bn-editor[contenteditable=true]')
    await firstDraft.click(); await first.keyboard.press('Control+a'); await first.keyboard.type('Updated by the first client.')
    await panel(first).getByRole('button', { name: 'Post comment', exact: true }).click()
    await expect.poll(async () => (await readFile(path, 'utf8')).includes('Updated by the first client.')).toBe(true)
    await expect(panel(second)).toContainText('Updated by the first client.')
    await second.bringToFront(); await panel(second).getByRole('button', { name: 'Post comment', exact: true }).click()
    await expect(panel(second).getByRole('alert')).toHaveText('This comment changed while you were editing. Your draft has been kept.')
    await expect(secondDraft).toContainText('Keep my unsubmitted draft.')
    expect(await readFile(path, 'utf8')).not.toContain('Keep my unsubmitted draft.')
    await second.screenshot({ path: join(evidence, '03-stale-comment-draft.png') })
    await panel(second).getByRole('button', { name: 'Discard comment', exact: true }).click()
    expect(errors).toEqual([]); await writeFile(join(evidence, 'result.json'), JSON.stringify({ errors, independentProcesses: apps.map(app => app.process().pid), saved }, null, 2)); succeeded = true
  } finally {
    await chmod(notes, 0o755)
    if (!succeeded) for (const [index, page] of pages.entries()) { await page.screenshot({ path: join(evidence, 'failure-' + index + '.png') }).catch(() => {}); await writeFile(join(evidence, 'failure-' + index + '.html'), await page.content()).catch(() => {}) }
    for (const app of apps) await app.close(); await rm(root, { recursive: true, force: true })
  }
})
