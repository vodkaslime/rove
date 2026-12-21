import { expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { attachmentFixture } from './attachment-scenarios.js'

/** Use the same native workflow with the source shell or an independent packaged application. */
export async function remoteManagementFixture(executable?: string) {
  if (!executable) expect(process.env.ROVE_REMOTE_HOST_PACKAGE, 'Supply the matching prepared remote Host').toBeTruthy()
  const fixture = await attachmentFixture(Boolean(executable), (_, response) => response.writeHead(500).end(), executable, process.env.ROVE_TEST_SOURCE_APPLICATION)
  fixture.env.SHELL = '/bin/bash'
  if (executable) {
    fixture.env.ROVE_REMOTE_HOST_PACKAGE = join(fixture.root, 'unavailable-source-package')
    for (const key of ['ROVE_NODE_BINARY', 'NODE_PATH', 'NODE_OPTIONS', 'FORCE_COLOR']) delete fixture.env[key]
    if (executable.endsWith('.AppImage')) fixture.env.APPIMAGE_EXTRACT_AND_RUN = '1'
  }
  return {
    ...fixture,
    get app() { return fixture.app },
    async focus(page: Page, crossApplication = false) {
      // Application-menu ownership follows native focus. A window switcher
      // request activates another desktop process on the private X11 display;
      // an application's own focus request can be refused as focus stealing.
      const window = await fixture.app.browserWindow(page)
      const id = await window.evaluate(window => { window.focus(); return window.id })
      if (crossApplication && process.platform === 'linux') {
        const handle = await window.evaluate(window => window.getNativeWindowHandle().readUInt32LE())
        await promisify(execFile)('python3', [fileURLToPath(new URL('./native-window-focus.py', import.meta.url)), String(handle)])
      }
      await expect.poll(() => fixture.app.evaluate(({ BrowserWindow }) => BrowserWindow.getFocusedWindow()?.id),
        { message: 'The selected native workspace must own application-menu actions' }).toBe(id)
    },
    async launch(options: { nativePlatform?: 'x11' | 'wayland' } = {}) {
      const page = await fixture.launch(options)
      if (executable) {
        const facts = await fixture.app.evaluate(({ app }) => ({ packaged: app.isPackaged, version: app.getVersion(),
          resources: process.resourcesPath, packageDirectory: process.env.ROVE_REMOTE_HOST_PACKAGE }))
        expect(facts.packaged).toBe(true)
        expect(facts.packageDirectory).toBe(join(facts.resources, 'remote-host'))
        const descriptor = JSON.parse(await readFile(join(facts.packageDirectory!, 'remote-host.json'), 'utf8'))
        expect(descriptor.applicationVersion).toBe(facts.version)
      }
      return page
    },
  }
}
