export const recipientAlreadyOpen = 'This invitation is already open in another tab. Close that document before opening it here. Your local copies remain available below.'
export const recipientOwnershipUnavailable = 'Opening shared documents requires HTTPS or a localhost address and a browser with Web Locks. You can still download local copies below.'
export interface RecipientOwnership { release(): Promise<void> }

/** Browser lifecycle ownership of the original Store identity. No stored lease,
 * heartbeat, replacement recovery store or document authority is introduced. */
export async function acquireRecipientOwnership(identity: string, signal?: AbortSignal, locks: LockManager | null | undefined = globalThis.navigator?.locks): Promise<RecipientOwnership> {
  signal?.throwIfAborted()
  if (!locks) throw new Error(recipientOwnershipUnavailable)
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal!.reason)
    signal?.addEventListener('abort', abort, { once: true })
    let unlock!: () => void
    const held = new Promise<void>(done => { unlock = done })
    // ifAvailable avoids a hidden waiting editor that might initialize after
    // the user has left. Its callback still checks cancellation before admission.
    const work = (async () => {
      await locks.request('rove.recipient.recovery:' + identity, { mode: 'exclusive', ifAvailable: true }, async lock => {
        signal?.throwIfAborted()
        if (!lock) throw new Error(recipientAlreadyOpen)
        signal?.removeEventListener('abort', abort)
        resolve({ release: () => { unlock(); return work } })
        await held
      })
    })()
    void work.catch(reject).finally(() => signal?.removeEventListener('abort', abort))
  })
}
