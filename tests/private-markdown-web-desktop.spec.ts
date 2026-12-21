import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { readMarkdownComments } from '../packages/editor/src/shared/markdown-comments.js'
import { markdownWebCards, markdownWebSource } from '../packages/editor/src/shared/markdown-web.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
const require = createRequire(resolve('apps/desktop/package.json'))

test('private web cards retain independent editing, history, players, recovery and exact reviewed acceptance', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-private-web-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  for (const directory of [profile, evidence, join(root, 'docs')]) await mkdir(directory, { recursive: true })
  const card = (title: string, embed = false) => markdownWebSource({ href: embed ? 'https://vimeo.com/12345' : 'https://example.com/', title, description: 'A retained local reference.', siteName: 'Example', display: embed ? 'embed' : 'bookmark' })
  const settings = join(profile, 'settings.json'), path = join(root, 'docs/writing.md')
  const original = '\ufeff# Independent cards\r\n\nOriginal paragraph.\r\n\n' + card('Primary card').replaceAll('\n', '\r\n') + '\r\n\nTail.\n'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } })); await writeFile(path, original)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, succeeded = false, players = 0
  const errors: string[] = [], pids: number[] = [], disk = () => readFile(path, 'utf8')
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true }), text = () => shell().locator('.cm-content').first()
  const comments = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const replacement = () => comments().getByRole('textbox', { name: t('Markdown replacement'), exact: true })
  const privateCards = () => comments().locator('[data-markdown-web-card]')
  const primaryCard = () => shell().locator('[data-markdown-web-card]').filter({ hasText: 'Primary card' })
  const dialog = () => page.getByRole('dialog', { name: t('Link card'), exact: true })
  const action = async (key: keyof typeof en) => { await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t(key), exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await app.context().route('https://player.vimeo.com/video/**', async route => {
      players++
      await route.fulfill({ contentType: 'text/html', body: '<!doctype html><p>Independent player fixture</p><script>addEventListener("message", e => { if(e.data?.method === "ping") parent.postMessage({event:"ready"},"*") })</script>' })
    })
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    const enable = page.getByRole('button', { name: 'Enable', exact: true }), open = page.getByRole('button', { name: 'Open view', exact: true })
    if (await enable.isVisible()) { try { await enable.click({ timeout: 3000 }) } catch (error) { if (!await open.isEnabled()) throw error } }
    await open.click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    if (first) {
      const document = page.getByRole('region', { name: 'Document editor', exact: true })
      await document.getByLabel('Document actions', { exact: true }).click(); await document.getByRole('button', { name: 'Open source editor', exact: true }).click()
      await openSourceFile(page, 'docs/writing.md')
    }
    first = false; await expect(text()).toBeVisible()
  }
  const source = async () => {
    await comments().getByLabel(t('Suggested Markdown view'), { exact: true }).selectOption('source')
    return (await replacement().locator('.cm-line').allTextContents()).join('\n')
  }
  const live = async () => {
    await comments().getByLabel(t('Suggested Markdown view'), { exact: true }).selectOption('live'); await replacement().press('Control+End')
    await expect(privateCards()).toHaveCount(2)
  }
  const apply = async () => { await dialog().getByRole('button', { name: t('Apply link card'), exact: true }).click(); await expect(dialog()).toHaveCount(0) }
  const edit = async (title: string, next: string) => {
    await privateCards().filter({ hasText: title }).getByRole('button', { name: t('Edit link card'), exact: true }).click()
    await expect(dialog().getByLabel(t('Link title'), { exact: true })).toHaveValue(title)
    await expect(dialog().getByRole('textbox', { name: t('Link description'), exact: true })).toHaveValue('A retained local reference.')
    await dialog().getByLabel(t('Link title'), { exact: true }).fill(next); await apply()
  }
  const player = () => privateCards().filter({ has: page.getByRole('button', { name: t('Load embedded content'), exact: true }) })
  const embedded = () => comments().locator('[data-markdown-web-card=embed]')
  const load = async () => {
    await player().getByRole('button', { name: t('Load embedded content'), exact: true }).click()
    await expect(embedded().locator('iframe')).toBeVisible(); await expect(embedded().getByRole('status')).toHaveCount(0)
  }
  try {
    await launch(); await shell().getByLabel('Markdown view', { exact: true }).selectOption('source')
    await text().press('Control+Home'); await text().press('Control+f')
    const find = shell().getByRole('textbox', { name: 'Find', exact: true }); await find.fill('Original paragraph.'); await find.press('Enter'); await find.press('Escape')
    await page.keyboard.press('Control+Alt+m'); await comments().getByRole('button', { name: 'Suggest changes to this passage', exact: true }).click()
    await comments().getByLabel('Suggested Markdown view', { exact: true }).selectOption('source')
    const initial = 'Private introduction.\n\n' + card('Private bookmark') + '\n\n> - ' + card('Private player', true).replaceAll('\n', '\n>   ') + '\n>   \n>   Private tail.'
    await replacement().fill(initial); await live()
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('live')
    if (!await comments().isVisible()) await action('Document comments')
    await live()
    await expect(primaryCard()).toHaveCount(1); await expect(privateCards()).toHaveCount(2); expect(players).toBe(0)
    await edit('Private bookmark', 'Edited private bookmark')
    const edited = await source(); expect(markdownWebCards(edited).map(item => item.details.title)).toEqual(['Edited private bookmark', 'Private player'])
    await replacement().press('Control+z'); expect(await source()).toBe(initial)
    await replacement().press('Control+Shift+z'); expect(await source()).toBe(edited); await live()
    await edit('Private player', 'Edited nested player'); await page.keyboard.insertText(' Continued after card.')
    const continued = await source(); expect(continued).toContain('>    Continued after card.Private tail.')
    expect(markdownWebCards(continued).map(item => item.details.title)).toEqual(['Edited private bookmark', 'Edited nested player'])
    expect(await disk()).toBe(original); await live()
    await privateCards().first().getByRole('button', { name: 'Edit link card', exact: true }).click()
    await dialog().getByLabel('Link title', { exact: true }).fill('Discarded change'); await dialog().press('Escape')
    await expect(dialog()).toHaveCount(0); await expect(replacement()).toBeFocused(); expect(await source()).toBe(continued); await live()
    // Inject a selection race after modal capture; no production internals or file owner are substituted.
    await privateCards().first().getByRole('button', { name: 'Edit link card', exact: true }).click()
    await dialog().getByLabel('Link title', { exact: true }).fill('Stale change')
    await replacement().dispatchEvent('keydown', { key: 'ArrowLeft', code: 'ArrowLeft', bubbles: true })
    await dialog().getByRole('button', { name: 'Apply link card', exact: true }).click()
    await expect(dialog().getByRole('alert')).toHaveText('The link card changed. Open it again before applying changes.')
    await dialog().getByRole('button', { name: 'Close link card', exact: true }).click(); expect(await source()).toBe(continued); await live()
    // The primary renderer remains registered while private widgets are mounted.
    // Discussion layout keeps the primary pointer action reachable.
    const primaryEdit = primaryCard().getByRole('button', { name: 'Edit link card', exact: true })
    await primaryEdit.click()
    await dialog().getByLabel('Link description', { exact: true }).fill('Updated independently.'); await apply()
    await expect.poll(async () => markdownWebCards(await disk())[0]?.details.description).toBe('Updated independently.')
    const saved = await disk(); if (!await comments().isVisible()) await action('Document comments')
    expect(await source()).toBe(continued); await live()
    await load(); const beforeTyping = players
    await replacement().press('Control+End'); await page.keyboard.insertText(' More private text.')
    await expect(embedded().locator('iframe')).toHaveCount(1); expect(players).toBe(beforeTyping)
    await page.screenshot({ path: join(evidence, '01-private-live-cards.png') })
    await embedded().getByRole('button', { name: 'Unload embedded content', exact: true }).click(); await expect(embedded().locator('iframe')).toHaveCount(0)
    await load(); const finalSource = await source(); await expect(comments().locator('iframe')).toHaveCount(0)
    await live(); await expect(embedded().locator('iframe')).toHaveCount(0)
    await privateCards().first().getByRole('button', { name: 'Edit embed source', exact: true }).click()
    await expect(privateCards()).toHaveCount(1); await expect(replacement()).toContainText('<figure data-rove-web')
    await replacement().press('Control+End'); await expect(privateCards()).toHaveCount(2)
    await load(); await comments().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await expect(shell().locator('iframe')).toHaveCount(0); await action('Document comments'); await live(); await expect(embedded().locator('iframe')).toHaveCount(0)
    await expect(comments()).toContainText('Comment draft saved on this device.'); expect(await disk()).toBe(saved)
    await app!.close(); app = undefined; await launch(); if (!await comments().isVisible()) await action('Document comments')
    expect(await source()).toBe(finalSource); await live(); expect(await disk()).toBe(saved); await expect(embedded().locator('iframe')).toHaveCount(0)
    const prefs = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await expect(privateCards().first().getByRole('button', { name: t('Edit link card'), exact: true })).toBeVisible()
    await privateCards().first().getByRole('button', { name: t('Edit link card'), exact: true }).click()
    await page.screenshot({ path: join(evidence, '02-chinese-card-dialog.png') })
    await dialog().getByRole('button', { name: t('Close link card'), exact: true }).click()
    await page.screenshot({ path: join(evidence, '03-chinese-live-cards.png') })
    await comments().getByRole('button', { name: t('Post suggestion'), exact: true }).click()
    const review = comments().getByRole('region', { name: t('Suggested edit'), exact: true })
    await expect(review.locator('[data-web-link]')).toHaveCount(2)
    await expect(review).toContainText('Edited nested player')
    await expect.poll(async () => Object.keys(readMarkdownComments(await disk()).threads).length).toBe(1)
    const posted = await disk(), metadata = readMarkdownComments(posted), thread = Object.values(metadata.threads)[0]!
    expect(thread.comments[thread.initialCommentId!]!.suggestion!.replacement).toBe(finalSource)
    expect(posted.startsWith(saved)).toBe(true)
    await comments().getByRole('button', { name: t('Apply suggested edit'), exact: true }).click()
    await expect.poll(async () => readMarkdownComments(await disk()).threads[thread.id]?.comments[thread.initialCommentId!]?.suggestion?.decision?.accepted).toBe(true)
    const accepted = await disk(), acceptedData = readMarkdownComments(accepted)
    expect(accepted.slice(0, acceptedData.region!.from)).toBe(posted.slice(0, metadata.region!.from).replace('Original paragraph.', finalSource.replaceAll('\n', '\r\n')))
    await expect(shell().locator('.rove-markdown-discussions')).toHaveCount(1)
    await comments().getByRole('button', { name: t('Close document panel'), exact: true }).click()
    await text().press('Control+z'); await expect.poll(disk).toBe(posted); await text().press('Control+Shift+z'); await expect.poll(disk).toBe(accepted)
    await expect(shell().locator('.rove-markdown-discussions')).toHaveCount(1)
    await app!.close(); app = undefined
    const closingPrefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...closingPrefs, locale: { preference: 'en' } })); chinese = false
    await launch(); expect(await disk()).toBe(accepted)
    await expect(shell().locator('.rove-markdown-discussions')).toHaveCount(1)
    await text().press('Control+Home'); await expect(shell().locator('[data-markdown-web-card]')).toHaveCount(3)
    expect(errors).toEqual([]); succeeded = true
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ players, original, saved, finalSource, posted, accepted }, null, 2))
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.txt'), await page.locator('body').innerText().catch(() => '')) }
    await app?.close().catch(() => {}); await writeFile(join(evidence, 'processes.json'), JSON.stringify({ root, pids, errors, succeeded }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
