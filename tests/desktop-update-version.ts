import { createRequire } from 'node:module'

const desktop = createRequire(new URL('../apps/desktop/package.json', import.meta.url))
const harness = createRequire(new URL('../vendor/harness-desktop/package.json', import.meta.url))

/** A later release for transport fixtures, independently of the current alpha number. */
export const nextDesktopVersion: string = harness('semver').inc(desktop('./package.json').version, 'prerelease')
