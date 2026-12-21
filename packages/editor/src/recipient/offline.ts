export type RecipientOfflineState = 'preparing' | 'ready' | 'unavailable' | 'unsupported'

/** Presentation-only registration. Existing editor stores own all private data. */
export function observeRecipientOffline(changed: (state: RecipientOfflineState) => void) {
  if (!window.isSecureContext || !('serviceWorker' in navigator)) { changed('unsupported'); return () => {} }
  const lifetime = new AbortController(), service = navigator.serviceWorker
  const watched = new WeakSet<ServiceWorkerRegistration>()
  const publish = (state: RecipientOfflineState) => { if (!lifetime.signal.aborted) changed(state) }
  const watch = (registration: ServiceWorkerRegistration) => {
    if (watched.has(registration)) return
    watched.add(registration)
    const workers = new WeakSet<ServiceWorker>()
    const refresh = () => {
      if (registration.active?.state === 'activated') publish('ready')
      else if (registration.installing || registration.waiting) publish('preparing')
      else publish('unavailable')
    }
    const worker = () => {
      for (const value of [registration.installing, registration.waiting, registration.active]) if (value && !workers.has(value)) {
        workers.add(value); value.addEventListener('statechange', refresh, { signal: lifetime.signal })
      }
      refresh()
    }
    registration.addEventListener('updatefound', worker, { signal: lifetime.signal }); worker()
  }
  const register = async () => {
    try {
      // An offline reopen can use its existing active registration even when an
      // update check cannot reach the owner. Online visits still check for updates.
      const existing = await service.getRegistration('/share/')
      if (lifetime.signal.aborted) return
      if (existing?.active) watch(existing)
      if (navigator.onLine) {
        const registration = await service.register('/share/offline-worker.js', { scope: '/share/', updateViaCache: 'none' })
        if (!lifetime.signal.aborted) watch(registration)
      } else if (!existing?.active) publish('unavailable')
    } catch {
      try {
        const registration = await service.getRegistration('/share/')
        if (!lifetime.signal.aborted && registration?.active) watch(registration)
        else publish('unavailable')
      } catch { publish('unavailable') }
    }
  }
  publish('preparing'); void register()
  window.addEventListener('online', register, { signal: lifetime.signal })
  return () => lifetime.abort()
}
