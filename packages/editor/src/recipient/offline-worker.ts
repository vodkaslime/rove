import { recipientShellPath } from './offline-policy.js'

declare const self: ServiceWorkerGlobalScope
declare const __RECIPIENT_SHELL__: { version: string; assets: { path: string; integrity: string }[] }

const prefix = 'rove-recipient-shell-v1-', name = prefix + __RECIPIENT_SHELL__.version
const assets = new Map(__RECIPIENT_SHELL__.assets.map(asset => [asset.path, asset.integrity]))
const paths = new Set(assets.keys())
const requestFor = (path: string) => new Request(new URL(path, self.location.origin), {
  credentials: 'omit', cache: 'reload', redirect: 'error', integrity: assets.get(path),
})

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    try { await (await caches.open(name)).addAll([...paths].map(requestFor)) }
    catch (error) { await caches.delete(name); throw error }
  })())
  // Do not skip waiting: open editors must finish using their current build.
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith(prefix) && key !== name) await caches.delete(key)
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const path = recipientShellPath(event.request, self.location.origin, paths)
  if (!path) return
  event.respondWith((async () => {
    const request = requestFor(path), cached = await (await caches.open(name)).match(request)
    return cached ?? fetch(request)
  })())
})
