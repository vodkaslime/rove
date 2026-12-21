/** Public, browser-safe search contract. Providers retain their own data and navigation. */
export type SearchScope = 'current' | 'all'
export interface SearchRequest {
  query: string; scope: SearchScope; workspaceRoot: string; viewId?: string;
  limit: number; cursor?: string; signal: AbortSignal;
}
export interface SearchItem {
  id: string; title: string; excerpt?: string; location?: string;
  /** Navigation only. Searching must never execute a command or modify content. */
  reveal(signal: AbortSignal): void | Promise<void>;
}
export interface SearchPage { items: SearchItem[]; cursor?: string; total?: number; coverage?: string; warnings?: string[] }
export interface SearchProvider {
  id: string; label(): string; workspaceRoot?: string; viewIds?: readonly string[];
  moduleId?: string;
  /** False for a live-view-only provider, which must not duplicate saved results. */
  global?: boolean;
  search(request: SearchRequest): SearchPage | Promise<SearchPage>;
}
export interface SearchView {
  id: string; providerIds: readonly string[]; workspaceRoot: string; element: HTMLElement;
  label(): string; nativeKeys?(): boolean; advanced?(): void;
}
export type SearchDestination =
  | { kind: 'tab'; id: string }
  | { kind: 'view'; id: string }
  | { kind: 'module'; id: string }
  | { kind: 'settings'; id: string; field?: string }
  | { kind: 'conversation' }
export interface SearchOpening { sequence: number; scope: SearchScope; view?: SearchView; opener?: HTMLElement; query?: string }
export interface ApplicationSearch {
  register(provider: SearchProvider): () => void;
  bindView(view: SearchView): () => void;
  open(scope?: SearchScope, target?: Element | null, query?: string): void;
  navigate(destination: SearchDestination, signal?: AbortSignal): Promise<void>;
  registry: SearchRegistry;
  openings: { getSnapshot(): SearchOpening | undefined; subscribe(listener: () => void): () => void };
  setNavigator(navigate: (destination: SearchDestination, signal: AbortSignal) => Promise<void>): () => void;
  viewAt(target: Element | null): SearchView | undefined;
}
declare module '@deepseek-ai/cordis' { interface Context { roveSearch: ApplicationSearch } }

export interface SearchGroup {
  provider: SearchProvider; items: SearchItem[]; status: 'loading' | 'ready' | 'error';
  cursor?: string; total?: number; coverage?: string; warnings?: string[]; error?: string;
}
export interface SearchRun { getSnapshot(): readonly SearchGroup[]; subscribe(listener: () => void): () => void; more(id: string): Promise<void>; dispose(): void }
const failure = (error: unknown) => error instanceof Error ? error.message : String(error)

/** Each run has independent cancellation, paging and provider ownership fences. */
export class SearchRegistry {
  private providers = new Map<string, SearchProvider>()
  private listeners = new Set<() => void>()
  private revision = 0
  getSnapshot = () => this.revision
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  private changed() { this.revision++; for (const listener of this.listeners) listener() }
  list() { return [...this.providers.values()] }
  owns(provider: SearchProvider) { return this.providers.get(provider.id) === provider }
  register(value: SearchProvider) {
    if (!value?.id || value.id.length > 300 || typeof value.label !== 'function' || typeof value.search !== 'function') throw new Error('Invalid search provider.')
    if (this.providers.has(value.id)) throw new Error('This search provider is already registered.')
    if (this.providers.size >= 512) throw new Error('Too many search providers are active.')
    const provider = Object.freeze({ ...value, ...(value.viewIds ? { viewIds: [...value.viewIds] } : {}) })
    this.providers.set(value.id, provider); this.changed()
    return () => { if (this.owns(provider)) { this.providers.delete(provider.id); this.changed() } }
  }
  run(input: Omit<SearchRequest, 'signal' | 'cursor' | 'limit'> & { providerIds?: readonly string[] }, timeout = 15000): SearchRun {
    if (!input.query.trim() || input.query.length > 500 || input.query.includes('\0')) throw new Error('Enter between 1 and 500 characters to search.')
    let disposed = false, groups: SearchGroup[] = []
    const listeners = new Set<() => void>(), pending = new Map<string, AbortController>(), lifetimes = new Map<SearchProvider, Set<AbortController>>()
    const publish = () => { groups = [...groups]; for (const listener of listeners) listener() }
    const selected = (provider: SearchProvider) => (!provider.workspaceRoot || provider.workspaceRoot === input.workspaceRoot)
      && (input.scope === 'all' ? provider.global !== false : !!input.viewId && (input.providerIds?.includes(provider.id) || provider.viewIds?.includes(input.viewId)))
    const load = async (provider: SearchProvider, cursor?: string) => {
      if (disposed || !this.owns(provider) || pending.has(provider.id)) return
      const controller = new AbortController(); pending.set(provider.id, controller); if (!lifetimes.has(provider)) lifetimes.set(provider, new Set()); lifetimes.get(provider)!.add(controller)
      const previous = groups.find(group => group.provider === provider)
      groups = groups.map(group => group === previous ? { ...group, status: 'loading', error: undefined } : group); publish()
      let timer: ReturnType<typeof setTimeout> | undefined
      let abort: () => void = () => {}
      try {
        const cancelled = new Promise<never>((_, reject) => {
          abort = () => reject(controller.signal.reason ?? new Error('Search cancelled.'))
          controller.signal.addEventListener('abort', abort, { once: true })
          timer = setTimeout(() => controller.abort(new Error('This search source timed out. Retry the search.')), timeout)
        })
        const page = await Promise.race([Promise.resolve().then(() => provider.search({ query: input.query, scope: input.scope, workspaceRoot: input.workspaceRoot, viewId: input.viewId, limit: 40, cursor, signal: controller.signal })), cancelled])
        if (disposed || !this.owns(provider) || controller.signal.aborted) return
        if (!page || !Array.isArray(page.items) || page.items.length > 40 || page.items.some(item => !item.id || typeof item.title !== 'string' || typeof item.reveal !== 'function')) throw new Error('This search source returned invalid results.')
        if (cursor && page.cursor === cursor) throw new Error('This search source did not advance its results.')
        const items = new Map((cursor ? previous?.items ?? [] : []).map(item => [item.id, item]))
        for (const item of page.items) items.set(item.id, item)
        groups = groups.map(group => group.provider === provider ? { provider, ...page, items: [...items.values()], status: 'ready' } : group)
      } catch (error) {
        if (!disposed && this.owns(provider)) groups = groups.map(group => group.provider === provider ? { ...group, status: 'error', error: failure(error) } : group)
      } finally {
        clearTimeout(timer); controller.signal.removeEventListener('abort', abort)
        if (pending.get(provider.id) === controller) pending.delete(provider.id)
        if (!disposed) publish()
      }
    }
    const synchronize = () => {
      groups = groups.filter(group => {
        if (this.owns(group.provider) && selected(group.provider)) return true
        for (const controller of lifetimes.get(group.provider) ?? []) controller.abort(); lifetimes.delete(group.provider)
        pending.delete(group.provider.id); return false
      })
      const added = this.list().filter(provider => selected(provider) && !groups.some(group => group.provider === provider))
      groups.push(...added.map(provider => ({ provider, items: [], status: 'loading' as const }))); publish()
      for (const provider of added) void load(provider)
    }
    const release = this.subscribe(synchronize); synchronize()
    return {
      getSnapshot: () => groups,
      subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener) } },
      more: async id => { const group = groups.find(group => group.provider.id === id); if (group && group.status !== 'loading') await load(group.provider, group.cursor) },
      dispose: () => { disposed = true; release(); for (const controllers of lifetimes.values()) for (const controller of controllers) controller.abort(); pending.clear(); lifetimes.clear(); listeners.clear() },
    }
  }
}

