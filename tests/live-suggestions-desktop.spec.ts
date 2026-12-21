import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { nativeCorpus, paragraph } from './native-document-fixture.js'
import { duplicateBlocks } from '../packages/editor/src/shared/block-operations.js'
import { captureBlockSuggestion } from '../packages/editor/src/shared/document-block-suggestions.js'
import { captureCommentPassage } from '../packages/editor/src/shared/document-comment-anchors.js'
import { NativeDocumentCodec } from '../packages/editor/src/host/native-document.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { openWorkspacePicker } from './workbench-actions.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('independent live desktops accept rich and text suggestions with exact decisions, undo, continued typing and restart', async () => {
  test.setTimeout(240000)
  const directory = await mkdtemp(join(tmpdir(), 'rove-live-suggestions-desktop-')), root = join(directory, 'workspace'), evidence = test.info().outputPath('evidence')
  await mkdir(join(root, 'Notes'), { recursive: true }); await mkdir(evidence, { recursive: true })
  const original = nativeCorpus(), file = join(root, 'Notes/shared.rove.json')
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#27d5d0"/></svg>'
  const asset = 'Notes/assets/' + createHash('sha256').update(svg).digest('hex') + '/image.svg'
  await mkdir(join(root, asset, '..'), { recursive: true }); await writeFile(join(root, asset), svg)
  original.blocks.find(block => block.id === 'image')!.props!.url = 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml'
  original.blocks.push(paragraph('last', 'Independent writing'))
  const suggestion = captureBlockSuggestion(original, ['callout'])
  suggestion.blocks[0]!.content = [{ type: 'text', text: 'Reviewed callout', styles: {} }]
  suggestion.blocks[0]!.children!.push(...duplicateBlocks(original.blocks.filter(block => ['image', 'table'].includes(block.id))))
  const richThread = crypto.randomUUID(), richComment = crypto.randomUUID(), textThread = crypto.randomUUID(), textComment = crypto.randomUUID(), author = crypto.randomUUID()
  const passage = captureCommentPassage(new NativeDocumentCodec(original).node, 3, 8)
  original.comments = {
    [richThread]: { id: richThread, createdAt: original.createdAt, quote: 'Review mixed blocks', anchors: [], initialCommentId: richComment,
      comments: { [richComment]: { id: richComment, userId: author, createdAt: original.createdAt, updatedAt: original.updatedAt, body: [paragraph('rich-explanation', 'Review the nested table and image')], blockSuggestion: suggestion } } },
    [textThread]: { id: textThread, createdAt: original.createdAt, quote: passage.anchors.map(anchor => anchor.text).join('\n'), anchors: passage.anchors, initialCommentId: textComment,
      comments: { [textComment]: { id: textComment, userId: author, createdAt: original.createdAt, updatedAt: original.updatedAt, body: [paragraph('text-explanation', '')], suggestion: { passage, replacements: ['Welcome'] } } } },
  }
  await writeFile(file, JSON.stringify(original))
  const apps: ElectronApplication[] = [], errors: string[] = []
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined
  const editor = (page: Page) => page.getByRole('region', { name: en['Document editor'], exact: true })
  const canvas = (page: Page) => editor(page).locator('.bn-editor').filter({ has: page.locator('[data-id="last"]') }).first()
  const comments = (page: Page) => editor(page).getByRole('complementary', { name: en['Document comments'], exact: true })
  const thread = (page: Page, id: string) => comments(page).locator('[data-thread-id="' + id + '"]')
  const read = async () => JSON.parse(await readFile(file, 'utf8')) as NoteDocument
  const launch = async (name: string) => {
    const profile = join(directory, name), workspace = join(profile, 'workspace'), settings = join(profile, 'settings.json')
    await mkdir(workspace, { recursive: true }); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: workspace, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY']) delete env[key as keyof typeof env]
    const app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env }); apps.push(app)
    const local = await app.firstWindow(); await waitForNativeStartup(local); await openWorkspacePicker(local)
    await local.getByRole('button', { name: en['Connect to Host'], exact: true }).click()
    const dialog = local.getByRole('dialog', { name: en['Connect to Host'], exact: true })
    await dialog.getByLabel(en['Host sign-in URL'], { exact: true }).fill(host!.loginUrl)
    const opening = app.waitForEvent('window'); await dialog.getByRole('button', { name: en['Connect'], exact: true }).click()
    const page = await opening; page.on('pageerror', error => errors.push(error.message))
    await expect(page.getByRole('button', { name: en['Modules'], exact: true })).toBeVisible({ timeout: 45000 })
    await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1400, 920)))
    const hideAgent = page.getByRole('button', { name: en['Hide Agent sidebar'], exact: true }); if (await hideAgent.isVisible()) await hideAgent.click()
    await selectModule(page, en['Text editor'])
    const enable = page.getByRole('button', { name: en['Enable'], exact: true }), open = page.getByRole('button', { name: en['Open view'], exact: true })
    if (await enable.isVisible()) await enable.click({ timeout: 5000 }).catch(async error => { if (!await open.isEnabled()) throw error })
    await open.click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: en['Pane actions for {value}'].replace('{value}', en['Text editor']), exact: true }) }).getByRole('button', { name: en['Maximize pane'], exact: true })
    if (await maximize.isVisible()) await maximize.click()
    // This private library has one note, opened by the normal startup owner.
    // Wait for its canvas instead of toggling navigation during initial layout.
    await expect(canvas(page)).toBeVisible(); return { app, page }
  }
  const show = async (page: Page, label: 'Live editing' | 'Document comments') => {
    const actions = editor(page).getByLabel(en['Editor actions'], { exact: true })
    await (await actions.count() ? actions : editor(page).getByLabel(en['Document actions'], { exact: true })).click()
    await editor(page).getByRole('button', { name: en[label], exact: true }).first().click()
    return editor(page).getByRole('complementary', { name: en[label], exact: true })
  }
  try {
    host = await remoteWorkspaceHost(root)
    const a = await launch('first'), b = await launch('second')
    for (const { page } of [a, b]) {
      const panel = await show(page, 'Live editing')
      await panel.getByRole('button', { name: en['Join live editing'], exact: true }).click()
      await expect(panel).toContainText(en['Live editing connected']); await panel.getByRole('button', { name: en['Close document panel'], exact: true }).click()
    }
    await show(a.page, 'Document comments')
    const apply = thread(a.page, richThread).getByRole('button', { name: en['Apply suggested edit'], exact: true })
    await expect(apply).toBeEnabled(); await apply.click()
    await expect.poll(async () => (await read()).comments![richThread]!.comments[richComment]!.blockSuggestion!.decision?.accepted).toBe(true)
    await expect(canvas(b.page).locator('[data-id="callout"]').first()).toContainText('Reviewed callout')
    await expect.poll(async () => (await read()).blocks.find(block => block.id === 'callout')).toEqual(suggestion.blocks[0])
    await expect(editor(a.page).getByRole('button', { name: en['Undo accepted changes'], exact: true })).toBeEnabled()
    await a.page.screenshot({ path: join(evidence, '01-accepted-while-live.png'), caret: 'initial' })
    await editor(a.page).getByRole('button', { name: en['Undo accepted changes'], exact: true }).click()
    await expect.poll(async () => (await read()).blocks).toEqual(original.blocks)
    await expect.poll(async () => (await read()).comments![richThread]!.comments[richComment]!.blockSuggestion!.decision).toBeUndefined()
    await editor(a.page).getByRole('button', { name: en['Redo accepted changes'], exact: true }).click()
    await expect.poll(async () => (await read()).blocks.find(block => block.id === 'callout')).toEqual(suggestion.blocks[0])
    await show(b.page, 'Document comments'); await thread(b.page, textThread).getByRole('button', { name: en['Apply suggested edit'], exact: true }).click()
    await expect(canvas(a.page).locator('[data-id="paragraph"]').first()).toContainText('Welcome world')
    await expect.poll(async () => (await read()).comments![textThread]!.comments[textComment]!.suggestion!.decision?.accepted).toBe(true)
    await comments(b.page).getByRole('button', { name: en['Close document panel'], exact: true }).click()
    const last = canvas(a.page).locator('[data-id="last"] .bn-inline-content').first()
    await last.click(); await a.page.keyboard.press('Home'); await a.page.keyboard.insertText('Continued ')
    await expect(canvas(b.page).locator('[data-id="last"]').first()).toContainText('Continued Independent writing')
    await expect(editor(b.page).getByRole('button', { name: en['Undo accepted changes'], exact: true })).toHaveCount(0)
    await a.page.keyboard.press('Control+z'); await expect(canvas(b.page).locator('[data-id="last"]').first()).toHaveText('Independent writing')
    expect((await read()).comments![textThread]!.comments[textComment]!.suggestion!.decision!.accepted).toBe(true)
    await comments(a.page).getByRole('button', { name: en['Close document panel'], exact: true }).click()
    const live = await show(a.page, 'Live editing'); await expect(live).toContainText(en['Live editing connected'])
    await live.getByRole('button', { name: en['Close document panel'], exact: true }).click()
    await b.app.close(); apps.splice(apps.indexOf(b.app), 1)
    const restarted = await launch('second-restart'); await show(restarted.page, 'Document comments')
    await expect(thread(restarted.page, richThread)).toContainText(en['Suggestion accepted'])
    await expect(thread(restarted.page, textThread)).toContainText(en['Suggestion accepted'])
    const assets = canvas(restarted.page).locator('[data-id="callout"] img')
    await expect(assets).toHaveCount(1); await expect(assets).toHaveJSProperty('naturalWidth', 80)
    expect((await read()).blocks.filter(block => block.type === 'provider.unavailable')).toEqual(original.blocks.filter(block => block.type === 'provider.unavailable'))
    await restarted.page.screenshot({ path: join(evidence, '02-restarted-rich-result.png'), caret: 'initial' })
    const preferences = join(root, '.rove-data/settings.json'), savedPreferences = JSON.parse(await readFile(preferences, 'utf8'))
    await writeFile(preferences, JSON.stringify({ ...savedPreferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await restarted.app.browserWindow(restarted.page).then(window => window.evaluate(win => { win.setMinimumSize(520, 640); win.setContentSize(620, 860) }))
    await expect(restarted.page.getByRole('complementary', { name: zh['Document comments'], exact: true })).toContainText(zh['Suggestion accepted'])
    await expect(restarted.page.getByText(zh['Rendering preview…'], { exact: true })).toHaveCount(0)
    expect(await restarted.page.evaluate(() => innerWidth)).toBe(620)
    await restarted.page.screenshot({ path: join(evidence, '03-chinese-light-narrow.png'), caret: 'initial' })
    await writeFile(join(evidence, 'saved-document.json'), JSON.stringify(await read(), null, 2))
    expect(errors).toEqual([])
  } catch (error) {
    for (const [index, app] of apps.entries()) for (const page of app.windows().slice(-1)) {
      await page.screenshot({ path: join(evidence, 'failure-' + index + '.png'), caret: 'initial', mask: [page.locator('input')] }).catch(() => {})
      // Host connection forms contain private sign-in URLs. Keep editor text only.
      if (await editor(page).count()) await writeFile(join(evidence, 'failure-' + index + '.txt'), await editor(page).innerText())
    }
    throw error
  } finally { for (const app of apps.reverse()) await app.close(); await host?.stop(); await rm(directory, { recursive: true, force: true }) }
})
