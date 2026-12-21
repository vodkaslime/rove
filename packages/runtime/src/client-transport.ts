import type { Context } from '@deepseek-ai/cordis'
import type { TypertGatewayService } from '@deepseek-ai/dsh-api-gateway'
import type {} from '@deepseek-ai/dsh-api-remotes'
import { rpcFetchHandler } from '@deepseek-ai/dsh-client-connection/rpc-host'
import { serverResponseSchema } from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-api-settings-controller'
import type {} from '@deepseek-ai/dsh-settings-file'
import type {} from '@deepseek-ai/dsh-client-ui-theme'
import { bootInjections } from '@deepseek-ai/dsh-client-modules'

export type ClientBootInjections = ReturnType<typeof bootInjections>

export interface TransportFailure { code: string; message: string; details: object }
export type TransportResult<T> = { ok: true; value: T } | { ok: false; error: TransportFailure }

/** One native page's calls over the original Gateway. Disposing it leaves other pages connected. */
export interface ClientTransportPage {
  request(id: string, path: string, message: unknown): Promise<ReturnType<typeof serverResponseSchema.parse>>
  open(id: string, endpoint: string, payload: unknown): Promise<TransportResult<null>>
  next(id: string): Promise<TransportResult<IteratorResult<unknown>>>
  close(id: string): Promise<void>
  dispose(): Promise<void>
}

/** Deliver Harness bootstrap resources and Remote traffic for a composed desktop. */
export async function createClientTransport(ctx: Context) {
  const gateway = () => ctx.typertGateway as TypertGatewayService
  const rpc = rpcFetchHandler('/api', (endpoint, payload, signal) => gateway().dispatchRpc(endpoint, payload, signal))
  const pages = new Set<ClientTransportPage>()
  let legacy: ClientTransportPage | undefined
  const createPage = (): ClientTransportPage => {
    let disposed = false
    let draining: Promise<void> | undefined
    const calls = new Map<string, { controller: AbortController; request?: Request; iterator?: AsyncIterator<unknown> }>()
    const begin = (id: string) => {
      if (disposed) throw new Error('The Client page is closed')
      if (typeof id !== 'string' || !/^[a-zA-Z0-9-]{1,100}$/.test(id) || calls.has(id)) throw new Error('Invalid transport request ID')
      const call = { controller: new AbortController(), request: undefined as Request | undefined, iterator: undefined as AsyncIterator<unknown> | undefined }
      calls.set(id, call)
      return call
    }
    const close = async (id: string, call = calls.get(id)) => {
      if (!call) return
      if (calls.get(id) === call) calls.delete(id)
      call.controller.abort()
      await call.iterator?.return?.()
    }
    const page: ClientTransportPage = {
      async request(id: string, path: string, message: unknown) {
        const call = begin(id)
        try {
          if (typeof path !== 'string' || !path.startsWith('/api/')) throw new Error('Invalid Connection path')
          const url = new URL(path, 'http://rove')
          if (!gateway().claimsEndpoint(url.pathname.slice('/api/'.length))) throw new Error('Remote endpoint is not registered (404)')
          // Node's Request owns the controller relaying this call's abort signal.
          // Keep that owner reachable while the Remote operation is pending.
          call.request = new Request(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(message), signal: call.controller.signal })
          const response = await rpc.fetch(call.request)
          if (!response.ok) throw new Error(`Connection request failed (${response.status}): ${await response.text()}`)
          return serverResponseSchema.parse(await response.json())
        } finally { call.request = undefined; if (calls.get(id) === call) calls.delete(id) }
      },
      async open(id: string, endpoint: string, payload: unknown): Promise<TransportResult<null>> {
        const call = begin(id)
        try {
          const stream = await gateway().wireStream.open(endpoint, payload, call.controller.signal)
          call.iterator = stream[Symbol.asyncIterator]()
          if (call.controller.signal.aborted) {
            await call.iterator.return?.()
            call.controller.signal.throwIfAborted()
          }
          return { ok: true, value: null }
        } catch (error) {
          await close(id, call)
          return { ok: false, error: gateway().wireStream.failure(error) }
        }
      },
      async next(id: string): Promise<TransportResult<IteratorResult<unknown>>> {
        const call = calls.get(id)
        if (!call?.iterator) throw new Error('Remote stream is closed')
        try {
          const item = await call.iterator.next()
          if (item.done) await close(id, call)
          return { ok: true, value: item }
        } catch (error) {
          await close(id, call)
          return { ok: false, error: gateway().wireStream.failure(error) }
        }
      },
      close,
      dispose() {
        if (draining) return draining
        disposed = true
        pages.delete(page)
        if (pages.size === 0) ctx.get('dynamicCordisRunner')?.syncInspectManifest([])
        return draining = Promise.allSettled([...calls].map(([id, call]) => close(id, call))).then(() => undefined)
      },
    }
    pages.add(page)
    return page
  }
  const defaultPage = () => legacy ??= createPage()
  const closeAll = async () => {
    legacy = undefined
    await Promise.allSettled([...pages].map(page => page.dispose()))
  }
  ctx.effect(() => closeAll)
  return {
    boot: () => bootInjections(ctx.clientModules.graph()),
    fetchBundle: (request: Request) => ctx.clientModules.fetchBundle(request),
    createPage,
    request: (...args: Parameters<ClientTransportPage['request']>) => defaultPage().request(...args),
    open: (...args: Parameters<ClientTransportPage['open']>) => defaultPage().open(...args),
    next: (id: string) => defaultPage().next(id),
    close: async (id: string) => { await legacy?.close(id) },
    closeAll,
  }
}
