const key = 'rove.editor.attachment-window.v1'

/** Native reconnect reloads the page; session storage belongs to that window. */
export function attachmentPeerIdentity(storage: () => Pick<Storage, 'getItem' | 'setItem'> = () => globalThis.sessionStorage, replace = false): string {
  const fresh = crypto.randomUUID()
  try {
    const session = storage(), previous = session.getItem(key)
    if (!replace && previous && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(previous)) return previous
    session.setItem(key, fresh)
  } catch {
    // Without window storage, use a new owner and leave the old disconnected
    // references retained on the Host. Never guess that another window closed.
  }
  return fresh
}

/** Same ownership boundary as the existing profile-wide persisted editor drafts. */
export function attachmentRecoveryIdentity(): string | undefined {
  try {
    const key = 'rove.editor.attachment-recovery.v1', previous = localStorage.getItem(key)
    if (previous && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(previous)) return previous
    const fresh = crypto.randomUUID(); localStorage.setItem(key, fresh); return fresh
  } catch { return undefined }
}
