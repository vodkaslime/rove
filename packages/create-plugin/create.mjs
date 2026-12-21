import { cp, mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { runPnpm } from './pnpm.mjs'
import { verifyTemplate } from './sdk.mjs'

/** Refuse existing paths and retain the new project if dependency installation fails. */
export async function createPluginWorkspace(distribution, destination, { install = true, offline = false, signal } = {}) {
  const release = await verifyTemplate(distribution)
  signal?.throwIfAborted()
  const root = resolve(destination)
  try { await mkdir(root) }
  catch (error) {
    if (error.code === 'EEXIST') throw new Error(`Destination already exists: ${root}. Choose a new directory.`)
    throw error
  }
  try {
    await cp(join(distribution, 'template'), root, { recursive: true })
    await writeFile(join(root, '.gitignore'), 'node_modules/\n**/lib/\n*.tsbuildinfo\n')
    signal?.throwIfAborted()
    if (install) await runPnpm(['install', '--ignore-scripts', '--frozen-lockfile', ...(offline ? ['--offline'] : [])], root, { signal })
  } catch (error) {
    throw new Error(`${error.message}\nWorkspace retained at ${root}. After resolving the problem, run pnpm install --ignore-scripts --frozen-lockfile there.`, { cause: error })
  }
  console.log(`Created plugin workspace at ${root}\nSDK: Rove ${release.roveVersion}, Harness ${release.harnessRevision.slice(0, 7)}.\n${install ? 'Run pnpm build in the new directory.' : 'Run pnpm install --ignore-scripts --frozen-lockfile, then pnpm build in the new directory.'}\nSee its README.md for development and export instructions.`)
  return root
}
