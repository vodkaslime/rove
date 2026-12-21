import type { Context } from '@deepseek-ai/cordis'
import type { SessionInput } from '@deepseek-ai/dsh-client-ui-conversation/client'

declare module '@deepseek-ai/cordis' {
  interface Events { 'rove/client-draft-changed'(): void }
}

/** Use the existing native storage flush; the original snapshot stores keep owning the bytes. */
function browserDraftFlush(ctx: Context) {
  let queued = false
  let disposed = false
  let pending = Promise.resolve()
  const flush = () => {
    pending = pending.then(() => window.rove.client.flushStorage()).catch(error => {
      ctx.logger.error('Browser draft storage could not flush: %s', error)
    })
    return pending
  }
  const changed = () => {
    if (queued || disposed) return
    queued = true
    // Publishers may notify before their synchronous localStorage mirror.
    queueMicrotask(() => {
      queued = false
      if (!disposed) void flush()
    })
  }
  return { changed, dispose: () => { disposed = true; return flush() } }
}

/** Modules announce original Store changes without sending draft content to native code. */
export function installModuleDraftFlush(ctx: Context) {
  const storage = browserDraftFlush(ctx)
  ctx.on('rove/client-draft-changed', storage.changed)
  ctx.effect(() => () => storage.dispose())
}

/** Flush native and source editor recovery, including hidden and manually saved buffers. */
export function installEditorDraftFlush(ctx: Context) {
  const editor = ctx.get('roveEditor') as { subscribe(listener: () => void): () => void }
  const storage = browserDraftFlush(ctx)
  ctx.effect(() => {
    const release = editor.subscribe(storage.changed)
    storage.changed()
    return () => { release(); return storage.dispose() }
  })
}

/** Flush the original browser store after the selected Conversation mirrors a text change. */
export function installBrowserDraftFlush(ctx: Context) {
  let input: SessionInput | undefined
  let releaseInput: (() => void) | undefined
  const storage = browserDraftFlush(ctx)
  const select = () => {
    const id = ctx.sessions.list.getSnapshot().current
    const binding = id === undefined ? undefined : ctx.sessions.binding(id)
    const next = binding ? ctx.conversation.input.for(binding.ctx) : undefined
    if (next === input) return
    releaseInput?.()
    input = next
    releaseInput = undefined
    if (!next) return
    let draft = next.state.getSnapshot().draft
    releaseInput = next.state.subscribe(() => {
      const value = next.state.getSnapshot().draft
      if (value === draft) return
      draft = value
      storage.changed()
    })
  }
  ctx.effect(() => {
    const releaseList = ctx.sessions.list.subscribe(select)
    select()
    return () => {
      releaseList()
      releaseInput?.()
      return storage.dispose()
    }
  })
}
