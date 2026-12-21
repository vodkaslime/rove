import type { Context } from '@deepseek-ai/cordis'
import { X509Certificate } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { isIP } from 'node:net'
import type { DocumentRepository } from './documents.js'
import { documentRecipientPresentation } from './document-recipient-server.js'
import { mountDocumentCollaboration } from './document-collaboration-server.js'
import { documentServerOrigins } from './document-publication-server.js'
import { documentSharingHttpsRequired, documentSharingHttpsFailed, validateDocumentSharingSettings, type DocumentSharingSettings, type DocumentSharingStatus } from '../shared/document-collaboration.js'

type Access = ReturnType<DocumentRepository['accessScope']>
export type DocumentSharingMount = (access: Access, settings: DocumentSharingSettings) => Promise<{ port: number; dispose(): Promise<void> }>
export function documentSharingListener(ctx: Context, directory: string): DocumentSharingMount {
  return async (access, settings) => {
    const tls = settings.https
    if (tls) {
      // Validate the public leaf certificate before advertising its hostname.
      // The original WebServer reads key bytes only when constructing TLS.
      if (!isAbsolute(tls.certificateFile) || !isAbsolute(tls.privateKeyFile)) throw new Error(documentSharingHttpsFailed)
      const certificate = new X509Certificate(await readFile(tls.certificateFile))
      const hostname = tls.hostname.replace(/^\[|\]$/g, ''), now = Date.now()
      if (!(isIP(hostname) ? certificate.checkIP(hostname) : certificate.checkHost(hostname, { subject: 'never' }))
        || now < Date.parse(certificate.validFrom) || now >= Date.parse(certificate.validTo)) throw new Error(documentSharingHttpsFailed)
    }
    return mountDocumentCollaboration(ctx, access, { host: settings.host, port: settings.port,
      ...(tls ? { tls: { certificateFile: tls.certificateFile, privateKeyFile: tls.privateKeyFile } } : {}),
    }, Date.now, await documentRecipientPresentation(directory))
  }
}

/** The module's settings/lifetime adapter for the existing isolated WebServer.
 * Original access and collaboration scopes retain all permission/edit ownership. */
export class DocumentSharingServer {
  private listener?: Awaited<ReturnType<DocumentSharingMount>>
  private host?: DocumentSharingSettings['host']
  private https?: DocumentSharingSettings['https']
  private closed = false
  private pending: Promise<unknown> = Promise.resolve()
  private state: DocumentSharingStatus = { running: false, origins: [] }
  constructor(private readonly access: Access, private readonly mount: DocumentSharingMount) {}
  status() { return structuredClone(this.state) }
  configure(settings: DocumentSharingSettings) {
    validateDocumentSharingSettings(settings)
    const value = structuredClone(settings)
    const work = this.pending.then(async () => {
      if (this.closed) return this.status()
      if (value.enabled && this.listener && this.host === value.host && JSON.stringify(this.https ?? null) === JSON.stringify(value.https ?? null)
        && (!value.port || this.listener.port === value.port)) return this.status()
      this.state = { running: false, origins: [] }
      const previous = this.listener; this.listener = undefined; await previous?.dispose()
      if (!value.enabled || this.closed) return this.status()
      if (value.host === '0.0.0.0' && !value.https) { this.state.error = documentSharingHttpsRequired; return this.status() }
      try {
        const listener = await this.mount(this.access, value)
        if (this.closed) { await listener.dispose(); return this.status() }
        this.listener = listener; this.host = value.host; this.https = value.https
        this.state = { running: true, port: listener.port, origins: value.https
          ? [new URL('https://' + value.https.hostname + ':' + listener.port).origin] : documentServerOrigins(value.host, listener.port) }
      } catch { this.state = { running: false, origins: [], error: value.https ? documentSharingHttpsFailed : 'Document sharing could not start. Check the port and try again.' } }
      return this.status()
    })
    this.pending = work.catch(() => undefined)
    return work
  }
  async dispose() {
    this.closed = true; this.state = { running: false, origins: [] }
    await this.pending
    const listener = this.listener; this.listener = undefined; await listener?.dispose()
  }
}
