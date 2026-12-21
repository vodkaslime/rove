import { expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { selectModule } from '../module-manager.js'
import { waitForNativeStartup } from '../native-startup.js'
import type { NoteDocument } from '../../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json')), run = promisify(execFile)
export const key = (...keys: string[]) => run('python3', ['tests/screen-reader/native-key.py', ...keys])
export async function pinyin(text: string) { for (const letter of text) await key(letter) }
export async function editorFixture(name: string, blocks: NoteDocument['blocks'], markdown: string) {
  const parent = process.env.ROVE_TEST_INPUT_METHOD_ARTIFACTS
  if (!parent) throw new Error('Run through tests/input-method/session.py')
  const root = await mkdtemp(join(tmpdir(), 'rove-native-structured-')), profile = join(root, 'profile'), artifacts = join(parent, name), settings = join(profile, 'settings.json')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts)
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const path = join(root, 'Notes/input.rove.json'), markdownPath = join(root, 'Notes/input.md')
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Structured input',
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), tags: [], properties: { Topic: '' }, blocks }
  await writeFile(path, JSON.stringify(note)); await writeFile(markdownPath, markdown)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const name of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[name as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true
  const errors: string[] = [], composition: unknown[] = [], captured = new Set<Page>()
  const capture = async () => { if (!captured.has(page)) { composition.push(...await page.evaluate(() => Reflect.get(window, 'nativeCompositionEvents') as unknown[]).catch(() => [])); captured.add(page) } }
  return {
    root, artifacts, settings, page: () => page, app: () => app!,
    saved: async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument,
    markdown: () => readFile(markdownPath, 'utf8'),
    async launch() {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
      page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
      await waitForNativeStartup(page)
      if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
      await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
      await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
      await app.browserWindow(page).then(window => window.evaluate(win => { win.show(); win.focus() }))
      await page.evaluate(() => {
        const observed: unknown[] = []; Reflect.set(window, 'nativeCompositionEvents', observed)
        for (const type of ['compositionstart', 'compositionupdate', 'compositionend', 'keydown']) document.addEventListener(type, event => {
          const input = event as CompositionEvent & KeyboardEvent, target = event.target as HTMLElement
          observed.push({ type, data: input.data, key: input.key, composing: input.isComposing, trusted: input.isTrusted,
            label: target.getAttribute('aria-label'), block: target.closest('[data-id]')?.getAttribute('data-id') })
        }, true)
      })
    },
    async stop() { await capture(); await app?.close(); app = undefined },
    async panel(name: string) {
      await expect(async () => {
        const result = await run('python3', ['tests/input-method/candidate-panel.py', join(artifacts, name)])
        const panels = JSON.parse(result.stdout) as { x: number; y: number; width: number; height: number; screenWidth: number; screenHeight: number }[]
        expect(panels.length).toBeGreaterThan(0)
        for (const panel of panels) {
          expect(panel.x).toBeGreaterThanOrEqual(0); expect(panel.y).toBeGreaterThanOrEqual(0)
          expect(panel.x + panel.width).toBeLessThanOrEqual(panel.screenWidth)
          expect(panel.y + panel.height).toBeLessThanOrEqual(panel.screenHeight)
        }
      }).toPass({ timeout: 5000, intervals: [100, 250, 500] })
      const caret = await page.evaluate(() => {
        const selection = window.getSelection()
        return selection?.rangeCount ? selection.getRangeAt(0).getBoundingClientRect().toJSON() : null
      })
      const contentBounds = await app!.browserWindow(page).then(window => window.evaluate(win => win.getContentBounds()))
      await writeFile(join(artifacts, name + '.caret.json'), JSON.stringify({ caret, contentBounds }, null, 2))
      await page.screenshot({ path: join(artifacts, name + '.editor.png') })
    },
    async screenshot(name: string) { await page.screenshot({ path: join(artifacts, name + '.png') }) },
    async close() {
      try {
        if (page && !page.isClosed()) { await capture(); await page.screenshot({ path: join(artifacts, 'last-state.png') }).catch(() => {}) }
        await writeFile(join(artifacts, 'events.json'), JSON.stringify({ composition, errors }, null, 2))
        await writeFile(join(artifacts, 'saved-native.json'), await readFile(path))
        await writeFile(join(artifacts, 'saved-markdown.md'), await readFile(markdownPath))
        expect(errors).toEqual([])
      } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
    },
  }
}
