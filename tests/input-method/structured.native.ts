import { test, expect } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { editorFixture, key, pinyin } from './editor-fixture.js'
import { openSourceFile } from '../editor-actions.js'
import { documentText } from '../../packages/editor/src/shared/document.js'
import { zh } from '../../packages/runtime/src/i18n/zh.js'

test('native alternative candidates are visible, selectable and saved without inserting navigation keys', async () => {
  const f = await editorFixture('candidates', [{ id: 'candidate', type: 'paragraph', content: [] }], '')
  try {
    await f.launch()
    const content = f.page().locator('[data-id="candidate"] .bn-inline-content').first()
    await content.click(); await pinyin('shi'); await f.panel('01-candidates')
    await key('Down'); await f.panel('02-second-candidate'); await key('space')
    await expect(content).toHaveText('时')
    await expect.poll(async () => documentText((await f.saved()).blocks)).toBe('时')
    await writeFile(f.settings, JSON.stringify({ locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await f.app().browserWindow(f.page()).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 780) }))
    await expect(f.page().getByRole('region', { name: zh['Document editor'], exact: true })).toBeVisible()
    await content.click(); await key('End'); await pinyin('nihao'); await f.panel('03-chinese-narrow-candidates')
    await key('space'); await expect(content).toHaveText('时你好')
    await expect.poll(async () => documentText((await f.saved()).blocks)).toBe('时你好')
    await f.screenshot('04-chinese-committed')
  } finally { await f.close() }
})

