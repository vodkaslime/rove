import { readFileSync } from 'node:fs'

export type ModuleTemplate = 'note' | 'system-metrics' | 'terminal-presets' | 'output-filter' | 'output-inspector' | 'text-editor' | 'editor-preferences' | 'terminal-to-editor'
export const MODULE_TEMPLATES: readonly ModuleTemplate[] = ['note', 'system-metrics', 'terminal-presets', 'output-filter', 'output-inspector', 'text-editor', 'editor-preferences', 'terminal-to-editor']
const interactiveTemplates: readonly ModuleTemplate[] = ['terminal-presets', 'output-filter', 'output-inspector', 'text-editor', 'editor-preferences', 'terminal-to-editor']
function isModuleTemplate(value: unknown): value is ModuleTemplate { return typeof value === 'string' && MODULE_TEMPLATES.includes(value as ModuleTemplate) }

export interface ModuleManifest {
  schemaVersion: 1 | 2
  name: string
  version: string
  description: string
  entry?: 'index.js'
  clientEntry?: 'client.js'
  /** Module source is installed in Rove's application-global catalog. */
  scope: 'global'
  source: 'local' | 'generated'
  capabilities: string[]
  template?: ModuleTemplate
  /** Semantic icon id rendered by the host. This is metadata, never executable UI. */
  icon?: string
}

export interface CreateModuleInput {
  name: string
  description: string
  template?: ModuleTemplate
  /** Optional semantic icon override. Templates provide a sensible icon when omitted. */
  icon?: string
}

export interface ParsedCreateModuleInput extends Omit<CreateModuleInput, 'template'> {
  template: ModuleTemplate
}

export function assertModuleName(name: unknown): asserts name is string {
  if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9-]{1,48}$/.test(name) || name === 'workspace-inspector') {
    throw new Error('Use a unique module name of 2–49 lowercase letters, numbers, or hyphens. workspace-inspector is reserved.')
  }
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected an object')
  return value as Record<string, unknown>
}

export function parseModuleIcon(value: unknown): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,31}$/.test(value)) {
    throw new Error('Module icon must be a short lowercase semantic id (letters, numbers, dots, underscores, or hyphens)')
  }
  return value
}

function templateIcon(template: ModuleTemplate): string {
  switch (template) {
    case 'system-metrics': return 'activity'
    case 'terminal-presets':
    case 'output-filter':
    case 'output-inspector':
    case 'terminal-to-editor': return 'terminal'
    case 'text-editor':
    case 'editor-preferences': return 'editor'
    case 'note': return 'note'
  }
}

export function parseCreateModule(value: unknown): ParsedCreateModuleInput {
  const input = record(value)
  assertModuleName(input.name)
  if (typeof input.description !== 'string' || !input.description.trim() || input.description.length > 2000) {
    throw new Error('Module description must contain 1–2000 characters')
  }
  if (input.template !== undefined && !isModuleTemplate(input.template)) {
    throw new Error(`Supported templates: ${MODULE_TEMPLATES.join(', ')}`)
  }
  const icon = parseModuleIcon(input.icon)
  if (Object.keys(input).some(key => !['name', 'description', 'template', 'icon'].includes(key))) {
    throw new Error('Only name, description, template, and icon are accepted; arbitrary generated source must use module_propose for review')
  }
  return { name: input.name, description: input.description.trim(), template: input.template ?? 'note', icon }
}

export function parseManifest(value: unknown, directoryName: string): ModuleManifest {
  const input = record(value)
  assertModuleName(input.name)
  if (input.name !== directoryName) throw new Error('Manifest name must match its directory')
  // Accept the old workspace value while reading existing modules; all new
  // manifests are normalized to the application-global scope.
  if (input.scope !== 'workspace' && input.scope !== 'global') throw new Error('Expected global module scope')
  if (input.schemaVersion === 1) {
    if (input.entry !== 'index.js' || input.clientEntry !== undefined) throw new Error('Schema version 1 requires Host entry index.js; Client source requires version 2')
  } else if (input.schemaVersion === 2) {
    if ((input.entry !== undefined && input.entry !== 'index.js') || input.clientEntry !== 'client.js') throw new Error('Schema version 2 requires clientEntry client.js and optional Host entry index.js')
    if (input.template !== undefined && !interactiveTemplates.includes(input.template as ModuleTemplate)) throw new Error('Client modules require a matching interactive template')
  } else throw new Error('Expected module schemaVersion 1 or 2')
  if (typeof input.version !== 'string' || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(input.version)) throw new Error('Invalid module version')
  if (typeof input.description !== 'string' || !input.description.trim() || input.description.length > 2000) throw new Error('Invalid module description')
  if (input.source !== 'local' && input.source !== 'generated') throw new Error('Invalid module provenance')
  if (!Array.isArray(input.capabilities) || input.capabilities.some(cap => typeof cap !== 'string')) throw new Error('Invalid capability descriptions')
  if (input.template !== undefined && !isModuleTemplate(input.template)) throw new Error('Unknown template')
  const icon = parseModuleIcon(input.icon)
  if (input.schemaVersion === 1 && interactiveTemplates.includes(input.template as ModuleTemplate)) throw new Error('Interactive templates require Host and Client source')
  return {
    schemaVersion: input.schemaVersion, name: input.name, version: input.version, description: input.description,
    ...(input.entry === undefined ? {} : { entry: 'index.js' }),
    ...(input.clientEntry === undefined ? {} : { clientEntry: 'client.js' }),
    scope: 'global', source: input.source,
    capabilities: input.capabilities as string[], template: input.template, icon,
  }
}

