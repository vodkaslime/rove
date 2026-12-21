import { attachmentPeerIdentity } from './attachment-peer-identity.js'

export interface WindowLocks {
  request(name: string, options: { mode: 'exclusive'; ifAvailable: true }, work: (lock: unknown | null) => Promise<void>): Promise<void>;
}

/** Browser-owned liveness in the same storage partition as editor recovery. */
export class AttachmentWindowOwnership {
  pageId: string
  proven = false
  readonly ready: Promise<void>
  private stopped = false
  private readonly releases = new Set<() => Promise<void>>()
  constructor(readonly recoveryId: string | undefined,
    private readonly locks: WindowLocks | undefined | null = globalThis.navigator?.locks,
    private readonly storage: () => Pick<Storage, 'getItem' | 'setItem'> = () => globalThis.sessionStorage) {
    this.pageId = attachmentPeerIdentity(storage)
    this.ready = this.claim()
  }
  private name(pageId: string) { return 'rove.editor.attachment-owner.v1:' + this.recoveryId + ':' + pageId }
  private take(pageId: string): Promise<(() => Promise<void>) | null | undefined> {
    if (!this.locks || !this.recoveryId || this.stopped) return Promise.resolve(undefined)
    return new Promise(resolve => {
      let finished = Promise.resolve()
      try {
        finished = this.locks!.request(this.name(pageId), { mode: 'exclusive', ifAvailable: true }, async lock => {
          if (this.stopped) { resolve(undefined); return }
          if (!lock) { resolve(null); return }
          await new Promise<void>(done => {
            let released = false
            const release = () => {
              if (!released) { released = true; done() }
              return finished.finally(() => this.releases.delete(release))
            }
            this.releases.add(release); resolve(release)
          })
        }).catch(() => resolve(undefined))
      } catch { resolve(undefined) }
    })
  }
  private async claim() {
    if (!this.locks || !this.recoveryId) return
    for (let attempt = 0; attempt < 3 && !this.stopped; attempt++) {
      const release = await this.take(this.pageId)
      if (release) { this.proven = true; return }
      if (release === undefined) return
      // A duplicated browser tab may inherit sessionStorage. It must not replace
      // the live source tab's Host owner, even when both share recovery storage.
      this.pageId = attachmentPeerIdentity(this.storage, true)
    }
  }
  async withAbsent<T extends { pageId: string }>(candidates: T[], signal: AbortSignal, work: (absent: T[]) => Promise<void>) {
    await this.ready; signal.throwIfAborted()
    if (!this.proven || this.stopped) return
    const held: (() => Promise<void>)[] = [], absent: T[] = []
    try {
      for (const candidate of candidates) {
        signal.throwIfAborted()
        if (this.stopped) return
        if (candidate.pageId === this.pageId) continue
        const release = await this.take(candidate.pageId)
        if (release) { held.push(release); absent.push(candidate) }
      }
      signal.throwIfAborted()
      if (absent.length && !this.stopped) await work(absent)
    } finally { await Promise.all(held.reverse().map(release => release())) }
  }
  async dispose() {
    this.stopped = true
    await this.ready
    this.proven = false
    await Promise.all([...this.releases].map(release => release()))
  }
}
