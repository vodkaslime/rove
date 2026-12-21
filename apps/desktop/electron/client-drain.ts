import { ipcMain, type WebContents, type IpcMainEvent } from 'electron'

/** Respect the page's existing unsaved-content guards before disposing its owners. */
export async function clientAllowsClose(page: WebContents) {
  if (page.isDestroyed() || page.isCrashed()) return true
  return await page.executeJavaScript('window.dispatchEvent(new Event("beforeunload", { cancelable: true }))') === true
}

/** Await the existing preload/kernel disposal handshake while its Host transport remains available. */
export async function drainClientPage(page: WebContents) {
  if (page.isDestroyed() || page.isCrashed()) return
  const request = crypto.randomUUID()
  await new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(timer)
      ipcMain.removeListener('rove:client:stopped', settled)
      page.removeListener('destroyed', gone)
      page.removeListener('render-process-gone', gone)
      if (error) reject(error)
      else resolve()
    }
    const gone = () => finish()
    const settled = (event: IpcMainEvent, id: unknown, error: unknown) => {
      if (event.sender !== page || event.senderFrame !== page.mainFrame || id !== request) return
      finish(typeof error === 'string' ? new Error(error) : undefined)
    }
    const timer = setTimeout(() => finish(new Error('The Client did not finish closing before Host shutdown')), 10000)
    ipcMain.on('rove:client:stopped', settled)
    page.once('destroyed', gone)
    page.once('render-process-gone', gone)
    page.send('rove:client:stop', request)
  })
}
