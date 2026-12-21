import { BrowserWindow, session, type Session, type WebContents } from 'electron'
import { validateDocumentPdfRequest, type DocumentPdfResult } from './document-pdf-types.js'

const documents = new Map<string, string>()
const jobs = new Map<number, { id: string; cancel(): void }>()
let isolatedSession: Session | undefined
const scheme = 'rove-document-pdf'
const policy = "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src 'none'; frame-src 'none'; object-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'"

function printingSession() {
  if (isolatedSession) return isolatedSession
  const current = isolatedSession = session.fromPartition('rove-document-pdf', { cache: false })
  current.protocol.handle(scheme, request => {
    const html = documents.get(request.url)
    return new Response(html ?? '', { status: html === undefined ? 404 : 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': policy, 'Cache-Control': 'no-store' } })
  })
  current.webRequest.onBeforeRequest((details, done) => done({ cancel: !documents.has(details.url) && !details.url.startsWith('data:') }))
  current.setPermissionCheckHandler(() => false)
  current.setPermissionRequestHandler((_contents, _permission, respond) => respond(false))
  current.on('will-download', event => event.preventDefault())
  return current
}

export function cancelDocumentPdf(owner: WebContents, id: unknown) {
  const current = jobs.get(owner.id)
  if (current && current.id === id) current.cancel()
}

/** Chromium prints a static reading copy in a transient renderer without app preload or Host access. */
export async function renderDocumentPdf(owner: WebContents, value: unknown): Promise<DocumentPdfResult> {
  const ownerId = owner.id
  let printWindow: BrowserWindow | undefined, deadline: ReturnType<typeof setTimeout> | undefined, url = ''
  let cancel: (() => void) | undefined, navigated: ((event: Electron.Event, url: string, inPlace: boolean, mainFrame: boolean) => void) | undefined
  let admitted = false
  try {
    const input = validateDocumentPdfRequest(value)
    if (owner.isDestroyed()) throw new Error('PDF export was cancelled.')
    if (jobs.has(ownerId) || jobs.size >= 2) throw new Error('Wait for the current PDF export to finish.')
    let reject!: (error: Error) => void, stopped = false
    const cancelled = new Promise<never>((_resolve, fail) => { reject = fail })
    // Cancellation may precede loadURL's first await; retain a handled promise.
    void cancelled.catch(() => undefined)
    cancel = () => { if (stopped) return; stopped = true; reject(new Error('PDF export was cancelled.')); if (printWindow && !printWindow.isDestroyed()) printWindow.destroy() }
    jobs.set(ownerId, { id: input.id, cancel }); admitted = true
    owner.once('destroyed', cancel)
    navigated = (_event, _url, inPlace, mainFrame) => { if (mainFrame && !inPlace) cancel?.() }
    owner.on('did-start-navigation', navigated)
    deadline = setTimeout(() => { reject(new Error('PDF export timed out. Try a smaller document.')); if (printWindow && !printWindow.isDestroyed()) printWindow.destroy() }, 45000)
    url = `${scheme}://document/${ownerId}/${input.id}`
    documents.set(url, input.html)
    printWindow = new BrowserWindow({ show: false, width: 1000, height: 800, autoHideMenuBar: true,
      webPreferences: { session: printingSession(), sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, devTools: false, backgroundThrottling: false } })
    const contents = printWindow.webContents
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', event => event.preventDefault())
    contents.on('will-attach-webview', event => event.preventDefault())
    const work = async () => {
      await printWindow!.loadURL(url)
      if (stopped) throw new Error('PDF export was cancelled.')
      const ready = await contents.executeJavaScript(`(async () => {
        await document.fonts.ready;
        const images = Array.from(document.images);
        const decoded = await Promise.all(images.map(image => image.decode().then(() => image.naturalWidth > 0).catch(() => false)));
        return decoded.every(Boolean);
      })()`)
      if (!ready) throw new Error('An image could not be included in the PDF. Repair the image and try again.')
      if (stopped) throw new Error('PDF export was cancelled.')
      const margin = input.margin === 'narrow' ? 8 / 25.4 : 15 / 25.4
      const data = await contents.printToPDF({ pageSize: input.pageSize, landscape: input.landscape, printBackground: true,
        margins: { top: margin, right: margin, bottom: input.pageNumbers ? Math.max(margin, 12 / 25.4) : margin, left: margin },
        displayHeaderFooter: input.pageNumbers, headerTemplate: '<span></span>',
        footerTemplate: '<div style="font:9px sans-serif;width:100%;text-align:center;color:#555"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
        generateTaggedPDF: true, generateDocumentOutline: true })
      if (stopped) throw new Error('PDF export was cancelled.')
      if (data.length > 64 * 1024 * 1024) throw new Error('The PDF export exceeds the document transfer limit.')
      return data
    }
    return { data: await Promise.race([work(), cancelled]) }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    return { error: [
      'Invalid PDF export options.', 'The PDF export exceeds the document transfer limit.', 'PDF export was cancelled.',
      'Wait for the current PDF export to finish.', 'PDF export timed out. Try a smaller document.',
      'An image could not be included in the PDF. Repair the image and try again.',
    ].includes(message) ? message : 'PDF export failed. Try again.' }
  } finally {
    clearTimeout(deadline)
    if (cancel) owner.removeListener('destroyed', cancel)
    if (navigated) owner.removeListener('did-start-navigation', navigated)
    if (admitted) jobs.delete(ownerId)
    if (url) documents.delete(url)
    if (printWindow && !printWindow.isDestroyed()) printWindow.destroy()
  }
}