test('native structured blocks and metadata preserve composition, selection and saved structure', async () => {
  const f = await editorFixture('structured', [
    { id: 'heading', type: 'paragraph', content: [] },
    { id: 'list', type: 'bulletListItem', content: [] },
    { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[], []] }, { cells: [[], []] }] } },
  ], '---\nTopic: original\n---\n# Structured\n\n| Header | Other |\n| --- | --- |\n| Value | Keep |\n')
  const doc = () => f.page().getByRole('region', { name: 'Document editor', exact: true })
  const content = (id: string) => doc().locator('[data-id="' + id + '"] .bn-inline-content').first()
  const block = async (id: string) => (await f.saved()).blocks.find(block => block.id === id)!
  try {
    await f.launch()
    await content('heading').click(); await key('Control_L', 'Alt_L', '2')
    await pinyin('zhongwen'); await key('space')
    await expect.poll(async () => (await block('heading')).type).toBe('heading')
    await expect.poll(async () => documentText([await block('heading')])).toBe('中文')
    await content('list').click(); await pinyin('nihao'); await key('space')
    await key('Return'); await pinyin('zhongwen'); await key('space')
    await expect.poll(async () => (await f.saved()).blocks.filter(block => block.type === 'bulletListItem').map(block => documentText([block]))).toEqual(['你好', '中文'])

    const cell = (row: number, column: number) => doc().locator('[data-id="table"] tr').nth(row).locator('td, th').nth(column)
    await cell(0, 0).click(); await pinyin('nihao'); await key('space')
    await expect(cell(0, 0)).toHaveText('你好')
    await key('Tab'); await pinyin('zhongwen'); await key('space')
    await expect(cell(0, 1)).toHaveText('中文')
    await expect.poll(async () => documentText([await block('table')])).toContain('你好')

    await doc().getByText('Document properties', { exact: true }).click()
    const rename = doc().getByRole('textbox', { name: 'Rename property Topic', exact: true })
    await rename.click(); await key('Control_L', 'a'); await pinyin('zhongwen')
    // Linux IBus consumes some closing keys as Process. Also check the DOM
    // contract used by engines that deliver Enter while composition is active.
    await rename.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })
    await expect(rename).toBeFocused(); await key('space')
    await expect(rename).toBeFocused(); await expect(rename).toHaveValue('中文')
    await key('Tab'); await expect.poll(async () => (await f.saved()).properties).toEqual({ 中文: '' })
    const property = doc().getByRole('textbox', { name: 'Property 中文', exact: true })
    await property.click(); await pinyin('nihao'); await key('space')
    await expect.poll(async () => (await f.saved()).properties).toEqual({ 中文: '你好' })
    await content('heading').click(); await key('Control_L', 'p')
    const switcher = f.page().getByRole('dialog', { name: 'Switch document', exact: true })
    const query = switcher.getByRole('combobox', { name: 'Find a document by title', exact: true })
    const selected = await query.getAttribute('aria-activedescendant')
    await query.dispatchEvent('keydown', { key: 'ArrowDown', isComposing: true, bubbles: true })
    await expect(query).toHaveAttribute('aria-activedescendant', selected!)
    await query.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })
    await expect(query).toBeFocused()
    await pinyin('zhongwen'); await key('space'); await expect(query).toHaveValue('中文')
    await key('Escape'); await expect(switcher).toHaveCount(0)
    await f.screenshot('03-native-structured')

    await doc().getByLabel('Document actions', { exact: true }).click()
    await doc().getByRole('button', { name: 'Open source editor', exact: true }).click()
    await openSourceFile(f.page(), 'Notes/input.md')
    const source = f.page().getByRole('region', { name: 'Text editor', exact: true })
    await source.getByRole('button', { name: 'Row 2, column 1', exact: true }).click()
    const field = source.getByRole('textbox', { name: 'Row 2, column 1', exact: true })
    await key('Control_L', 'a'); await pinyin('zhongwen'); await key('space')
    await expect(field).toHaveValue('中文'); await expect(field).toBeFocused()
    await pinyin('nihao'); await key('Escape')
    await expect(field).toHaveValue('中文'); await expect(field).toBeFocused()
    await key('Tab'); await pinyin('nihao'); await key('space')
    await expect(source.getByRole('textbox', { name: 'Row 2, column 2', exact: true })).toHaveValue('你好')
    await expect.poll(f.markdown).toBe('---\nTopic: original\n---\n# Structured\n\n| Header | Other |\n| --- | --- |\n| 中文 | 你好 |\n')
    await source.getByLabel('Editor actions', { exact: true }).click()
    await source.getByRole('button', { name: 'Document properties', exact: true }).click()
    const properties = source.getByRole('complementary', { name: 'Document properties', exact: true })
    await properties.getByRole('button', { name: 'Rename property Topic', exact: true }).click()
    const markdownName = properties.getByRole('textbox', { name: 'Rename property Topic', exact: true })
    await markdownName.click(); await key('Control_L', 'a'); await pinyin('zhongwen')
    await markdownName.dispatchEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true })
    await expect(markdownName).toBeFocused(); await key('space'); await expect(markdownName).toHaveValue('中文')
    await properties.getByRole('button', { name: 'Rename', exact: true }).click()
    await expect.poll(f.markdown).toBe('---\n"中文": original\n---\n# Structured\n\n| Header | Other |\n| --- | --- |\n| 中文 | 你好 |\n')
    await properties.getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await f.screenshot('04-markdown-table')
    const before = await f.saved(), markdown = await f.markdown()
    await f.stop(); await f.launch()
    expect((await f.saved()).blocks).toEqual(before.blocks); expect((await f.saved()).properties).toEqual(before.properties)
    expect(await f.markdown()).toBe(markdown)
    const restoredSource = f.page().getByRole('region', { name: 'Text editor', exact: true })
    await expect(restoredSource.getByRole('button', { name: 'Row 2, column 1', exact: true })).toHaveText('中文')
    await expect(restoredSource.getByRole('button', { name: 'Row 2, column 2', exact: true })).toHaveText('你好')
    await restoredSource.getByRole('tab', { name: 'Structured input', exact: true }).click()
    await expect(content('heading')).toHaveText('中文'); await expect(content('list')).toHaveText('你好')
    await expect(doc().locator('[data-content-type="bulletListItem"] .bn-inline-content')).toHaveText(['你好', '中文'])
    await expect(cell(0, 0)).toHaveText('你好'); await expect(cell(0, 1)).toHaveText('中文')
    await f.screenshot('05-reopened-native')
    await doc().getByLabel('Document actions', { exact: true }).click()
    await doc().getByRole('button', { name: 'Open source editor', exact: true }).click()
    await openSourceFile(f.page(), 'Notes/input.md')
    await writeFile(f.settings, JSON.stringify({ locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await f.app().browserWindow(f.page()).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 780) }))
    await expect(f.page().getByRole('region', { name: zh['Text editor'], exact: true })).toBeVisible()
    await f.screenshot('06-chinese-narrow')
  } finally { await f.close() }
})
