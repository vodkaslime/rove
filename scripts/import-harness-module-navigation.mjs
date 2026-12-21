/** Project module navigation through the original runner and Settings owners. */
export function adaptModuleNavigation(name, local, source) {
  const replace = (pattern, replacement) => {
    const count = typeof pattern === 'string' ? source.split(pattern).length - 1 : [...source.matchAll(pattern)].length
    if (count !== 1) throw new Error(`Missing module navigation integration in ${name}/${local}: ${pattern} (${count})`)
    source = source.replace(pattern, replacement)
  }
  const declaration = local.endsWith('.d.ts')
  const typed = local.endsWith('.ts') || local.endsWith('.tsx')
  const owner = '{ pluginId: CordisDynamicPluginId; pluginRunId: CordisDynamicPluginRunId; agentId: SessionId } | undefined'
  if (name === '@deepseek-ai/dsh-cordis-client-runner') {
    if (['src/client/runtime.ts', 'lib/types/client/runtime.js', 'lib/types/client/runtime.d.ts', 'lib/client.js'].includes(local)) {
      const method = declaration
        ? `contributionOwner(component: unknown): ${owner};\n    `
        : `contributionOwner(component${typed ? ': unknown' : ''})${typed ? `: ${owner}` : ''} {
    const owner = indexable(component) ? this.owners.get(component) : undefined;
    if (!owner || this.live.get(owner.pluginId)?.pkg.pluginRunId !== owner.pluginRunId) return undefined;
    return { ...owner };
  }
  `
      replace('isLoaded(pluginId', `/** Read original component ownership for the current live activation. Registration liveness belongs to the Slot registry. */\n  ${method}isLoaded(pluginId`)
    }
    if (['src/client/index.ts', 'lib/types/client/index.d.ts'].includes(local)) {
      replace('isLoaded(pluginId', `/** Read original component ownership for the current live activation. Registration liveness belongs to the Slot registry. */\n  contributionOwner(component: unknown): ReturnType<import('./runtime.ts').DynamicCordisPackageRunner['contributionOwner']>;\n  isLoaded(pluginId`)
    }
    if (['src/client/index.ts', 'lib/types/client/index.js', 'lib/client.js'].includes(local)) {
      replace(/isLoaded: (?:\(id\)|id) => runner.isLoaded\(id\)/g,
        'contributionOwner: component => runner.contributionOwner(component),\n    isLoaded: id => runner.isLoaded(id)')
    }
  }
  if (name === '@deepseek-ai/dsh-client-ui-sidebar' && ['src/client/contract/slots.ts', 'lib/types/client/contract/slots.d.ts'].includes(local)) {
    replace('export interface SidebarSettingsOwnerProps {', `export interface SidebarSettingsOwnerProps {
  /** Observe the original Settings shell's section navigation; withdrawn with that shell. */
  onSectionNavigation?: (navigate: ((id: string) => void) | undefined) => void
`)
  }
  if (name === '@deepseek-ai/dsh-client-ui-settings-general') {
    if (['src/client/SettingsRoot.tsx', 'lib/types/client/SettingsRoot.js', 'lib/client.js'].includes(local)) {
      const effect = local === 'lib/client.js' ? '(0, react.useEffect)' : 'useEffect'
      replace(/const dialogRef = useRoveDialogFocus\(true, onClose\);?/g, `$&
  ${effect}(() => {
    const selected = dialogRef.current?.querySelector('nav [aria-current="true"]');
    const rail = selected?.parentElement;
    if (!selected || !rail) return;
    const reveal = () => selected.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    reveal();
    const resize = new ResizeObserver(reveal);
    resize.observe(rail);
    return () => resize.disconnect();
  }, [active]);`)
      replace(/const rows = useSections\(\(?s\)? => s\);?/g, `const rows = useSections(s => s);
  ${effect}(() => {
    let current = true;
    props.onSectionNavigation?.((id${typed ? ': string' : ''}) => {
      if (!current || !rows.some(row => row.id === id)) throw new Error('This settings section is no longer available.');
      openSection(id);
    });
    return () => { current = false; props.onSectionNavigation?.(undefined); };
  }, [props.onSectionNavigation, rows, openSection]);`)
    }
    if (['src/client/index.ts', 'lib/types/client/index.js', 'lib/client.js'].includes(local)) {
      replace(/ctx.slots.entries\(['"]settings.section['"]\)/g, "ctx.slots.entriesOfSlot('settings.section')")
    }
  }
  if (name === '@deepseek-ai/dsh-client-ui-settings-plugins' && ['src/client/index.ts', 'lib/types/client/index.js', 'lib/client.js'].includes(local)) {
    // Dispatch only the current winner for each namespace. The complete
    // ledger may contain shadowed cards with the same key.
    replace(/ctx.slots.entries\(['"]settings.plugin.item['"]\)/g, "ctx.slots.entriesOfSlot('settings.plugin.item')")
  }
  return source
}
