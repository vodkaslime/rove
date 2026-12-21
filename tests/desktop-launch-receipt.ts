import { expect, test, type ElectronApplication } from '@playwright/test'
import { appendFile, realpath } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { attachmentFixture } from './attachment-scenarios.js'

type DesktopFixture = Awaited<ReturnType<typeof attachmentFixture>>

/** Record the running application before asserting its expected delivery entry. */
export async function recordDesktopLaunch(app: ElectronApplication, expectedApplication: string | undefined, packaged: boolean) {
  const receipt = await app.evaluate(({ app }) => ({
    application: app.getAppPath(), version: app.getVersion(), executable: process.execPath,
    packaged: app.isPackaged, mainPid: process.pid, appimage: process.env.APPIMAGE ?? null,
  }))
  await appendFile(test.info().outputPath('desktop-launches.jsonl'), JSON.stringify(receipt) + '\n')
  if (expectedApplication) expect(await realpath(receipt.application)).toBe(await realpath(expectedApplication))
  expect(receipt.packaged).toBe(packaged)
}

/** Finish managed-profile bootstrap before exercising the independently installed desktop. */
export async function launchFixtureDesktop(f: DesktopFixture, managed: boolean, executable?: string,
  options: Parameters<DesktopFixture['launch']>[0] = {}) {
  let page = await f.launch(options)
  const source = resolve(process.env.ROVE_TEST_SOURCE_APPLICATION ?? 'apps/desktop')
  const expected = executable ? undefined : managed ? join(f.root, 'profile/profiles/desktop/node_modules/@rove/desktop') : source
  if (managed && !executable) {
    const application = await realpath(await f.app.evaluate(({ app }) => app.getAppPath()))
    if (application !== await realpath(expected!)) {
      expect(application).toBe(await realpath(source))
      await f.stop()
      page = await f.launch(options)
    }
  }
  await recordDesktopLaunch(f.app, expected, Boolean(executable))
  return page
}
