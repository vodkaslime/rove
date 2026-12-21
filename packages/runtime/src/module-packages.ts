import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { createRequire } from 'node:module'
import { create as pack } from 'tar'
import { readModuleSource } from './module-source.js'
import { validateModuleSource } from './module-drafts.js'

export interface ModulePackageOptions {
  name: string
  version: string
  /** First-party bundles may opt into automatic startup across app updates. */
  startup?: 'automatic' | 'review'
}
export interface InstalledModulePackage extends ModulePackageOptions { directory: string }

/** Validate the npm identity written into an exported bundle. */
export function validatePackageOptions(input: ModulePackageOptions) {
  // Same package-name grammar as the original Desktop registry installer.
  if (!input || typeof input.name !== 'string' || input.name.length > 214 || !/^(?:@[a-z0-9][a-z0-9._~-]*\/[a-z0-9][a-z0-9._~-]*|[a-z0-9][a-z0-9._~-]*)$/u.test(input.name)) throw new Error('Enter a lowercase npm package name, optionally scoped, such as @my-team/rove-monitor')
  if (typeof input.version !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(input.version)) throw new Error('Enter an exact package version, such as 1.0.0 or 1.0.0-beta.1')
  if (input.startup !== undefined && input.startup !== 'automatic' && input.startup !== 'review') throw new Error('Choose a valid package startup policy')
  return { name: input.name, version: input.version, startup: input.startup ?? 'review' as const }
}

/** Read only the manifest and declared source halves; do not execute either half. */
export async function readModulePackage(directory: string) {
  const item = await readModuleSource(directory)
  validateModuleSource(item.source, item.clientSource)
  return item
}

/** Create a standard npm archive with an original-runner registration entry. */
export async function exportModulePackage(item: Awaited<ReturnType<typeof readModulePackage>>, options: ModulePackageOptions, destination: string) {
  const identity = validatePackageOptions(options)
  if (typeof destination !== 'string' || !isAbsolute(destination) || !destination.endsWith('.tgz')) throw new Error('Choose an absolute .tgz destination')
  const stage = await mkdtemp(join(dirname(destination), '.rove-export-'))
  try {
    const runtimeVersion = createRequire(import.meta.url)('../package.json').version as string
    const files: Record<string, string> = {
      'module.json': item.manifestText,
      // Keep the module's index.js body separate from the npm Host entry.
      'plugin.js': `import { fileURLToPath } from 'node:url'\nexport const inject = ['modules']\nexport async function apply(ctx) {\n  await ctx.modules.registerPackage({ ...${JSON.stringify(identity)}, directory: fileURLToPath(new URL('.', import.meta.url)) })\n}\n`,
      'cordis.patch.yml': JSON.stringify([{ insert: [{ id: `module-package:${identity.name}`, name: identity.name }] }], null, 2) + '\n',
      'README.md': `# ${identity.name}\n\n${item.manifest.description}\n\nThis Rove module uses the original Harness Host/Client runners. After installing the bundle, open Modules and select Enable. Installation does not run its source.\n\nThe package contains the saved module manifest and its declared source halves. Workspace files, auxiliary files, credentials and unsaved runtime repairs are not included. Review source and service requirements before sharing; workspace-specific paths and external services may need adjustment.\n\nIn a managed Rove installation, open Desktop Plugins → Install from file… and select this archive. Rove keeps its own copy; Replace from file… accepts another archive with the same package name. Installation restarts the workspace and closes terminals, so save temporary plugins first. Development profiles can install the archive with npm or pnpm and compose the package by name through ROVE_PLUGIN_CONFIG. Publishing to npm is optional; a published package can also be installed as ${identity.name}@${identity.version}.\n`,
    }
    if (item.source !== undefined) files['index.js'] = item.source
    if (item.clientSource !== undefined) files['client.js'] = item.clientSource
    files['package.json'] = JSON.stringify({ name: identity.name, version: identity.version, description: item.manifest.description, type: 'module',
      exports: { '.': './plugin.js', './package.json': './package.json' }, files: Object.keys(files),
      peerDependencies: { '@rove/runtime': runtimeVersion }, dsh: { bundle: { patch: './cordis.patch.yml' } },
    }, null, 2) + '\n'
    for (const [name, content] of Object.entries(files)) await writeFile(join(stage, name), content, { flag: 'wx' })
    const archive = join(stage, 'export.tgz')
    await pack({ cwd: stage, file: archive, gzip: true, portable: true, prefix: 'package', mtime: new Date(0) }, Object.keys(files).sort())
    await rename(archive, destination)
    return { ...identity, path: destination, filename: basename(destination), digest: item.digest }
  } finally { await rm(stage, { recursive: true, force: true }) }
}
