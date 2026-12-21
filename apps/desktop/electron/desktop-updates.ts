import { nativeT as t, nativeLanguage } from './locale.js'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, Menu } from 'electron'
import electronUpdater from 'electron-updater'
import { DesktopUpdateCoordinator } from '@rove/harness-desktop/update-coordinator'
import { createDesktopUpdatePrompt } from '@rove/harness-desktop/update-prompt'
import type { DesktopUpdateState } from '@rove/harness-desktop/ipc'

/** Native presentation and application lifecycle around the original Harness updater. */
export class DesktopUpdates {
  private state: DesktopUpdateState = { phase: 'idle' }
  private promptOperation: Promise<void> | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private closed = false
  private readonly prompt: (manual: boolean) => Promise<void>

  constructor(beforeInstall: () => Promise<void>, beforeRestart: () => Promise<void>, restartFailed: () => Promise<void> = async () => {}) {
    let restartAttempted = false
    const publish = (state: DesktopUpdateState) => {
      this.state = state
      const downloading = state.phase === 'installing'
      for (const window of BrowserWindow.getAllWindows()) window.setProgressBar(downloading ? 2 : -1)
      this.refreshMenu()
      return state
    }
    const coordinator = new DesktopUpdateCoordinator(publish, async () => {
      restartAttempted = true
      await beforeRestart()
    })
    const messages = new Proxy({} as import('@rove/harness-desktop/locale').DesktopMessages, { get: (_, key) => key === 'updateDetail'
      ? t("Rove {version}\n\nThis release includes its matching runtime and plugins. Installing restarts Rove and closes terminals and background jobs. Saved conversations, modules and drafts remain available. Save temporary modules and terminal layout changes before installing.", { version: '{version}' })
      : nativeLanguage().desktop[key as keyof import('@rove/harness-desktop/locale').DesktopMessages],
    })
    this.prompt = createDesktopUpdatePrompt({
      check: () => coordinator.check(),
      install: async () => {
        let installationError: Error | undefined
        const failed = (error: Error) => { if (restartAttempted) installationError = error }
        const updater = electronUpdater.autoUpdater
        updater.on('error', failed)
        try {
          if (this.closed) throw new Error(t("Rove is closing. Check for updates after reopening it."))
          await beforeInstall()
          const result = await coordinator.install()
          // electron-updater's native installer can emit an error and return
          // normally. The original coordinator still owns check/download; the
          // application restores its Host when that handoff does not succeed.
          if (restartAttempted && (installationError || result.phase === 'error')) {
            await restartFailed()
            return publish({ phase: 'error', version: result.version, message: installationError?.message ?? result.message })
          }
          return result
        } catch (error) {
          return publish({ phase: 'error', message: error instanceof Error ? error.message : String(error) })
        } finally {
          restartAttempted = false
          updater.removeListener('error', failed)
        }
      },
    }, messages)
  }

  /** Serializes the native prompt with package and workspace mutations. */
  get busy() { return this.promptOperation !== undefined }

  menuItem(): Electron.MenuItemConstructorOptions {
    return { id: 'rove-check-updates', label: t("Check for Updates…"), click: () => { void this.check(true) } }
  }

  refreshMenu() {
    const item = Menu.getApplicationMenu()?.getMenuItemById('rove-check-updates')
    if (!item) return
    item.enabled = !this.busy
    item.label = this.state.phase === 'installing' ? t("Downloading Update\u2026")
      : this.state.phase === 'checking' ? t("Checking for Updates\u2026") : t("Check for Updates\u2026")
  }

  /** Uses the original ten-second startup check, without contacting an unconfigured feed. */
  start() {
    if (this.closed || this.timer) return
    this.timer = setTimeout(() => { this.timer = undefined; void this.check(false) }, 10_000)
    this.timer.unref()
  }

  private unavailableReason() {
    if (!app.isPackaged || !existsSync(join(process.resourcesPath, 'app-update.yml'))) {
      return t("This build has no automatic update source. Install a newer Rove release manually.")
    }
    if (process.platform === 'linux' && !process.env.APPIMAGE) {
      return t("Automatic updates require launching the Rove AppImage. Replace portable installations manually.")
    }
    return undefined
  }

  check(manual: boolean): Promise<void> {
    if (this.closed) return Promise.resolve()
    if (this.promptOperation) return this.promptOperation
    // Schedule work after publishing its owner so concurrent menu gestures and
    // package transactions cannot enter before an asynchronous check starts.
    const operation = Promise.resolve().then(async () => {
      const unavailable = this.unavailableReason()
      if (unavailable) {
        if (manual) await dialog.showMessageBox({ type: 'info', title: t("Check for Updates"), message: unavailable })
        return
      }
      await this.prompt(manual)
    }).catch(async error => {
      if (!this.closed) await dialog.showMessageBox({ type: 'error', title: t("Update Failed"), message: error instanceof Error ? error.message : String(error) })
    }).finally(() => {
      this.promptOperation = undefined
      this.refreshMenu()
    })
    this.promptOperation = operation
    this.refreshMenu()
    return operation
  }

  dispose() {
    this.closed = true
    clearTimeout(this.timer)
    this.timer = undefined
  }
}
