import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { createRoveRuntime } from '../dist/index.js'

/** Exercise the same bundle composition that the desktop Host boots. */
export function createDesktopRuntime(options: Parameters<typeof createRoveRuntime>[0] = {}) {
  return createRoveRuntime({ ...options,
    // Explicit ownership keeps native connection credentials in the fixture,
    // including tests that only supplied a temporary workspace directory.
    dataHome: options.dataHome ?? (options.rootDir ? join(options.rootDir, '.rove') : undefined),
    composition: {
    installAnchor: fileURLToPath(new URL('../../../apps/desktop/package.json', import.meta.url)),
    bundles: ['@rove/runtime', '@rove/desktop'],
    ...options.composition,
  } })
}
