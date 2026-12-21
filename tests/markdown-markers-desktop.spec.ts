import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown identities stay unobtrusive while source, navigation, media and ordinary editing remain intact', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-markers-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(evidence, { recursive: true })
  const original = '\ufeff# Clear writing\r\n\r\n[Jump to parent](#^parent)\r\n\r\n'
    + '- [x] Parent choice ^parent\r\n  - Nested choice ^child\r\n\r\n'
    + 'Literal \\^literal\r\n\r\n![Plain image](picture.svg)\r\n\r\nAfter plain.\r\n\r\n'
    + '![Anchored image](picture.svg)\r\n\r\n^picture\r\n\r\nAfter anchored.\r\n\r\n'
    + '```text\r\nLiteral ^code\r\n```\r\n\r\nVisible paragraph.\r\n^inline-marker\r\n\r\nTail.\n'
  const path = join(root, 'writing.md'), settings = join(profile, 'settings.json')
  await writeFile(path, original)
  await writeFile(join(root, 'picture.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#50cabb"/></svg>')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const errors: string[] = [], pids: number[] = []
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const content = () => shell().locator('[data-document-writing-surface] .cm-content').first()
  const mode = () => shell().getByLabel(t('Markdown view'), { exact: true })
  const disk = () => readFile(path, 'utf8')
  const top = async () => { await content().press('Control+Home') }
  const visibleText = () => content().evaluate(element => {
    const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT); let result = ''
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const parent = node.parentElement!, style = getComputedStyle(parent)
      if (parseFloat(style.fontSize) > 0 && style.visibility !== 'hidden' && parent.getClientRects().length) result += node.textContent
    }
    return result
  })
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page)
    await app.browserWindow(page).then(win => win.evaluate(win => { win.setMinimumSize(520, 640); win.setSize(1100, 1000) }))
    if (first) await page.getByRole('button', { name: en['Hide Agent sidebar'], exact: true }).click()
    if (first) {
      await selectModule(page, t('Text editor'))
      await page.getByRole('button', { name: t('Enable'), exact: true }).click()
      await page.getByRole('button', { name: t('Open view'), exact: true }).click()
    } else await expect(content()).toBeVisible()
    const pane = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: t('Pane actions for {value}').replace('{value}', t('Text editor')), exact: true }) })
    const maximize = pane.getByRole('button', { name: t('Maximize pane'), exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    if (first) {
      const native = page.getByRole('region', { name: t('Document editor'), exact: true })
      await native.getByLabel(t('Document actions'), { exact: true }).click()
      await native.getByRole('button', { name: t('Open source editor'), exact: true }).click()
      await openSourceFile(page, 'writing.md')
    }
    first = false
  }
  const layout = async () => {
    const rows = []
    for (const [imageName, after] of [['Plain image', 'After plain.'], ['Anchored image', 'After anchored.']]) {
      const image = content().getByRole('img', { name: imageName, exact: true })
      await image.scrollIntoViewIfNeeded()
      await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
      rows.push(await image.evaluate((image, after) => {
        const line = [...image.closest('.cm-content')!.querySelectorAll('.cm-line')].find(row => row.textContent === after)!
        return { image: image.getBoundingClientRect().bottom, prose: line.getBoundingClientRect().top, gap: line.getBoundingClientRect().top - image.getBoundingClientRect().bottom }
      }, after))
    }
    return rows
  }
  const paragraphSpacing = () => content().evaluate(element => {
    const lines = [...element.querySelectorAll('.cm-line')]
    const before = lines.find(line => line.textContent === 'Visible paragraph.')!.getBoundingClientRect()
    const after = lines.find(line => line.textContent === 'Tail.')!.getBoundingClientRect()
    return { height: before.height, step: after.top - before.top }
  })
  try {
    await launch(); await mode().selectOption('live'); await top()
    const before = await layout()
    const spacing = await paragraphSpacing()
    await writeFile(join(evidence, 'initial-layout.json'), JSON.stringify({ rows: before, spacing, visible: await visibleText() }, null, 2))
    await page.screenshot({ path: join(evidence, '01-live.png') })
    expect(await visibleText()).not.toContain('^parent'); expect(await visibleText()).not.toContain('^child')
    expect(await visibleText()).toContain('Visible paragraph.'); expect(await visibleText()).not.toContain('^inline-marker')
    expect(await visibleText()).toContain('^literal'); expect(await visibleText()).toContain('^code')
    expect(Math.abs(before[0]!.gap - before[1]!.gap)).toBeLessThan(2)
    expect(spacing.step).toBeGreaterThan(spacing.height * 1.5)
    expect(await disk()).toBe(original)

    await top(); await content().locator('.rove-md-link').filter({ hasText: 'Jump to parent' }).click({ modifiers: ['Control'] })
    await expect.poll(() => visibleText()).toContain('^parent')
    await content().press('End'); await content().press('ArrowLeft')
    await top(); await content().getByRole('checkbox', { name: t('Toggle Markdown checkbox'), exact: true }).click()
    await expect.poll(disk).toBe(original.replace('[x]', '[ ]'))
    await content().press('Control+z'); await expect.poll(disk).toBe(original)
    await top()

    // Keyboard movement into the collapsed marker restores its source line.
    await content().locator('.cm-line').filter({ hasText: /^After anchored\./ }).click()
    await content().press('Home'); await content().press('ArrowLeft'); await content().press('ArrowUp')
    await expect.poll(() => visibleText()).toContain('^picture')
    await content().press('End'); await page.keyboard.insertText('-edited')
    await expect.poll(disk).toBe(original.replace('^picture', '^picture-edited'))
    await content().press('Control+z'); await expect.poll(disk).toBe(original)
    await top(); expect(Math.abs((await layout())[0]!.gap - (await layout())[1]!.gap)).toBeLessThan(2)
    await page.screenshot({ path: join(evidence, '02-live-after-edit.png') })

    await mode().selectOption('source'); await content().press('Control+a'); await content().press('Control+c')
    expect(await app!.evaluate(({ clipboard }) => clipboard.readText())).toBe(original)
    await mode().selectOption('reading'); await top()
    expect(await visibleText()).not.toContain('^parent'); expect(await visibleText()).not.toContain('^picture')
    expect(await visibleText()).toContain('Visible paragraph.')
    const readingSpacing = await paragraphSpacing()
    expect(readingSpacing.step).toBeGreaterThan(readingSpacing.height * 1.5)
    await expect(content().getByRole('checkbox', { name: t('Toggle Markdown checkbox'), exact: true })).toBeDisabled()
    expect(Math.abs((await layout())[0]!.gap - (await layout())[1]!.gap)).toBeLessThan(2)
    await page.screenshot({ path: join(evidence, '03-reading.png') })
    expect(await disk()).toBe(original)

    const saved = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app!.browserWindow(page).then(win => win.evaluate(win => win.setSize(620, 1000)))
    await mode().selectOption('live'); await top()
    expect(await visibleText()).not.toContain('^parent'); expect(await visibleText()).toContain('^literal')
    await page.screenshot({ path: join(evidence, '04-chinese-light.png') })
    await app!.close(); app = undefined
    await launch(); await top(); expect(await disk()).toBe(original)
    expect(await visibleText()).not.toContain('^parent')
    await expect.poll(() => content().getByRole('img', { name: 'Anchored image', exact: true }).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(120)
    expect(errors).toEqual([])
    await writeFile(join(evidence, 'qualification.json'), JSON.stringify({ pids, errors, retainedWorkspace: root, source: original }, null, 2))
  } finally {
    if (page && !page.isClosed()) await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {})
    await app?.close()
    await writeFile(join(evidence, 'cleanup.json'), JSON.stringify({ pids, errors, processes: pids.map(pid => { let running = false; try { process.kill(pid, 0); running = true } catch {} return { pid, running } }) }, null, 2))
  }
})
