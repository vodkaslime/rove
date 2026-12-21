import type { DocumentAccessIdentity, DocumentAccessRole } from '../shared/document-access.js'

const stopped = 'Live editing ended. Keep your draft and reconnect.'
export type LiveAccessGuard = (path: string, role: DocumentAccessRole, documentId?: string) => Promise<DocumentAccessIdentity>

/** Admission and draining belong to the existing repository queue. This helper
 * owns only a domain scope; it introduces no scheduler, transport or runtime. */
export class LiveScope {
  private closed = false
  private readonly pending = new Set<Promise<unknown>>()
  constructor(private readonly serial: <T>(work: () => Promise<T>, mutation: boolean) => Promise<T>, private readonly release: () => void, private readonly guard?: LiveAccessGuard) {}
  check = () => { if (this.closed) throw new Error(stopped) }
  authorize = async (path: string, role: DocumentAccessRole, documentId?: string, admitted = false) => {
    if (!admitted) this.check()
    try {
      const identity = this.guard ? await this.guard(path, role, documentId) : undefined
      if (!admitted) this.check()
      return identity
    } catch (error) {
      // The authority calls this while holding its original queue. Retire
      // denied membership now; disposal continues to drain accepted work.
      this.release(); throw error
    }
  }
  run<T>(work: () => Promise<T>, mutation: boolean): Promise<T> {
    if (this.closed) return Promise.reject(new Error(stopped))
    const promise = this.serial(async () => { this.check(); return work() }, mutation)
    this.pending.add(promise); void promise.finally(() => this.pending.delete(promise)).catch(() => {})
    return promise
  }
  async dispose() {
    this.closed = true; await Promise.allSettled([...this.pending])
    await this.serial(async () => this.release(), false)
  }
}
