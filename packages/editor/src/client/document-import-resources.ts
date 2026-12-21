import type { Request } from './controller.js'
import type { DocumentFileResources } from './document-context.js'
import { DocumentResources } from './document-resources.js'

/** A dialog-scoped adapter over the original byte/URL lease owner. There is no
 * Host, upload, filesystem write or remote URL fallback during intake review. */
export class ImportResources {
  readonly files: DocumentFileResources
  private readonly resources: DocumentResources
  constructor(attachments: ReadonlyMap<string, File>) {
    const request: Request = async <T>(_method: string, args?: Record<string, unknown>): Promise<T> => {
      const file = attachments.get(String(args?.path))
      if (!file) throw new Error('This media is not included in the import preview.')
      const offset = Number(args?.offset), length = Number(args?.length)
      const bytes = new Uint8Array(await file.slice(offset, offset + length).arrayBuffer())
      let data = ''; for (let from = 0; from < bytes.length; from += 8192) data += String.fromCharCode(...bytes.subarray(from, from + 8192))
      return { data: btoa(data), bytes: file.size, version: 'selected-file' } as T
    }
    const resources = this.resources = new DocumentResources(request, url => {
      const file = attachments.get(url)
      if (!file) throw new Error('This media is not included in the import preview.')
      return { path: url, name: file.name, mediaType: file.type || 'application/octet-stream' }
    })
    this.files = { resolveFileUrl: resources.resolve, acquireFileUrl: (url, refresh) => resources.acquire(url, refresh), acquireFileBlob: (url, refresh) => resources.acquireBlob(url, refresh),
      fileRevision: url => resources.revision(url), refreshFile: url => resources.refresh(url), onFileChange: (url, listener) => resources.subscribe(url, listener) }
  }
  dispose() { this.resources.dispose() }
}
