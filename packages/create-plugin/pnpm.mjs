import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

/** Use the release's own package manager, independently of the invoking shell. */
export async function runPnpm(args, cwd, { signal } = {}) {
  signal?.throwIfAborted()
  const root = dirname(createRequire(import.meta.url).resolve('pnpm'))
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(root, manifest.bin.pnpm),
      '--config.manage-package-manager-versions=false', '--config.package-manager-strict=false', ...args,
    ], { cwd, signal, stdio: 'inherit' })
    let failure
    child.once('error', error => { failure = error })
    child.once('close', (code, killed) => {
      if (failure) reject(failure)
      else if (code === 0) resolve()
      else reject(new Error(`pnpm ${args[0]} failed (${code ?? killed})`))
    })
  })
}
