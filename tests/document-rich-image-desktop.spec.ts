import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { nativeCorpus } from './native-document-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('a local rich document keeps image actions usable beside non-text blocks', async () => {
  test.setTimeout(90000)
  const directory = await mkdtemp(join(tmpdir(), 'rove-rich-image-')), profile = join(directory, 'profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(join(directory, 'Notes')); await mkdir(evidence, { recursive: true })
  const original = nativeCorpus(), file = join(directory, 'Notes/rich.rove.json'), settings = join(profile, 'settings.json')
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#27d5d0"/></svg>'
  const asset = 'Notes/assets/' + createHash('sha256').update(svg).digest('hex') + '/image.svg'
  await mkdir(join(directory, asset, '..'), { recursive: true }); await writeFile(join(directory, asset), svg)
  original.blocks.find(block => block.id === 'image')!.props!.url = 'rove-asset:' + encodeURIComponent(asset) + '#' + encodeURIComponent('image/svg+xml')
  await writeFile(file, JSON.stringify(original)); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: directory, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page: Page | undefined
  const errors: string[] = []
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1400, 920)))
    await page.getByRole('button', { name: en['Hide Agent sidebar'], exact: true }).click()
    await selectModule(page, en['Text editor']); await page.getByRole('button', { name: en['Enable'], exact: true }).click()
    await page.getByRole('button', { name: en['Open view'], exact: true }).click()
    await page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: en['Pane actions for {value}'].replace('{value}', en['Text editor']), exact: true }) }).getByRole('button', { name: en['Maximize pane'], exact: true }).click()
    const canvas = page.locator('.bn-editor').filter({ has: page.locator('[data-id="paragraph"]') }).first()
    const image = canvas.locator('[data-id="image"] img')
    await expect(image).toHaveJSProperty('naturalWidth', 80)
    await image.click()
    const button = page.getByRole('button', { name: en['Image details'], exact: true })
    await expect(button).toBeVisible()
    const selectionGeometry = await canvas.evaluate(root => Array.from(root.querySelectorAll<HTMLElement>('*')).flatMap(element => {
      const overlay = getComputedStyle(element, '::after')
      if (overlay.content !== '""' || overlay.position !== 'absolute' || overlay.boxShadow === 'none') return []
      const bounds = element.getBoundingClientRect()
      return [{ tag: element.tagName, classes: element.className, block: element.closest('[data-id]')?.getAttribute('data-id'), display: getComputedStyle(element).display, position: getComputedStyle(element).position, width: bounds.width, height: bounds.height, overlayWidth: parseFloat(overlay.width), overlayHeight: parseFloat(overlay.height) }]
    }))
    await writeFile(join(evidence, 'image-selection-geometry.json'), JSON.stringify(selectionGeometry, null, 2))
    expect(selectionGeometry).toHaveLength(1)
    expect(selectionGeometry[0]!.block).toBe('image')
    expect(selectionGeometry[0]!.width).toBeGreaterThan(0)
    expect(selectionGeometry[0]!.overlayWidth).toBeCloseTo(selectionGeometry[0]!.width, 0)
    expect(selectionGeometry[0]!.overlayHeight).toBeCloseTo(selectionGeometry[0]!.height, 0)
    await page.screenshot({ path: join(evidence, 'image-selected.png'), caret: 'initial' })
    await button.click({ timeout: 5000 })
    const details = page.getByRole('dialog', { name: en['Image details'], exact: true })
    await details.getByLabel(en['Alternative text'], { exact: true }).fill('Image inside a rich document')
    await details.getByRole('button', { name: en['Apply image details'], exact: true }).click()
    await expect.poll(async () => (JSON.parse(await readFile(file, 'utf8')) as NoteDocument).blocks.find(block => block.id === 'image')!.props!.alt).toBe('Image inside a rich document')
    await expect(image).toHaveAttribute('alt', 'Image inside a rich document')
    const saved = JSON.parse(await readFile(file, 'utf8')) as NoteDocument
    expect(saved.blocks.filter(block => block.id !== 'image')).toEqual(original.blocks.filter(block => block.id !== 'image'))
    await image.hover()
    const handle = canvas.locator('[data-id="image"] .bn-resize-handle').last()
    await expect(handle).toHaveCSS('opacity', '1')
    const bounds = (await handle.boundingBox())!
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
    await page.mouse.down(); await page.mouse.move(bounds.x + bounds.width / 2 + 64, bounds.y + bounds.height / 2, { steps: 5 }); await page.mouse.up()
    await expect.poll(async () => Number((JSON.parse(await readFile(file, 'utf8')) as NoteDocument).blocks.find(block => block.id === 'image')!.props!.previewWidth)).toBeGreaterThan(320)
    // The same retained document must still work after its dock view remounts.
    await page.getByRole('button', { name: en['Maximize pane'], exact: true, pressed: true }).click()
    await page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: en['Pane actions for {value}'].replace('{value}', en['Text editor']), exact: true }) }).getByRole('button', { name: en['Maximize pane'], exact: true }).click()
    await image.click(); await button.click()
    await expect(details.getByLabel(en['Alternative text'], { exact: true })).toHaveValue('Image inside a rich document')
    await details.getByRole('button', { name: en['Close image panel'], exact: true }).click()
    await page.mouse.move(20, 20)
    await expect(handle).toHaveCSS('opacity', '0')
    // The document-end insertion target must create ordinary editable content.
    await canvas.locator(':scope > .bn-block-group > .bn-trailing-block').click()
    await page.keyboard.insertText('Writing after rich blocks')
    await expect.poll(async () => JSON.stringify((JSON.parse(await readFile(file, 'utf8')) as NoteDocument).blocks.at(-1)?.content)).toContain('Writing after rich blocks')
    await page.screenshot({ path: join(evidence, 'rich-document-end.png'), caret: 'initial' })
    expect(errors).toEqual([])
  } catch (error) {
    if (page) {
      await page.screenshot({ path: join(evidence, 'failure.png'), caret: 'initial' }).catch(() => {})
      await writeFile(join(evidence, 'failure.html'), await page.content())
    }
    throw error
  } finally { await app?.close(); await rm(directory, { recursive: true, force: true }) }
})
