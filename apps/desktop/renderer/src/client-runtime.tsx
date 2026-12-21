import type {} from '../../../../packages/desktop-terminal/src/client/index.js'
import type {} from '../../../../packages/desktop-integration/src/client/index.js'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from './client-types.js'
import type { DshWindow } from '@deepseek-ai/dsh-client-modules/client'
import type { ClientTransportHooks } from '@deepseek-ai/dsh-client-connection/client'
import localeUrl from '@deepseek-ai/dsh-client-locale/client?url'
import { removeDeletedConversationDrafts } from './deleted-conversation-drafts.js'

function loadScript(url: string) {
  return new Promise<void>((resolve, reject) => {
    const element = document.createElement('script')
    element.src = url
    element.onload = () => { element.remove(); resolve() }
    element.onerror = () => { element.remove(); reject(new Error(`Could not load Harness Client bundle: ${url}`)) }
    document.head.append(element)
  })
}

/** Use Harness's supported transport override; IPC owns delivery only. */
const transport: ClientTransportHooks = {
  ownsHost: true,
  loadBundle: path => loadScript(new URL(path, 'rove-plugin://app').href),
  async fetch(url, init) {
    const id = crypto.randomUUID()
    const abort = () => { void window.rove.remote.close(id) }
    init.signal?.throwIfAborted()
    init.signal?.addEventListener('abort', abort, { once: true })
    try {
      const response = await window.rove.remote.request(id, url.pathname + url.search, JSON.parse(String(init.body)))
      init.signal?.throwIfAborted()
      return new Response(JSON.stringify(response), { headers: { 'content-type': 'application/json' } })
    } finally { init.signal?.removeEventListener('abort', abort) }
  },
  async *openStream(endpoint, payload, signal) {
    const id = crypto.randomUUID()
    const abort = () => { void window.rove.remote.close(id) }
    signal.throwIfAborted()
    signal.addEventListener('abort', abort, { once: true })
    try {
      const opened = await window.rove.remote.open(id, endpoint, payload)
      if (!opened.ok) throw Object.assign(new Error(opened.error.message), opened.error)
      while (!signal.aborted) {
        const result = await window.rove.remote.next(id)
        if (!result.ok) throw Object.assign(new Error(result.error.message), result.error)
        if (result.value.done) return
        yield result.value.value
      }
    } finally {
      signal.removeEventListener('abort', abort)
      await window.rove.remote.close(id)
    }
  },
}

/** Supply native delivery to the original Harness application boot kernel. */
export async function prepareClient(): Promise<void> {
  await removeDeletedConversationDrafts(await window.rove.sessions.deleted())
  const globals = window as typeof window & DshWindow & { __DSH_TRANSPORT__?: ClientTransportHooks }
  globals.__DSH_TRANSPORT__ = transport
  const bundleUrl = (path: string) => new URL(path, 'rove-plugin://app').href
  for (const row of await window.rove.client.boot()) {
    switch (row.kind) {
      // Execute the original Host bootstrap facade, as the upstream static
      // carrier does. Plugin factories still belong to ClientModuleSystem.
      case 'script': (0, eval)(row.text); break
      case 'script-src': await loadScript(bundleUrl(row.src)); break
      case 'global': Reflect.set(globals, row.name, row.value); break
      case 'script-preload': break // Advisory; the module system coalesces loads.
      default: throw new Error(`Unsupported Client bootstrap row: ${row.kind}`)
    }
  }
  // The native package mounts the original locale plugin after installing its
  // remembered-conversation observer. Preload the existing factory for it.
  await loadScript(localeUrl)
}
