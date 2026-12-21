/** Order original Client service, adapter, renderer and inspection lifetimes. */
export function adaptClientLifecycle(name, local, source) {
  if (name === '@deepseek-ai/dsh-client-ui-settings-general') {
    if (['src/client/shell-contract.ts', 'lib/types/client/shell-contract.d.ts'].includes(local)) {
      const runtime = "PropsRuntime<'sidebar.settings'>"
      if (source.split(runtime).length !== 2) throw new Error(`Missing Settings root contract in ${local}`)
      return source.replace(runtime, `Omit<${runtime}, 'useSessions'> & Partial<Pick<${runtime}, 'useSessions'>>`)
    }
    if (['src/client/SettingsRoot.tsx', 'lib/types/client/SettingsRoot.js', 'lib/client.js'].includes(local)) {
      const typed = local.endsWith('.tsx'), bundle = local === 'lib/client.js'
      const active = /const onboardingActive = useSessions\([\s\S]*?\.blank === true\)\);?/g
      const matches = [...source.matchAll(active)]
      if (matches.length !== 1 || matches[0][0].length > 220) throw new Error(`Missing Settings onboarding selection in ${local}`)
      const selection = matches[0][0].replace('useSessions(', 'props.useSessions(')
      source = source.replace(active, 'const { onboardingActive } = props;')
      source = source.replace('useOnboardingSteps, useSessions, renderSlot', 'useOnboardingSteps, renderSlot')
      const entry = /(?:export )?function SettingsRoot\(props(?:: SettingsRootComponentProps)?\) \{/g
      if ([...source.matchAll(entry)].length !== 1) throw new Error(`Missing Settings root in ${local}`)
      const jsx = bundle ? '(0, react_jsx_runtime.jsx)' : '_jsx'
      source = source.replace(entry, `${bundle ? '' : 'export '}function SettingsRoot(props${typed ? ': SettingsRootComponentProps' : ''}) {
  return props.useSessions === undefined
    ? ${typed ? '<SettingsRootBody {...props} onboardingActive={false} />' : `${jsx}(SettingsRootBody, { ...props, onboardingActive: false })`}
    : ${typed ? '<SessionSettingsRoot {...props} useSessions={props.useSessions} />' : `${jsx}(SessionSettingsRoot, { ...props, useSessions: props.useSessions })`};
}
/** Conversation onboarding follows the real Session source when composed. */
function SessionSettingsRoot(props${typed ? ": SettingsRootComponentProps & Required<Pick<SettingsRootComponentProps, 'useSessions'>>" : ''}) {
  ${selection}
  return ${typed ? '<SettingsRootBody {...props} onboardingActive={onboardingActive} />' : `${jsx}(SettingsRootBody, { ...props, onboardingActive })`};
}
function SettingsRootBody(props${typed ? ': SettingsRootComponentProps & { onboardingActive: boolean }' : ''}) {`)
    }
  }
  if (name === '@deepseek-ai/dsh-client-ui-session') {
    if (local === 'lib/types/client/index.d.ts') {
      const declaration = 'function apply(ctx: Context): void;'
      if (source.split(declaration).length !== 2) throw new Error(`Missing Session UI declaration in ${local}`)
      return source.replace(declaration, 'function apply(ctx: Context): Promise<void>;')
    }
    if (['src/client/index.ts', 'lib/types/client/index.js', 'lib/client.js'].includes(local)) {
      const body = /(?:export )?function apply\(ctx(?:: Context)?\)(?:: void)? \{\s*const service = new UiSession\(ctx, ctx.sessions\);?([\s\S]*?ctx.slots.installScope\(['"]session['"], service.adapter\);?)\s*\}/g
      const matches = [...source.matchAll(body)]
      if (matches.length !== 1 || matches[0][0].length > 600) throw new Error(`Missing Session UI entry in ${local}`)
      const typed = local.endsWith('.ts')
      return source.replace(body, (_match, adapters) => `${typed ? 'export ' : ''}async function apply(ctx${typed ? ': Context' : ''})${typed ? ': Promise<void>' : ''} {
  await ctx.effect(async function* () {
    let adapter${typed ? "!: import('@deepseek-ai/cordis').Fiber" : ''};
    const provider = ctx.plugin({ name: 'ui-session-service', inject: ['sessions'], async apply(scope${typed ? ': Context' : ''}) {
      const service = new UiSession(scope, scope.sessions);
      adapter = ctx.plugin({ name: 'ui-session-adapter', inject: ['slots'], apply(adapterCtx${typed ? ': Context' : ''}) {
        ${adapters.replaceAll('ctx.slots', 'adapterCtx.slots').replaceAll('ctx.sessions', 'scope.sessions')}
      } });
      await adapter;
    } });
    await provider;
    yield adapter.dispose;
    yield provider.dispose;
  }, 'ui-session: service and adapter');
}`)
    }
  }
  if (name === '@deepseek-ai/dsh-client-ui-renderer'
    && ['src/client/scoped-slots.tsx', 'lib/types/client/scoped-slots.js', 'lib/client.js'].includes(local)) {
    const missing = 'throw new SlotAssemblyError("renderSlot(\'root\') before any \'root\' registration (boot order)")'
    if (source.split(missing).length !== 2) throw new Error(`Missing mounted root withdrawal in ${local}`)
    source = source.replace(missing, 'return null')
      .replace("Root outlet: the shell's single ctx-level render entry — an unregistered 'root' is a boot-order failure, never a silent blank.",
        'Mounted root outlet: initial registration is checked by SlotRegistry; withdrawal empties the mounted outlet.')
      .replace('crash, not the boot-order assembly failure below', 'crash, while a withdrawn root has no occupant')
    const typed = local.endsWith('.tsx')
    const bundle = local === 'lib/client.js'
    const replace = (pattern, replacement) => {
      const count = typeof pattern === 'string' ? source.split(pattern).length - 1 : [...source.matchAll(pattern)].length
      if (count !== 1) throw new Error(`Missing root-only renderer integration in ${local}: ${pattern} (${count})`)
      source = source.replace(pattern, replacement)
    }
    if (!bundle) replace(/(useScopeBinding,?\s*\} from)/g, 'useOptionalScopeBinding, $1')
    if (bundle) replace('renderOutletContent(host, slotKey, ownerProps, opts, useScopeBinding())', 'renderOutletContent(host, slotKey, ownerProps, opts, useOptionalScopeBinding())')
    else replace(/const scopeBinding = useScopeBinding\(\)/g, 'const scopeBinding = useOptionalScopeBinding()')
    if (typed) replace('scopeBinding: StandardSourceBinding,\n): ReactNode', 'scopeBinding: StandardSourceBinding | undefined,\n): ReactNode')
    replace(/if \(spec.scope === ['"]session['"] && scopeBinding.key === (?:undefined|void 0)\)/g,
      `if (spec.scope !== 'root' && scopeBinding === undefined) throw new SlotAssemblyError(\`scope '\${spec.scope}' rendered without an installed adapter\`);\n  if (spec.scope === 'session' && scopeBinding${typed ? '!' : ''}.key === undefined)`)
    const jsx = bundle ? '(0, react_jsx_runtime.jsx)' : '_jsx'
    if (typed) replace('<ScopeProvider scope="session-maybe">', '<ScopeProvider scope="session-maybe" allowAbsent>')
    else replace(`${jsx}(ScopeProvider, {`, `${jsx}(ScopeProvider, { allowAbsent: true,`)
  }
  if (name === '@deepseek-ai/dsh-client-ui-renderer'
    && ['src/client/bindings.tsx', 'lib/types/client/bindings.js', 'lib/types/client/bindings.d.ts', 'lib/client.js'].includes(local)) {
    const typed = local.endsWith('.tsx')
    const declaration = local.endsWith('.d.ts')
    const marker = /((?:export (?:declare )?)?function useScopeBinding\(\)(?:: StandardSourceBinding)?[; {])/g
    if ([...source.matchAll(marker)].length !== 1) throw new Error(`Missing scope binding reader in ${local}`)
    const optional = declaration ? 'export declare function useOptionalScopeBinding(): StandardSourceBinding | undefined;'
      : `${local === 'lib/client.js' ? '' : 'export '}function useOptionalScopeBinding()${typed ? ': StandardSourceBinding | undefined' : ''} {
  return ${local === 'lib/client.js' ? '(0, react.useContext)' : 'useContext'}(ScopeBindingContext) ?? undefined;
}`
    source = source.replace(marker, `${optional}\n$1`)
    const replace = (pattern, replacement) => {
      const count = [...source.matchAll(pattern)].length
      if (count !== 1) throw new Error(`Missing optional root binding in ${local}: ${pattern} (${count})`)
      source = source.replace(pattern, replacement)
    }
    replace(/function ScopeProvider\(\{\s*scope,\s*children,?\s*\}/g,
      `function ScopeProvider({ scope, children, allowAbsent${declaration ? '' : ' = false'} }`)
    if (typed || declaration) replace(/(scope: 'session' \| 'session-maybe';?\s*children: ReactNode;?)/g, '$1\n  allowAbsent?: boolean;')
    if (!declaration) {
      replace(/if \(adapter === (?:undefined|void 0)\)(\s*throw new SlotAssemblyError\(\x60scope )/g, 'if (adapter === undefined && !allowAbsent)$1')
      replace(/observableHook\(adapter.current\)/g, 'maybeObservableHook(adapter?.current)')
      if (typed) replace(/<ScopeBindingContext.Provider value=\{binding\}>/g, '<ScopeBindingContext.Provider value={binding ?? null}>')
      else replace(/(ScopeBindingContext.Provider, \{\s*value: )binding/g, '$1binding ?? null')
    }
  }
  if (name === '@deepseek-ai/dsh-client-ui-renderer'
    && ['src/client/index.ts', 'lib/types/client/index.js', 'lib/client.js'].includes(local)) {
    const provide = /ctx\.reflect\.provide\((['"])uiRenderer\1, (\{[\s\S]*?root\.unmount\(\);?\s*\};?\s*\},?\s*\})\);?/g
    const matches = [...source.matchAll(provide)]
    if (matches.length !== 1 || matches[0][0].length > 400) throw new Error(`Missing renderer provider in ${local}`)
    return source.replace(provide, (_match, _quote, value) => `ctx.reflect.provide('uiRenderer', ${value}, () => ctx.slots.entries('root').length > 0);
  ctx.on('slots/changed', key => {
    if (key === 'root') ctx.reflect.notify(['uiRenderer']);
  });`)
  }
  if (name === '@deepseek-ai/dsh-api-session-controller'
    && ['src/client/sessions/service.ts', 'lib/types/client/sessions/service.js', 'lib/client.js'].includes(local)) {
    // Service withdrawal must settle its dependents before their Session
    // scopes are released. Collect the scope parent's disposer in the same
    // ordered effect: direct child fibers otherwise unload concurrently.
    const typed = local.endsWith('.ts')
    const scopes = /(?:private readonly )?scopes = (?:\/\* @__PURE__ \*\/ )?new Map(?:<SessionId, ScopeRecord>)?\(\);?/g
    if ([...source.matchAll(scopes)].length !== 1) throw new Error(`Missing Session scope ownership in ${local}`)
    source = source.replace(scopes, `$&\n  ${typed ? 'private readonly scopeOwner: Fiber;' : 'scopeOwner;'}`)
    const cleanup = 'rootCtx.effect(() => async () => {'
    if (source.split(cleanup).length !== 2) throw new Error(`Missing Session cleanup in ${local}`)
    const provide = /rootCtx\.reflect\.provide\(['"]sessions['"], this, (?:undefined|void 0)\);?/g
    if ([...source.matchAll(provide)].length !== 1) throw new Error(`Missing Session provider in ${local}`)
    const create = 'createScope(this.rootCtx, id)'
    if (source.split(create).length !== 2) throw new Error(`Missing Session scope creation in ${local}`)
    return source.replace(cleanup, `this.scopeOwner = this.rootCtx.plugin({ name: 'session-controller.client.scopes', apply() {} });
    const releaseSessions = rootCtx.effect(() => async () => {`)
      .replace(provide, `rootCtx.effect(() => [
      this.scopeOwner.dispose,
      releaseSessions,
      rootCtx.reflect.provide('sessions', this, undefined),
    ], 'session-controller.client.service');`)
      .replace(create, 'createScope(this.scopeOwner.ctx, id)')
  }
  if (name === '@deepseek-ai/dsh-api-session-controller' && local === 'lib/types/client/sessions/service.d.ts') {
    const scopes = 'private readonly scopes;'
    if (source.split(scopes).length !== 2) throw new Error(`Missing Session scope declaration in ${local}`)
    return source.replace(scopes, `${scopes}\n    private readonly scopeOwner;`)
  }
  if (name !== '@deepseek-ai/dsh-cordis-client-runner') return source
  let output = source
  const replace = (pattern, replacement) => {
    const count = typeof pattern === 'string' ? output.split(pattern).length - 1 : [...output.matchAll(pattern)].length
    if (count !== 1) throw new Error(`Missing Client inspection lifetime integration in ${local}: ${pattern} (${count})`)
    output = typeof pattern === 'string' ? output.replaceAll(pattern, replacement) : output.replace(pattern, replacement)
  }
  if (['src/client/inspect-registry.ts', 'lib/types/client/inspect-registry.js', 'lib/client.js'].includes(local)) {
    const typed = local.endsWith('.ts')
    replace(/(?<![\w.])(private )?publishQueued = false;?/g, `$1publishQueued = false;\n  ${typed ? 'private ' : ''}disposed = false;\n  ${typed ? 'private draining: Promise<void> | undefined' : 'draining'};`)
    replace(/if \(this\.publishQueued\)\s+return/g, 'if (this.disposed || this.publishQueued) return')
    replace(/this\.publishQueued = false;?\s+const manifests/g, 'this.publishQueued = false;\n      if (this.disposed) return;\n      const manifests')
    replace(/await this\.host\.sync\(manifests\);?/g, 'if (!this.disposed) await this.host.sync(manifests);')
    replace('if (this.active.has(request.requestId))', 'if (this.disposed || this.active.has(request.requestId))')
    replace(/((?:\/\*\*\s+\* Execute and answer one Host-broadcast query\.[\s\S]*?\*\/\s+)?async query\(request(?:: CordisInspectQueryRequest)?\)(?:: Promise<void>)? \{)/g, `/**
   * Stop queued publication, cancel queries and clear the Host mirror.
   * @returns after prior publication and the final empty manifest settle.
   */
  dispose()${typed ? ': Promise<void>' : ''} {
    if (this.draining) return this.draining;
    this.disposed = true;
    for (const controller of this.active.values()) controller.abort();
    this.active.clear();
    this.providers.clear();
    return this.draining = this.syncChain.then(() => this.host.sync([]));
  }
  $1`)
  }
  if (local === 'lib/types/client/inspect-registry.d.ts') {
    replace('private publishQueued;', 'private publishQueued;\n    private disposed;\n    private draining;')
    replace('publish(): void;', 'publish(): void;\n    /** Drain publication and clear the Host mirror before transport teardown. */\n    dispose(): Promise<void>;')
  }
  if (['src/client/index.ts', 'lib/types/client/index.js', 'lib/client.js'].includes(local)) {
    replace('const inspect = new ClientCordisInspectRegistry({', 'const inspectRemote = ctx.remote.dynamicCordisRunner;\n  const inspect = new ClientCordisInspectRegistry({')
    replace('ctx.remote.dynamicCordisRunner.syncInspectManifest(providers)', 'inspectRemote.syncInspectManifest(providers)')
    replace(/provideClientCordisInspect\(ctx, inspect\);?/g, 'provideClientCordisInspect(ctx, inspect);\n  ctx.effect(() => () => inspect.dispose(), "cordis-client-runner: inspect lifetime");')
  }
  return output
}
