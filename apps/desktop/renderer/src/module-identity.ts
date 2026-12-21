import type { RoveModule } from '@rove/runtime'

/** The one identity boundary shared by workspace slots, module views and tabs. */
type ModuleIdentity = Pick<RoveModule, 'name' | 'packageName' | 'displayName' | 'icon'>

export function canonicalModuleName(module: ModuleIdentity): string {
  return module.packageName !== undefined && module.displayName !== undefined ? module.displayName : module.name
}

export function moduleNameForRegistrant(registrant: string | undefined, modules: readonly ModuleIdentity[]): string | undefined {
  if (registrant === undefined) return undefined
  if (registrant === 'files') return 'files'
  const module = modules.find(module => module.packageName === registrant || module.name === registrant || module.displayName === registrant)
  return module === undefined ? undefined : canonicalModuleName(module)
}

/** A published view can use an arbitrary view key; only a registered module owns a module identity. */
export function moduleNameForView(moduleKey: string, modules: readonly ModuleIdentity[]): string | undefined {
  const module = modules.find(module => module.name === moduleKey || module.displayName === moduleKey || module.packageName === moduleKey)
  return module === undefined ? undefined : canonicalModuleName(module)
}

export function moduleForCanonicalName(name: string | undefined, modules: readonly ModuleIdentity[]): ModuleIdentity | undefined {
  return name === undefined ? undefined : modules.find(module => canonicalModuleName(module) === name)
}
