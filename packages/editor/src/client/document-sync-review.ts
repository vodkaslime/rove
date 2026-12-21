import type { SyncReview } from '../shared/document-sync.js'
import { documentAsset, attachmentMediaType } from '../shared/media.js'
import { workspaceAsset } from '../shared/markdown-resources.js'
import type { Request } from './controller.js'
import type { DocumentFileResources } from './document-context.js'
import { DocumentResources } from './document-resources.js'

/** The existing resource owner leases only the immutable files in this review. */
export class SyncReviewSession {
  readonly local: DocumentFileResources
  readonly remote: DocumentFileResources
  private readonly resources: DocumentResources[] = []
  private closing?: Promise<void>
  constructor(readonly value: SyncReview, private readonly request: Request, private readonly removed: () => void) {
    const side = (side: 'local' | 'remote'): DocumentFileResources => {
      const resources = new DocumentResources(request, url => {
        const asset = documentAsset(url) ?? workspaceAsset(url)
        const resource = value[side]?.resources.find(resource => resource.path === asset?.path)
        if (!asset || !resource) throw new Error('This media is not included in the compared version.')
        if (!resource.entry) throw new Error(resource.error ?? 'Attachment unavailable.')
        return { path: JSON.stringify({ id: value.id, side, path: resource.path }), name: asset.name, mediaType: attachmentMediaType(asset.name, '') }
      }, 'sync.reviewFile')
      this.resources.push(resources)
      return { resolveFileUrl: resources.resolve, acquireFileUrl: (url, refresh) => resources.acquire(url, refresh), acquireFileBlob: (url, refresh) => resources.acquireBlob(url, refresh),
        fileRevision: url => resources.revision(url), refreshFile: url => resources.refresh(url), onFileChange: (url, listener) => resources.subscribe(url, listener) }
    }
    this.local = side('local'); this.remote = side('remote')
  }
  dispose() {
    if (this.closing) return this.closing
    for (const resources of this.resources) resources.dispose()
    this.removed()
    this.closing = this.request('sync.releaseReview', { id: this.value.id }).then(() => {})
    void this.closing.catch(() => {})
    return this.closing
  }
}
