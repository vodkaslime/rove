import type { PdfDocument, PdfPresentation, PdfSession } from '@deepseek-ai/dsh-client-ui-sidebar-documentpreview/client'

export interface PdfPresentationBinding { presentation: PdfPresentation; signal: AbortSignal }
export interface PdfBytes { blob: Promise<Blob>; release(): void }

/** An attachment view owns only its lease and the original PDF session. */
export class InlinePdfSession {
  private readonly lifetime = new AbortController()
  readonly signal: AbortSignal
  readonly document: Promise<PdfDocument>
  private session?: PdfSession
  private closed = false
  constructor(binding: PdfPresentationBinding, private readonly bytes: PdfBytes, failed: (error: unknown) => void) {
    const signal = this.signal = AbortSignal.any([binding.signal, this.lifetime.signal])
    signal.addEventListener('abort', this.dispose, { once: true })
    this.document = (async () => {
      try {
        signal.throwIfAborted()
        const blob = await bytes.blob
        signal.throwIfAborted()
        const data = new Uint8Array(await blob.arrayBuffer())
        signal.throwIfAborted()
        this.session = binding.presentation.openPdf(data, signal, error => {
          if (!signal.aborted) failed(error)
          this.dispose()
        })
        const document = await this.session.document
        signal.throwIfAborted()
        return document
      } catch (error) { this.dispose(); throw error }
    })()
    // A pre-aborted owner must still consume an already pending lease rejection.
    void bytes.blob.catch(() => {})
  }
  dispose = () => {
    if (this.closed) return
    this.closed = true
    this.signal.removeEventListener('abort', this.dispose)
    this.lifetime.abort()
    this.bytes.release()
    void this.session?.dispose()
  }
}

export function pdfInitialPage(fragment?: string) {
  const match = /(?:^|&)page=([1-9]\d*)(?:&|$)/.exec(fragment ?? '')
  const page = match ? Number(match[1]) : 1
  return Number.isSafeInteger(page) ? page : 1
}
