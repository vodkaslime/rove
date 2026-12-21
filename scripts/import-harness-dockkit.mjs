import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const UPSTREAM_DOCKKIT = '@deepseek-ai/dsh-client-ui-dockkit'
export const ROVE_DOCKKIT = '@rove/dockkit'

const marker = '/* Rove-owned tab presentation.'

/** Apply Rove's tab language after the upstream stylesheet. */
export function adaptDockkitStylesheet(source, styles) {
  const at = source.indexOf(marker)
  const base = at >= 0 ? source.slice(0, at).trimEnd() : source.trimEnd()
  return `${base}\n\n${styles.trim()}\n`
}

/** Materialize the owned package from the pinned vendor snapshot. */
export async function syncRoveDockkitPackage(root, vendorDirectory) {
  const packageDirectory = join(root, 'packages/dockkit')
  await mkdir(packageDirectory, { recursive: true })
  for (const directory of ['src', 'lib']) {
    await cp(join(vendorDirectory, directory), join(packageDirectory, directory), { recursive: true, force: true })
  }
  await cp(join(vendorDirectory, 'LICENSE'), join(packageDirectory, 'LICENSE'), { force: true })

  const styles = await readFile(join(root, 'scripts/rove-dockkit-tabs.css'), 'utf8')
  for (const relative of ['src/components/dockkit.module.css', 'lib/components/dockkit.module.css']) {
    const path = join(packageDirectory, relative)
    await writeFile(path, adaptDockkitStylesheet(await readFile(path, 'utf8'), styles))
  }

  const manifest = JSON.parse(await readFile(join(vendorDirectory, 'package.json'), 'utf8'))
  manifest.name = ROVE_DOCKKIT
  manifest.private = true
  manifest.files = [
    'lib/index.js',
    'lib/**/*.css',
    'lib/types/**/*.d.ts',
    'README.md',
    'LICENSE',
  ]
  manifest.scripts = { build: 'tsc -p tsconfig.json && pnpm exec tsdown -c tsdown.config.mjs' }
  manifest.devDependencies = {
    ...(manifest.devDependencies ?? {}),
    '@types/react': '^19.1.0',
    '@types/react-dom': '^19.1.0',
    tsdown: '^0.22.2',
  }
  await writeFile(join(packageDirectory, 'package.json'), JSON.stringify(manifest, null, 2) + '\n')
}