export function templateManifest(value: unknown, source: 'local' | 'generated'): ModuleManifest {
  const input = parseCreateModule(value)
  const icon = input.icon ?? templateIcon(input.template)
  if (interactiveTemplates.includes(input.template)) return {
    schemaVersion: 2, name: input.name, version: '0.1.0', description: input.description,
    entry: 'index.js', clientEntry: 'client.js', scope: 'global', source, template: input.template,
    capabilities: input.template === 'text-editor' ? ['file.read', 'file.write', 'settings.read', 'settings.write', 'view.publish', 'editor.provide']
      : input.template === 'editor-preferences' ? ['settings.read', 'settings.write', 'editor.consume', 'view.publish']
      : input.template === 'terminal-to-editor' ? ['terminal.read', 'editor.consume', 'editor.edit', 'view.publish']
      : input.template === 'terminal-presets' ? ['settings.read', 'settings.write', 'view.publish']
      : input.template === 'output-filter' ? ['settings.read', 'settings.write', 'service.provide', 'view.publish']
        : ['terminal.read', 'service.consume', 'view.publish'], icon,
  }
  return {
    schemaVersion: 1, name: input.name, version: '0.1.0', description: input.description,
    entry: 'index.js', scope: 'global', source, template: input.template,
    capabilities: input.template === 'system-metrics' ? ['view.publish', 'system.metrics', 'timer'] : ['view.publish'], icon,
  }
}

// Source comes from application-owned templates. Model text is always encoded as data.
export function templateSource(manifest: ModuleManifest): string {
  if (manifest.template && interactiveTemplates.includes(manifest.template)) return interactiveSource(manifest, 'host')
  const name = JSON.stringify(manifest.name)
  const description = JSON.stringify(manifest.description)
  if (manifest.template === 'system-metrics') return `return {
  inject: ['moduleViews', 'system', 'timer'],
  async apply(ctx) {
    const update = async () => {
      const metrics = await ctx.system.metrics();
      ctx.moduleViews.publish({
        module: ${name}, title: ${name}, text: ${description},
        values: {
          'Memory used (GiB)': ((metrics.totalMemory - metrics.freeMemory) / 1024 ** 3).toFixed(2),
          'Memory total (GiB)': (metrics.totalMemory / 1024 ** 3).toFixed(2),
          'Load average (1m)': metrics.loadAverage[0].toFixed(2),
          'Uptime (seconds)': Math.floor(metrics.uptime).toString(),
        },
      });
    };
    await update();
    ctx.effect(() => {
      return ctx.interval(() => { void update().catch(error => console.error(error)); }, 1000);
    });
  },
}
`
  return `return {
  inject: ['moduleViews'],
  apply(ctx) {
    ctx.effect(() => {
      ctx.moduleViews.publish({ module: ${name}, title: ${name}, text: ${description}, values: {} })
      return () => ctx.moduleViews.remove(${name})
    })
  },
}
`
}

/** The same reviewed source format used by generated and imported modules. */
function interactiveSource(manifest: ModuleManifest, half: 'host' | 'client'): string {
  if (!manifest.template || !interactiveTemplates.includes(manifest.template)) throw new Error('Unknown interactive template')
  return `const moduleName = ${JSON.stringify(manifest.name)};\n` + readFileSync(new URL(`../config/modules/${manifest.template}/${half}.js`, import.meta.url), 'utf8')
}

export function templateClientSource(manifest: ModuleManifest): string | undefined {
  return manifest.template && interactiveTemplates.includes(manifest.template) ? interactiveSource(manifest, 'client') : undefined
}
