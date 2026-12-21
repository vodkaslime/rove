import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pdfFixture } from '../vendor/harness-client-ui-sidebar-documentpreview/tests/pdf-fixture.js'
import { seedSearchHistory } from './session-search-fixture.js'
import { planningFixture, planningReply, planningTool } from './planning-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))

export function fileWorkflowScenarios(managed: boolean) {
  test('file and session references, original previews and explicit deliveries work through native admission and reopen after restart', async () => {
    test.setTimeout(180000)
    const root = await mkdtemp(join(tmpdir(), 'rove-file-desktop-'))
    const workspace = join(root, 'workspace'), bin = join(root, 'bin'), opened = join(root, 'opened.jsonl')
    await mkdir(join(workspace, 'docs'), { recursive: true })
    await mkdir(bin)
    await writeFile(join(bin, 'xdg-open'), `#!${process.execPath}\nrequire('node:fs').appendFileSync(${JSON.stringify(opened)}, JSON.stringify(process.argv.slice(2))+'\\n')\n`, { mode: 0o755 })
    await writeFile(join(workspace, 'docs/release notes.md'), '# Cobalt release\n\nFILE_REFERENCE_EVIDENCE\n')
    await writeFile(join(workspace, 'example.ts'), 'export const preview = "CODE_PREVIEW_EVIDENCE";\n')
    await writeFile(join(workspace, 'chart.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#477bd1"/></svg>')
    await writeFile(join(workspace, 'report.pdf'), pdfFixture())
    await writeFile(join(workspace, 'preview.html'), '<!doctype html><h1>HTML_PREVIEW_EVIDENCE</h1><script>document.body.dataset.running="yes";try { parent.document.body.dataset.escaped="yes" } catch { document.body.dataset.isolated="yes" };document.body.dataset.bridge=typeof window.rove;fetch("rove-plugin://app/api/present.host").then(()=>document.body.dataset.native="exposed",()=>document.body.dataset.native="blocked")</script>')
    await writeFile(join(workspace, 'broken.pdf'), 'Invalid PDF')
    await seedSearchHistory(workspace)
    const model = await planningFixture()
    let step = 0
    model.respond((_body, response) => {
      if (step++ === 0) planningTool(response, 'read', { file_path: 'docs/release notes.md' })
      else if (step === 2) planningTool(response, 'write', { file_path: 'result.md', content: '# Delivered result\n\nDELIVERY_EVIDENCE\n' })
      else if (step === 3) planningTool(response, 'present', { files: [{ path: 'result.md', description: 'Release result' }] })
      else planningReply(response, 'The delivered result is ready in `result.md`.')
    })
    let app: ElectronApplication | undefined, page: Page | undefined, diagnostics = ''
    try {
      const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: workspace, ROVE_MODEL: 'files-fixture',
        ROVE_PROVIDER: 'fixture', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '', PATH: `${bin}:${process.env.PATH}` }
      for (const key of ['ELECTRON_RUN_AS_NODE', 'FORCE_COLOR', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH']) delete env[key]
      if (managed) env.ROVE_RUNTIME_DIR = process.env.ROVE_TEST_RUNTIME ?? resolve('.desktop-build/runtime')
      const launch = async () => {
        app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'data')}`, resolve('apps/desktop')], env })
        app.process().stderr?.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-16000) })
        const window = await app.firstWindow()
        window.on('pageerror', error => { diagnostics += String(error) })
        await expect(window.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
        return window
      }
      page = await launch()
      const terminal = await page.locator('.terminal-session').getAttribute('data-terminal-id')
      const input = page.getByRole('textbox', { name: 'Message to agent', exact: true })
      await input.fill('Use @docs')
      await expect(page.getByRole('option', { name: /^docs\// })).toBeVisible()
      await page.screenshot({ path: test.info().outputPath('file-reference-menu.png') })
      await page.getByRole('option', { name: /^docs\// }).click()
      await input.press('End')
      await input.pressSequentially(' and @release')
      await page.getByRole('option', { name: /release notes.md/ }).click()
      await input.press('End')
      await input.pressSequentially(' and @Release')
      await page.getByRole('option', { name: /Release notes/ }).click()
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page.locator('[data-presented-file]')).toContainText('result.md')
      expect(JSON.stringify(model.requests[0]!.messages)).toContain('Remember the cobalt constellation')
      expect(JSON.stringify(model.requests[0]!.messages)).toContain('@docs/')
      expect(JSON.stringify(model.requests[0]!.messages)).not.toContain('FILE_REFERENCE_EVIDENCE')
      expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain('FILE_REFERENCE_EVIDENCE')
      await page.getByRole('button', { name: 'Open result.md in sidebar', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'Delivered result', exact: true })).toBeVisible()
      await expect(page.locator('[data-sidebar-right-open]')).toContainText('DELIVERY_EVIDENCE')
      await page.getByRole('button', { name: 'More file actions for result.md', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Open in default app', exact: true }).click()
      await expect(page.locator('[data-presented-file]')).toContainText('Opened in default app')
      expect(await readFile(opened, 'utf8')).toContain(join(workspace, 'result.md'))
      const browse = async (name: string) => {
        await page!.getByRole('button', { name: 'Files', exact: true }).click()
        await page!.locator('[data-files-entry="file"]').getByRole('button', { name, exact: true }).click()
      }
      await browse('example.ts')
      await expect(page.locator('[data-sidebar-right-open]')).toContainText('CODE_PREVIEW_EVIDENCE')
      await browse('chart.svg')
      await expect(page.getByRole('img', { name: 'Image preview: chart.svg', exact: true })).toBeVisible()
      await browse('report.pdf')
      await expect(page.getByRole('img', { name: 'PDF page 1', exact: true })).toBeVisible()
      await browse('preview.html')
      const frame = page.frameLocator('[data-html-preview]')
      await expect(frame.getByRole('heading', { name: 'HTML_PREVIEW_EVIDENCE' })).toBeVisible()
      await expect(frame.locator('body')).toHaveAttribute('data-running', 'yes')
      await expect(frame.locator('body')).toHaveAttribute('data-isolated', 'yes')
      await expect(frame.locator('body')).toHaveAttribute('data-bridge', 'undefined')
      await expect(frame.locator('body')).toHaveAttribute('data-native', 'blocked')
      expect(await page.locator('body').getAttribute('data-escaped')).toBeNull()
      await browse('broken.pdf')
      await expect(page.locator('[data-sidebar-right-open]')).toContainText('Cannot display PDF')
      await writeFile(join(workspace, 'broken.pdf'), pdfFixture())
      await page.getByRole('button', { name: 'Read the file again', exact: true }).click()
      await expect(page.getByRole('img', { name: 'PDF page 1', exact: true })).toBeVisible()
      expect(await page.locator('.terminal-session').getAttribute('data-terminal-id')).toBe(terminal)
      const session = (await page.evaluate(() => window.rove.state())).sessionId
      const calls = model.requests.length
      await mkdir(test.info().outputPath(''), { recursive: true })
      await page.screenshot({ path: test.info().outputPath(`rove-file-previews${managed ? '-managed' : ''}.png`) })
      await app!.close(); app = undefined
      page = await launch()
      expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
      expect(model.requests.length).toBe(calls)
      await writeFile(join(workspace, 'result.md'), '# Updated delivery\n\nCURRENT_FILE_AFTER_RESTART\n')
      await page.getByRole('button', { name: 'Open result.md in sidebar', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'Updated delivery', exact: true })).toBeVisible()
      await rm(join(workspace, 'result.md'))
      await page.getByRole('button', { name: 'More file actions for result.md', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Open in default app', exact: true }).click()
      await expect(page.locator('[data-presented-file]')).toContainText('Could not open. Click to retry.')
      await page.getByRole('button', { name: 'Read the file again', exact: true }).click()
      await expect(page.locator('[data-sidebar-right-open]')).toContainText('File not found')
      await writeFile(join(workspace, 'result.md'), '# Recovered delivery\n')
      await page.getByRole('button', { name: 'Retry', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'Recovered delivery', exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'More file actions for result.md', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Open in default app', exact: true }).click()
      await expect(page.locator('[data-presented-file]')).toContainText('Opened in default app')
      expect(model.requests.length).toBe(calls)
      await page.screenshot({ path: test.info().outputPath(`rove-file-delivery${managed ? '-managed' : ''}.png`) })
      expect((await page.evaluate(() => window.rove.diagnostics.read())).entries).toEqual([])
    } catch (error) {
      console.error(diagnostics)
      if (page) { await mkdir(test.info().outputPath(''), { recursive: true }); await writeFile(test.info().outputPath(`file-workflow-failure${managed ? '-managed' : ''}.txt`), await page.locator('body').innerText()); await page.screenshot({ path: test.info().outputPath(`file-workflow-failure${managed ? '-managed' : ''}.png`) }) }
      throw error
    } finally { try { await app?.close() } finally { await model.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
