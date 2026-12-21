import { Service, type Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { SearchRegistry, type ApplicationSearch, type SearchDestination, type SearchOpening, type SearchProvider, type SearchScope, type SearchView } from '@rove/runtime/search'

/** Traced service methods attach contributions to the calling Cordis Fiber. */
export class AppSearch extends Service implements ApplicationSearch {
  readonly registry = new SearchRegistry()
  readonly openings = createSnapshotStore<SearchOpening | undefined>(undefined)
  private state: { views: Map<string, SearchView>; sequence: number; remembered?: SearchView; navigator?: (destination: SearchDestination, signal: AbortSignal) => Promise<void> } = { views: new Map(), sequence: 0 }
  constructor(ctx: Context) {
    super(ctx, 'roveSearch')
    ctx.inject(['cordisInspect'], scope => scope.effect(() => scope.cordisInspect.register({
      manifest: { id: 'RoveSearch', description: 'Application search provider contract and live source inventory.', methods: [
        { name: 'contract', description: 'Read the module search extension contract.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, outputSchema: {} },
        { name: 'sources', description: 'List registered sources without searching or reading their content.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, outputSchema: {} },
      ] },
      query: async method => {
        if (method === 'sources') return this.registry.list().map(provider => ({ id: provider.id, label: provider.label(), workspaceRoot: provider.workspaceRoot ?? null, moduleId: provider.moduleId ?? null, viewIds: [...provider.viewIds ?? []], global: provider.global !== false }))
        if (method !== 'contract') throw new Error('Unknown search inspection method.')
        return { service: 'roveSearch', apiVersion: 1, types: '@rove/runtime/search',
          register: 'Inject roveSearch. ctx.roveSearch.register({id,label:()=>string,workspaceRoot,moduleId?,viewIds?,global?,search(request)}) returns a disposer owned by the calling Cordis Fiber. Releasing a module withdraws its sources and pending results.',
          request: '{query,scope:current|all,workspaceRoot,viewId?,limit:40,cursor?,signal}. Literal case-insensitive matching. Read only; never execute commands, activate Agents, save drafts or change selection while searching.',
          result: '{items:[{id,title,excerpt?,location?,reveal(signal)}],cursor?,total?,coverage?,warnings?}. At most limit items. Advance opaque cursors. Retain page resources until the request signal aborts; abort happens on close, replacement or source withdrawal, including completed requests. Report incomplete coverage and errors explicitly.',
          view: 'bindView({id,workspaceRoot,element,label:()=>string,providerIds,advanced?}) returns a disposer. React effects must dispose on detach. Bind the most specific content root. Ctrl/Cmd+F searches the focused view; Shift adds all sources.',
          navigation: 'navigate({kind:tab|view|module,id},signal), navigate({kind:settings,id,field?},signal), navigate({kind:conversation},signal). Provider reveal must validate freshness and focus the exact match after navigation. A search provider is not a security boundary: original module and data access rules still apply.',
        }
      },
    })))
  }
  register(provider: SearchProvider) { return this.ctx.effect(() => this.registry.register(provider)) }
  bindView(view: SearchView) {
    return this.ctx.effect(() => {
      if (this.state.views.has(view.id)) throw new Error('This search view is already registered.')
      this.state.views.set(view.id, view)
      return () => { if (this.state.views.get(view.id) === view) this.state.views.delete(view.id); if (this.state.remembered === view) this.state.remembered = undefined }
    })
  }
  viewAt(target: Element | null) {
    let found: SearchView | undefined
    for (const view of this.state.views.values()) if (view.element.isConnected && target && view.element.contains(target)
      && (!found || found.element.contains(view.element))) found = view
    if (found) this.state.remembered = found
    return found
  }
  open(scope: SearchScope = 'all', target: Element | null = document.activeElement, query?: string) {
    const view = this.viewAt(target) ?? ((scope === 'all' || target === document.body || target?.closest('.topbar, [data-application-search]')) && this.state.remembered?.element.isConnected && this.state.remembered.element.getClientRects().length ? this.state.remembered : undefined)
    this.openings.set({ sequence: ++this.state.sequence, scope, view, query, opener: target instanceof HTMLElement ? target : undefined })
  }
  setNavigator(navigate: NonNullable<AppSearch['state']['navigator']>) {
    this.state.navigator = navigate
    return () => { if (this.state.navigator === navigate) this.state.navigator = undefined }
  }
  async navigate(destination: SearchDestination, signal = new AbortController().signal) {
    signal.throwIfAborted()
    if (!this.state.navigator) throw new Error('The search destination is unavailable.')
    await this.state.navigator(destination, signal); signal.throwIfAborted()
  }
}
