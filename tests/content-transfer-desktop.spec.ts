import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { markdownAnchors } from '../packages/editor/src/shared/markdown-links.js'
import type { DocumentBlock, NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const blockZh = createRequire(resolve('packages/editor/package.json'))('@blocknote/core/locales').zh
const words = (text: string) => [{ type: 'text', text, styles: {} }]
const paragraph = (id: string, text: string): DocumentBlock => ({ id, type: 'paragraph', content: words(text) })
const numbered = (id: string, text: string, start?: number): DocumentBlock => ({ ...paragraph(id, text), type: 'numberedListItem', ...(start !== undefined ? { props: { start } } : {}) })

for (const positions of ['edges', 'passages'] as const) test(`all mixed-format ${positions} copy and move paths preserve real attachments, repair references, preview destinations and undo exact files through restart`, async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-content-transfer-ui-')), profile = join(root, 'profile'), artifacts = test.info().outputPath('evidence')
  for (const folder of [profile, artifacts, join(root, 'Notes'), join(root, 'Docs')]) await mkdir(folder, { recursive: true })
  const settingsPath = join(profile, 'settings.json')
  await writeFile(settingsPath, JSON.stringify({ locale: { preference: 'en' } }))
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#5d86b8"/></svg>'
  const asset = 'Notes/assets/' + createHash('sha256').update(svg).digest('hex') + '/sample.svg'
  await mkdir(dirname(join(root, asset)), { recursive: true }); await writeFile(join(root, asset), svg)
  const note = (title: string, blocks: DocumentBlock[]): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title,
    createdAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z', tags: ['retained'], properties: { keep: true }, blocks })
  const native = note('Rich source', [paragraph('stay', 'Keep this paragraph.'), { ...paragraph('group', 'Transfer this group'), children: [
    { id: 'nested', type: 'bulletListItem', content: words('Nested passage'), children: [{ id: 'child', type: 'bulletListItem', content: words('Child passage') }] },
    { id: 'picture', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', alt: 'Original image', name: 'sample.svg', caption: 'Image caption' } },
    { id: 'code', type: 'codeBlock', props: { language: 'js' }, content: words('const unchanged = 42;') },
  ] }])
  const target = note('Rich destination', positions === 'edges' ? [paragraph('existing', 'Existing rich destination')]
    : [paragraph('existing', 'Existing rich destination'), { ...paragraph('container', 'Nested destination group'), children: [numbered('before-pivot', 'Before the destination pivot', 7), numbered('pivot', 'Destination pivot'), numbered('after-pivot', 'After the destination pivot')] },
      { id: 'columns', type: 'roveColumns', props: { gap: 24 }, children: [
        { id: 'left-column', type: 'roveColumn', props: { width: 1 }, children: [paragraph('before-column', 'Before the column pivot'), paragraph('column-pivot', 'Column destination pivot'), paragraph('after-column', 'After the column pivot')] },
        { id: 'right-column', type: 'roveColumn', props: { width: 1 }, children: [paragraph('right-content', 'Unchanged right column')] },
      ] }, paragraph('final', 'Final rich destination')])
  const richPath = 'Notes/source.rove.json', nativeTarget = 'Notes/target.rove.json', markdownPath = 'source.md', markdownTarget = 'Docs/destination.md'
  const sourceMarkdown = '\ufeff---\r\nkeep: true\r\n---\r\n\r\n# Markdown source ^heading\r\n\r\nParagraph **bold** ^paragraph\r\n\r\n- Parent\r\n  - Child\r\n\r\n![Original image](' + asset + ' "Image caption")\r\n\r\n^picture\r\n\r\n| Name | Value |\r\n| --- | --- |\r\n| Alpha | 42 |\r\n'
  const richHref = documentLink({ documentId: native.id, blockId: 'child' })
  const references = '# References\n\n[Rich child](' + richHref + ')\n\n[Heading](source.md#markdown-source) [Heading block](source.md#^heading) [Block](source.md#^paragraph) [Image](source.md#^picture)\n'
  const targetMarkdown = positions === 'edges' ? '# Markdown destination\n\nExisting destination\n'
    : '\ufeff---\r\nkeep: target\r\n---\r\n\r\n# Markdown destination\r\n\r\nExisting destination\r\n\r\n' + Array.from({ length: 24 }, (_, index) => `Passage ${index + 1}\r\n\r\n`).join('') + '```text\r\nDestination pivot\r\n```\r\n\r\n^destination-pivot\r\n\r\nFinal destination\r\n'
  const originals = new Map([[richPath, JSON.stringify(native)], [nativeTarget, JSON.stringify(target)], [markdownPath, sourceMarkdown], [markdownTarget, targetMarkdown], ['references.md', references]])
  for (const [path, text] of originals) await writeFile(join(root, path), text)
  const read = (path: string) => readFile(join(root, path), 'utf8')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settingsPath, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, succeeded = false
  const errors: string[] = [], pids: number[] = []
  const rich = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const source = () => page.getByRole('region', { name: 'Text editor', exact: true })
  const open = async (title: string) => {
    await page.getByRole('button', { name: 'Switch document', exact: true }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Switch document', exact: true })
    await dialog.getByRole('combobox').fill(title); await dialog.getByRole('combobox').press('Enter'); await expect(dialog).toHaveCount(0)
    // Closing the switcher starts asynchronous navigation. Wait for the actual
    // destination before a subsequent application restart or document action.
    if (title.startsWith('Rich ')) await expect(rich().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(title)
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!)
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (first && await maximize.count()) await maximize.click()
    first = false
  }
  const begin = async (format: 'native' | 'markdown', kind: 'copy' | 'move') => {
    const command = kind === 'copy' ? 'Copy to document…' : 'Move to document…'
    if (format === 'native') {
      await open('Rich source')
      await rich().locator('[data-id=group] .bn-inline-content').first().hover()
      await page.getByRole('button', { name: 'Open block menu', exact: true }).click()
      await page.getByRole('menuitem', { name: command, exact: true }).click()
    } else {
      await open('Markdown source')
      await source().getByLabel('Markdown view', { exact: true }).selectOption('source')
      await source().getByRole('textbox', { name: 'Editor text', exact: true }).press('Control+a')
      await source().getByLabel('Editor actions', { exact: true }).click()
      await source().getByRole('button', { name: command, exact: true }).click()
    }
    return page.getByRole('dialog', { name: kind === 'copy' ? 'Copy blocks to document' : 'Move blocks to document', exact: true })
  }
  try {
    await launch()
    const pairs: ['native' | 'markdown', 'native' | 'markdown'][] = [['native', 'markdown'], ['markdown', 'native'], ['markdown', 'markdown']]
    if (positions === 'passages') pairs.push(['native', 'native'])
    for (const [from, to] of pairs) for (const kind of ['copy', 'move'] as const) {
      await test.step(`${from} to ${to}: ${kind}`, async () => {
        const dialog = await begin(from, kind), title = to === 'native' ? 'Rich destination' : 'Markdown destination'
        const inColumn = positions === 'passages' && from === 'native' && to === 'native', pointLabel = inColumn ? 'Column destination pivot' : 'Destination pivot'
        await expect(dialog.getByRole('searchbox', { name: 'Destination document', exact: true })).toBeFocused()
        await dialog.getByRole('searchbox', { name: 'Destination document', exact: true }).fill(title)
        await dialog.getByRole('combobox', { name: 'Insert at', exact: true }).selectOption(positions === 'edges' ? kind === 'copy' ? 'start' : 'end' : kind === 'copy' ? 'before' : 'after')
        await dialog.getByRole('navigation', { name: 'Destination documents', exact: true }).getByRole('button').filter({ hasText: title }).click()
        const apply = dialog.getByRole('button', { name: kind === 'copy' ? 'Copy blocks' : 'Move blocks', exact: true })
        if (positions === 'passages') {
          await expect(apply).toBeDisabled()
          const picker = dialog.getByRole('region', { name: 'Destination passages', exact: true })
          if (to === 'markdown') {
            await picker.getByRole('button', { name: 'Next results', exact: true }).click()
            await expect(picker.getByRole('button', { name: 'Destination pivot', exact: true })).toBeVisible()
          }
          const search = picker.getByRole('searchbox', { name: 'Search destination content', exact: true })
          await search.fill(pointLabel)
          const point = picker.getByRole('button', { name: pointLabel, exact: true })
          await point.focus(); await point.press('Enter')
          await expect(point).toHaveAttribute('aria-current', 'true')
          await expect(picker.getByRole('status')).toHaveText((kind === 'copy' ? 'Before: ' : 'After: ') + pointLabel)
        }
        await expect(apply).toBeEnabled()
        if (positions === 'passages') await expect(dialog.getByRole('region', { name: 'Destination passages', exact: true }).getByRole('button', { name: pointLabel, exact: true })).toBeFocused()
        const preview = dialog.getByRole('region', { name: 'Destination preview', exact: true })
        const inserted = preview.getByRole('region', { name: 'Inserted content', exact: true })
        await expect(inserted).toContainText(from === 'native' ? 'Child passage' : 'Paragraph')
        await expect(inserted.getByLabel('Reusable content preview', { exact: true })).not.toContainText('^rove-')
        if (positions === 'passages') {
          await expect(preview).not.toContainText(to === 'native' ? 'Existing rich destination' : 'Existing destination')
          await expect(preview.getByRole('region', { name: kind === 'copy' ? 'Following content' : 'Preceding content', exact: true })).toContainText(pointLabel)
          if (to === 'native') await expect(preview).toContainText(inColumn ? 'Inside: Column 1' : 'Inside: Nested destination group')
          if (to === 'native' && !inColumn) {
            await expect(preview.getByRole('region', { name: 'Preceding content', exact: true }).locator('[data-content-type=numberedListItem]')).toHaveAttribute('data-index', kind === 'copy' ? '7' : '8')
            await expect(preview.getByRole('region', { name: 'Following content', exact: true }).locator('[data-content-type=numberedListItem]')).toHaveAttribute('data-index', '1')
          }
        }
        await expect.poll(() => inserted.getByRole('img', { name: 'Original image', exact: true }).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(120)
        const overview = preview.getByRole('button', { name: 'Show full document', exact: true })
        await overview.focus(); await overview.press('Enter')
        await expect(preview.getByRole('button', { name: 'Show insertion', exact: true })).toBeFocused()
        await expect(preview).toContainText(to === 'native' ? 'Existing rich destination' : 'Existing destination')
        if (positions === 'passages' && to === 'native' && !inColumn) await expect(preview.locator('[data-content-type=numberedListItem]').filter({ hasText: /^Destination pivot$/ })).toHaveAttribute('data-index', kind === 'copy' ? '1' : '8')
        for (const [path, original] of originals) expect(await read(path), path).toBe(original)
        await preview.getByRole('button', { name: 'Show insertion', exact: true }).press('Enter')
        await expect(inserted).toContainText(from === 'native' ? 'Child passage' : 'Paragraph')
        await page.screenshot({ path: join(artifacts, `${from}-${to}-${kind}.png`) })
        if (positions === 'passages') {
          await inserted.scrollIntoViewIfNeeded()
          await page.screenshot({ path: join(artifacts, `${from}-${to}-${kind}-content.png`) })
        }
        await apply.click(); await expect(dialog.getByRole('status').filter({ hasText: /^Transfer complete$/ })).toHaveText('Transfer complete')
        const destination = await read(to === 'native' ? nativeTarget : markdownTarget)
        expect(destination).toContain(from === 'native' ? 'Child passage' : 'Paragraph')
        if (to === 'native') {
          const document = JSON.parse(destination) as NoteDocument
          expect(document.properties).toEqual(target.properties)
          const transferred = positions === 'edges' ? document.blocks : inColumn ? document.blocks.find(block => block.id === 'columns')!.children![0]!.children! : document.blocks.find(block => block.id === 'container')!.children!
          if (positions === 'edges') expect((kind === 'copy' ? document.blocks.at(-1) : document.blocks[0])?.id).toBe('existing')
          else {
            expect(document.blocks.map(block => block.id)).toEqual(['existing', 'container', 'columns', 'final'])
            const before = inColumn ? 'before-column' : 'before-pivot', pivot = inColumn ? 'column-pivot' : 'pivot', after = inColumn ? 'after-column' : 'after-pivot'
            expect(transferred[0]!.id).toBe(before); expect(transferred.at(-1)!.id).toBe(after)
            const pivotAt = transferred.findIndex(block => block.id === pivot), insertedAt = transferred.findIndex(block => ![before, pivot, after].includes(block.id))
            expect(kind === 'copy' ? insertedAt < pivotAt : insertedAt > pivotAt).toBe(true)
            expect(document.blocks.find(block => block.id === 'columns')!.children![1]).toEqual(target.blocks.find(block => block.id === 'columns')!.children![1])
          }
          if (from === 'markdown') {
            expect(transferred.some(block => block.type === 'table')).toBe(true)
            const list = transferred.find(block => block.type === 'bulletListItem')
            expect(list?.children?.[0]?.type).toBe('bulletListItem')
          }
          expect(JSON.stringify(document.blocks)).toContain('rove-asset:')
          expect(JSON.stringify(document.blocks)).not.toContain('^paragraph')
        } else {
          const originalAt = destination.indexOf('# Markdown destination'), addedAt = destination.indexOf(from === 'native' ? 'Transfer this group' : '# Markdown source')
          if (positions === 'edges') expect(kind === 'copy' ? addedAt < originalAt : addedAt > originalAt).toBe(true)
          else {
            const pivotAt = destination.indexOf('```text'), markerAt = destination.indexOf('^destination-pivot')
            expect(kind === 'copy' ? addedAt < pivotAt : addedAt > markerAt).toBe(true)
            expect(destination).toContain('```text\r\nDestination pivot\r\n```\r\n\r\n^destination-pivot')
            expect(destination.startsWith(targetMarkdown.slice(0, targetMarkdown.indexOf('```text')))).toBe(true)
            expect(destination.endsWith('Final destination\r\n')).toBe(true)
          }
          if (from === 'native') expect(markdownAnchors(destination).filter(anchor => anchor.anchor.startsWith('^'))).toHaveLength(positions === 'edges' ? 5 : 6)
        }
        if (kind === 'copy') {
          expect(await read(from === 'native' ? richPath : markdownPath)).toBe(originals.get(from === 'native' ? richPath : markdownPath))
          expect(await read('references.md')).toBe(references)
        } else {
          if (from === 'native') {
            expect((JSON.parse(await read(richPath)) as NoteDocument).blocks.map(block => block.id)).toEqual(['stay'])
            expect(await read('references.md')).not.toContain(richHref)
          } else {
            expect(await read(markdownPath)).toBe('\ufeff---\r\nkeep: true\r\n---\r\n\r\n\r\n')
            expect(await read('references.md')).not.toContain('(source.md#')
          }
        }
        if (from === 'markdown' && to === 'markdown' && kind === 'move') {
          await dialog.getByRole('button', { name: 'Done', exact: true }).click()
          await open('Rich destination'); await app!.close(); app = undefined
          await launch(); await open('Rich destination')
          await rich().getByLabel('Document actions', { exact: true }).click()
          await rich().getByRole('button', { name: 'Block transfers', exact: true }).click()
          const history = page.getByRole('dialog', { name: 'Block transfers', exact: true })
          await history.getByRole('navigation').getByRole('button').filter({ hasText: 'Transfer complete' }).click()
          await history.getByRole('button', { name: 'Undo transfer', exact: true }).click()
          await expect(history.getByRole('navigation').getByRole('button').filter({ hasText: 'Transfer complete' })).toHaveCount(0)
          await history.getByRole('button', { name: 'Close', exact: true }).click()
        } else {
          await dialog.getByRole('button', { name: 'Undo transfer', exact: true }).click(); await expect(dialog.getByRole('status')).toHaveText('Transfer undone')
          await dialog.getByRole('button', { name: 'Done', exact: true }).click()
        }
        for (const [path, original] of originals) expect(await read(path), path).toBe(original)
        expect(await read(asset)).toBe(svg)
      })
    }
    if (positions === 'passages') await test.step('changing destination discards the previous passage and keyboard navigation selects a fresh target', async () => {
      const dialog = await begin('native', 'copy')
      const destinationSearch = dialog.getByRole('searchbox', { name: 'Destination document', exact: true })
      await destinationSearch.fill('Rich destination')
      await dialog.getByRole('navigation', { name: 'Destination documents', exact: true }).getByRole('button').click()
      await dialog.getByRole('combobox', { name: 'Insert at', exact: true }).selectOption('before')
      const picker = dialog.getByRole('region', { name: 'Destination passages', exact: true }), choices = picker.getByRole('navigation')
      await choices.getByRole('button').first().focus(); await page.keyboard.press('ArrowDown')
      await expect(choices.getByRole('button').nth(1)).toBeFocused()
      await page.keyboard.press('End'); await expect(choices.getByRole('button').last()).toBeFocused()
      await page.keyboard.press('Home'); await page.keyboard.press('Enter')
      const apply = dialog.getByRole('button', { name: 'Copy blocks', exact: true }); await expect(apply).toBeEnabled()
      await destinationSearch.fill('Markdown destination')
      await dialog.getByRole('navigation', { name: 'Destination documents', exact: true }).getByRole('button').click()
      await expect(apply).toBeDisabled(); await expect(picker.getByRole('status')).toHaveText('Choose a passage to preview the insertion.')
      await picker.getByRole('searchbox').fill('not present anywhere'); await expect(picker).toContainText('No matching passages.')
      await picker.getByRole('searchbox').fill('Destination pivot'); await picker.getByRole('button', { name: 'Destination pivot', exact: true }).click()
      await expect(apply).toBeEnabled(); await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
      for (const [path, original] of originals) expect(await read(path), path).toBe(original)
    })
    if (positions === 'passages') await test.step('late insertion previews start at the actual passage and retain adjacent reference-defined media', async () => {
      const longTarget = '# Markdown destination\n\n' + Array.from({ length: 1200 }, (_, index) => `Earlier ${index}\n\n`).join('')
        + '![Original image][adjacent]\n\n^adjacent-image\n\nDestination pivot\n\nFollowing text\n\n[adjacent]: ../' + asset + '\n'
      await writeFile(join(root, markdownTarget), longTarget)
      const dialog = await begin('native', 'copy')
      await dialog.getByRole('searchbox', { name: 'Destination document', exact: true }).fill('Markdown destination')
      await dialog.getByRole('combobox', { name: 'Insert at', exact: true }).selectOption('before')
      await dialog.getByRole('navigation', { name: 'Destination documents', exact: true }).getByRole('button').click()
      const picker = dialog.getByRole('region', { name: 'Destination passages', exact: true })
      await picker.getByRole('searchbox').fill('Destination pivot'); await picker.getByRole('button', { name: 'Destination pivot', exact: true }).click()
      const apply = dialog.getByRole('button', { name: 'Copy blocks', exact: true }); await expect(apply).toBeEnabled()
      const preview = dialog.getByRole('region', { name: 'Destination preview', exact: true })
      await expect(preview).not.toContainText('Earlier')
      const inserted = preview.getByRole('region', { name: 'Inserted content', exact: true })
      await expect(inserted).toContainText('Transfer this group')
      await expect(preview.getByRole('region', { name: 'Following content', exact: true })).toContainText('Destination pivot')
      const before = preview.getByRole('region', { name: 'Preceding content', exact: true })
      await expect.poll(() => before.getByRole('img', { name: 'Original image', exact: true }).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(120)
      await inserted.scrollIntoViewIfNeeded(); await page.screenshot({ path: join(artifacts, 'late-insertion-context.png') })
      await preview.getByRole('button', { name: 'Show full document', exact: true }).click()
      await expect(preview.getByRole('status')).toContainText('This preview is shortened.')
      await preview.getByText('Markdown source', { exact: true }).click(); await expect(preview.locator('pre').last()).toContainText('Earlier 1199')
      await preview.getByRole('button', { name: 'Show insertion', exact: true }).click(); await expect(inserted).toContainText('Child passage')
      expect(await read(markdownTarget)).toBe(longTarget)
      await apply.click(); await expect(dialog.getByRole('status').filter({ hasText: /^Transfer complete$/ })).toHaveText('Transfer complete')
      const saved = await read(markdownTarget)
      expect(saved.indexOf('Transfer this group')).toBeGreaterThan(saved.indexOf('Earlier 1199'))
      expect(saved.indexOf('Transfer this group')).toBeLessThan(saved.indexOf('Destination pivot'))
      await dialog.getByRole('button', { name: 'Undo transfer', exact: true }).click(); await expect(dialog.getByRole('status')).toHaveText('Transfer undone')
      expect(await read(markdownTarget)).toBe(longTarget); expect(await read(asset)).toBe(svg)
      await dialog.getByRole('button', { name: 'Done', exact: true }).click()
      await writeFile(join(root, markdownTarget), targetMarkdown)
    })
    if (positions === 'passages') await test.step('unfinished formulas refuse unsafe appends while insertion before the formula remains reversible', async () => {
      const unfinished = targetMarkdown + '\r\n$$\r\na + b\r\n'
      await writeFile(join(root, markdownTarget), unfinished)
      const dialog = await begin('native', 'copy')
      await dialog.getByRole('searchbox', { name: 'Destination document', exact: true }).fill('Markdown destination')
      await dialog.getByRole('navigation', { name: 'Destination documents', exact: true }).getByRole('button').click()
      await expect(dialog.getByRole('alert')).toContainText('Finish the open Markdown block')
      const apply = dialog.getByRole('button', { name: 'Copy blocks', exact: true }); await expect(apply).toBeDisabled()
      expect(await read(markdownTarget)).toBe(unfinished); expect(await read(richPath)).toBe(originals.get(richPath))
      await page.screenshot({ path: join(artifacts, 'unfinished-formula-refused.png') })
      await dialog.getByRole('combobox', { name: 'Insert at', exact: true }).selectOption('before')
      const picker = dialog.getByRole('region', { name: 'Destination passages', exact: true })
      await picker.getByRole('searchbox').fill('a + b'); await picker.getByRole('button', { name: 'a + b', exact: true }).click()
      await expect(apply).toBeEnabled(); await apply.click()
      await expect(dialog.getByRole('status').filter({ hasText: /^Transfer complete$/ })).toHaveText('Transfer complete')
      const destination = await read(markdownTarget)
      expect(destination.indexOf('Transfer this group')).toBeLessThan(destination.lastIndexOf('$$'))
      expect(destination.endsWith('$$\r\na + b\r\n')).toBe(true)
      await dialog.getByRole('button', { name: 'Undo transfer', exact: true }).click(); await expect(dialog.getByRole('status')).toHaveText('Transfer undone')
      expect(await read(markdownTarget)).toBe(unfinished)
      await dialog.getByRole('button', { name: 'Done', exact: true }).click()
      await writeFile(join(root, markdownTarget), targetMarkdown)
    })
    await test.step('manual drafts and newer destination files survive refused transfers', async () => {
      await open('Markdown source')
      await source().getByLabel('Editor actions', { exact: true }).click()
      await source().getByRole('button', { name: 'Editor settings', exact: true }).click()
      const panel = page.getByRole('complementary', { name: 'Editor settings', exact: true })
      await panel.getByLabel('Automatically save workspace files', { exact: true }).uncheck()
      await panel.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
      await expect(panel.getByRole('status')).toHaveText('Editor preferences applied.')
      await panel.getByRole('button', { name: 'Close editor panel', exact: true }).click()
      const text = source().getByRole('textbox', { name: 'Editor text', exact: true })
      await text.press('Control+End'); await page.keyboard.insertText('Unsaved manual draft')
      await text.press('Control+a'); await source().getByLabel('Editor actions', { exact: true }).click()
      await source().getByRole('button', { name: 'Copy to document…', exact: true }).click()
      await expect(source().getByRole('alert')).toContainText('Save or resolve')
      await expect(page.getByRole('dialog', { name: 'Copy blocks to document', exact: true })).toHaveCount(0)
      expect(await read(markdownPath)).toBe(sourceMarkdown)
      await expect(text).toContainText('Unsaved manual draft')
      await text.press('Control+z')
      const dialog = await begin('markdown', 'copy')
      await dialog.getByRole('searchbox', { name: 'Destination document', exact: true }).fill('Rich destination')
      await dialog.getByRole('navigation').getByRole('button').filter({ hasText: 'Rich destination' }).click()
      await expect(dialog.getByRole('button', { name: 'Copy blocks', exact: true })).toBeEnabled()
      const newer = JSON.stringify({ ...target, title: 'Newer external writing' })
      await writeFile(join(root, nativeTarget), newer)
      await dialog.getByRole('button', { name: 'Copy blocks', exact: true }).click()
      await expect(dialog.getByRole('alert')).toContainText('Preview the transfer again.')
      expect(await read(nativeTarget)).toBe(newer); expect(await read(markdownPath)).toBe(sourceMarkdown)
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
      await writeFile(join(root, nativeTarget), originals.get(nativeTarget)!)
    })
    await test.step('Chinese light mixed-format preview fits a compact native window', async () => {
      await open('Rich source'); await app!.close(); app = undefined
      const settings = JSON.parse(await readFile(settingsPath, 'utf8'))
      await writeFile(settingsPath, JSON.stringify({ ...settings, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
      pids.push(app.process().pid!); page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
      const window = await app.browserWindow(page)
      await window.evaluate(window => { window.setMinimumSize(420, 500); window.unmaximize() })
      await expect.poll(() => window.evaluate(window => window.isMaximized())).toBe(false)
      await window.evaluate(window => window.setContentSize(520, 740))
      await expect.poll(() => page.evaluate(() => innerWidth)).toBe(520)
      await page.locator('[data-id=group] .bn-inline-content').first().hover()
      await page.getByRole('button', { name: blockZh.side_menu.drag_handle_label, exact: true }).click()
      await page.getByRole('menuitem', { name: zh['Copy to document…'], exact: true }).click()
      const dialog = page.getByRole('dialog', { name: zh['Copy blocks to document'], exact: true })
      await dialog.getByRole('searchbox', { name: zh['Destination document'], exact: true }).fill('Markdown destination')
      await dialog.getByRole('navigation').getByRole('button').filter({ hasText: 'Markdown destination' }).click()
      if (positions === 'passages') {
        await dialog.getByRole('combobox', { name: zh['Insert at'], exact: true }).selectOption('after')
        const picker = dialog.getByRole('region', { name: zh['Destination passages'], exact: true })
        await picker.getByRole('searchbox', { name: zh['Search destination content'], exact: true }).fill('Destination pivot')
        await picker.getByRole('button', { name: 'Destination pivot', exact: true }).click()
        await expect(picker.getByRole('status')).toContainText('Destination pivot')
      }
      await expect(dialog.getByRole('button', { name: zh['Copy blocks'], exact: true })).toBeEnabled()
      const preview = dialog.getByRole('region', { name: zh['Destination preview'], exact: true })
      const inserted = preview.getByRole('region', { name: zh['Inserted content'], exact: true })
      await expect(inserted.getByLabel(zh['Reusable content preview'], { exact: true })).toContainText('Child passage')
      await inserted.scrollIntoViewIfNeeded()
      expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
      const close = dialog.getByRole('button', { name: zh['Close block transfer'], exact: true }), bounds = (await close.boundingBox())!
      expect(bounds.width).toBeGreaterThanOrEqual(28); expect(bounds.height).toBeLessThan(40)
      await page.screenshot({ path: join(artifacts, 'chinese-light-compact.png') }); await close.click()
      await expect(dialog).toHaveCount(0)
    })
    expect(errors).toEqual([])
    succeeded = true
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(artifacts, 'failure.png') }); await writeFile(join(artifacts, 'failure.html'), await page.content()) }
    throw error
  } finally {
    await app?.close(); await writeFile(join(artifacts, 'errors.json'), JSON.stringify(errors, null, 2)); await writeFile(join(artifacts, 'processes.json'), JSON.stringify(pids))
    if (succeeded) await rm(root, { recursive: true, force: true })
    else await writeFile(join(artifacts, 'workspace.txt'), root)
  }
})