/** Literal Unicode-aware matching; offsets always refer to the original text. */
export function searchMatches(text: string, query: string, limit = 1000): { from: number; to: number; excerpt: string }[] {
  if (!query || !limit) return []
  const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu'), matches = []
  for (const match of text.matchAll(pattern)) {
    const from = match.index!, to = from + match[0].length, start = Math.max(0, from - 70), end = Math.min(text.length, to + 130)
    matches.push({ from, to, excerpt: (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '') })
    if (matches.length >= limit) break
  }
  return matches
}

/** Page a stable snapshot and release retained resources when its run is cancelled. */
export function snapshotSearch(load: (request: SearchRequest) => Promise<Omit<SearchPage, 'cursor'>> | Omit<SearchPage, 'cursor'>): SearchProvider['search'] {
  const snapshots = new Map<string, { query: string; view?: string; scope: SearchScope; page: Omit<SearchPage, 'cursor'> }>()
  return async request => {
    let token: string, offset = 0
    if (request.cursor) {
      const split = request.cursor.lastIndexOf(':'); token = request.cursor.slice(0, split); offset = Number(request.cursor.slice(split + 1))
      if (split < 0 || !Number.isSafeInteger(offset) || offset < 0) throw new Error('Refresh the search before loading more results.')
    } else {
      token = crypto.randomUUID()
      const page = await load(request); request.signal.throwIfAborted()
      snapshots.set(token, { query: request.query, scope: request.scope, view: request.viewId, page })
      request.signal.addEventListener('abort', () => snapshots.delete(token), { once: true })
    }
    const snapshot = snapshots.get(token)
    if (!snapshot || snapshot.query !== request.query || snapshot.scope !== request.scope || snapshot.view !== request.viewId) throw new Error('Refresh the search before loading more results.')
    const { page } = snapshot, next = offset + request.limit
    return { ...page, total: page.total ?? page.items.length, items: page.items.slice(offset, next), ...(next < page.items.length ? { cursor: token + ':' + next } : {}) }
  }
}

export async function searchYield(signal: AbortSignal) {
  signal.throwIfAborted(); await new Promise<void>(resolve => setTimeout(resolve, 0)); signal.throwIfAborted()
}
export async function waitForSearchTarget<T>(read: () => T | undefined | null | false, signal: AbortSignal): Promise<T> {
  const deadline = Date.now() + 8000
  while (Date.now() < deadline) { signal.throwIfAborted(); const value = read(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 25)) }
  signal.throwIfAborted(); throw new Error('The search destination is unavailable.')
}

/** A provider that ignores cancellation must not leave application navigation busy. */
export async function searchWithAbort<T>(work: () => T | Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted()
  let abort: () => void = () => {}
  try {
    return await Promise.race([Promise.resolve().then(() => { signal.throwIfAborted(); return work() }), new Promise<never>((_, reject) => {
      abort = () => reject(signal.reason ?? new Error('Search cancelled.'))
      signal.addEventListener('abort', abort, { once: true })
    })])
  } finally { signal.removeEventListener('abort', abort) }
}
