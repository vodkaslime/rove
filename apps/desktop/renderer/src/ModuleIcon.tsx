import { Icon, type WorkbenchIcon } from './WorkbenchControls.js'

/**
 * The host owns this small semantic vocabulary. Modules only declare a safe id
 * in their manifest, so a module can travel between workspaces without
 * shipping arbitrary markup, remote images, or a dependency on host styling.
 */
const aliases: Record<string, WorkbenchIcon> = {
  terminal: 'terminal',
  files: 'folder',
  folder: 'folder',
  workspace: 'workspace',
  'workspace-inspector': 'workspace',
  module: 'module',
  editor: 'editor',
  'text-editor': 'editor',
  note: 'note',
  memo: 'note',
  memos: 'note',
  activity: 'activity',
  metrics: 'activity',
  kitty: 'kitty',
  'kitty-mode': 'kitty',
  quake: 'quake',
  'party-popper': 'party-popper',
  media: 'media',
  'media-player': 'media',
  mail: 'mail',
  guitar: 'guitar',
  snake: 'snake',
  'snake-game': 'snake',
}

const packageAliases: Record<string, WorkbenchIcon> = {
  '@rove/editor': 'editor',
  '@rove/kitty-mode': 'kitty',
  '@rove/quake': 'quake',
  '@rove/party-popper': 'party-popper',
  '@rove/memo': 'note',
  '@rove/media': 'media',
  '@rove/mail': 'mail',
}

export function moduleIconName(icon?: string, name?: string, packageName?: string): WorkbenchIcon {
  if (icon !== undefined) return aliases[icon] ?? 'module'
  return (packageName && packageAliases[packageName]) || (name && aliases[name]) || 'module'
}

export function ModuleIcon({ icon, name, packageName, className = '' }: {
  icon?: string
  name?: string
  packageName?: string
  className?: string
}) {
  const resolved = moduleIconName(icon, name, packageName)
  return <span className={`module-icon ${className}`.trim()} data-module-icon={resolved} aria-hidden="true"><Icon name={resolved} /></span>
}
