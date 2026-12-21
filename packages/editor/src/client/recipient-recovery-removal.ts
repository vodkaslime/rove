import { recipientRecoveryIdentity, type RecipientRecoveryRecord } from './recipient-recovery.js'
import { acquireRecipientOwnership } from './recipient-ownership.js'

export const recoveryRemovalChanged = 'This recovery record changed. Review its current contents before removing it.'
export const recoveryRemovalUnavailable = 'The recovery record could not be removed. Refresh local copies and retry.'
export const recoveryRemovalOrigin = 'This recovery record is not available at this sharing address.'

/** One original Store key is one atomic localStorage operation. Reading copies,
 * other recovery keys and binary companions retain their existing owners. */
export async function removeRecipientRecovery(record: Pick<RecipientRecoveryRecord, 'key' | 'raw'>, origin: string, signal?: AbortSignal,
  storage: Pick<Storage, 'getItem' | 'removeItem'> = localStorage, locks: LockManager | null | undefined = globalThis.navigator?.locks) {
  const identity = recipientRecoveryIdentity(record.key, origin)
  if (!identity || typeof record.raw !== 'string') throw new Error(recoveryRemovalOrigin)
  const owner = await acquireRecipientOwnership(identity, signal, locks)
  try {
    signal?.throwIfAborted()
    let current: string | null
    try { current = storage.getItem(record.key) } catch { throw new Error(recoveryRemovalUnavailable) }
    if (current !== record.raw) throw new Error(recoveryRemovalChanged)
    // No asynchronous gap between comparison and the single-key commit while
    // the same invitation lock excludes all original editor/recovery writers.
    try {
      storage.removeItem(record.key)
      if (storage.getItem(record.key) !== null) throw new Error(recoveryRemovalUnavailable)
    } catch { throw new Error(recoveryRemovalUnavailable) }
  } finally { await owner.release() }
}
