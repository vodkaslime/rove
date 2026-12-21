/** Seed pnpm's package resolution from the checkout's verified dependency graph. */
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'

// Use the YAML dependency already owned by the imported application tooling.
const { load, dump } = createRequire(new URL('../vendor/harness-app-boot/package.json', import.meta.url))('js-yaml')

/** Keep registry snapshots while pnpm resolves new tarball and workspace entries. */
export async function seedDependencyLock(directory, { overrides }) {
  const locked = load(await readFile(new URL('../pnpm-lock.yaml', import.meta.url), 'utf8'))
  // The receiving project owns its importer paths and local package overrides.
  // pnpm keeps compatible locked registry versions and writes its final graph.
  locked.importers = {}
  locked.overrides = overrides
  await writeFile(join(directory, 'pnpm-lock.yaml'), dump(locked, { lineWidth: -1 }))
}
