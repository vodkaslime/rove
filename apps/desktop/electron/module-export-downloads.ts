import { createReadStream } from 'node:fs'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { finished } from 'node:stream/promises'

/** Host-owned staging for the existing module packer; no client filesystem paths enter the Host. */
export class ModuleExportDownloads {
  private readonly lifetime = new AbortController()
  private readonly transfers = new Set<Promise<void>>()

  async response(exportTo: (destination: string) => Promise<{ digest: string }>, requestSignal: AbortSignal): Promise<Response> {
    const signal = AbortSignal.any([this.lifetime.signal, requestSignal])
    signal.throwIfAborted()
    let complete!: () => void
    const done = new Promise<void>(resolve => { complete = resolve })
    this.transfers.add(done)
    let stage: string | undefined
    const cleanup = async () => {
      try { if (stage) await rm(stage, { recursive: true, force: true }) }
      finally { this.transfers.delete(done); complete() }
    }
    try {
      stage = await mkdtemp(join(tmpdir(), 'rove-module-download-'))
      signal.throwIfAborted()
      const path = join(stage, 'module.tgz')
      const result = await exportTo(path)
      signal.throwIfAborted()
      const info = await stat(path)
      signal.throwIfAborted()
      const stream = createReadStream(path, { signal })
      const body = Readable.toWeb(stream) as ReadableStream<Uint8Array>
      // Stream errors also reach the response reader. All endings, including
      // HTTP disconnect and Host shutdown, close the file before removing it.
      void finished(stream).catch(() => undefined).then(cleanup).catch(error => {
        console.error('Remote module export cleanup:', error instanceof Error ? error.message : String(error))
      })
      return new Response(body, { headers: {
        'content-type': 'application/gzip', 'content-length': String(info.size),
        'cache-control': 'no-store', 'x-rove-module-digest': result.digest,
      } })
    } catch (error) { await cleanup(); throw error }
  }

  /** Wait for packaging and file cleanup before the Host releases its runtime. */
  async dispose(): Promise<void> {
    this.lifetime.abort()
    await Promise.all(this.transfers)
  }
}
