import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(resolve(root, 'packages/editor/package.json'))
const workspace = readFileSync(resolve(root, 'pnpm-workspace.yaml'), 'utf8').split('patchedDependencies:\n')[1]
if (!workspace) throw new Error('The maintained dependency patch list is missing.')
const patches = [...workspace.matchAll(/^  ['"]?(.+?)['"]?: (patches\/[^\r\n]+\.patch)$/gm)]
if (!patches.length) throw new Error('The maintained dependency patch list is empty.')
for (const [, identity, relative] of patches) {
  const split = identity.lastIndexOf('@'), name = identity.slice(0, split), version = identity.slice(split + 1)
  let directory = dirname(require.resolve(name)), manifest
  for (;;) {
    const path = resolve(directory, 'package.json')
    if (existsSync(path)) {
      const value = JSON.parse(readFileSync(path, 'utf8'))
      if (value.name === name) { manifest = value; break }
    }
    const parent = dirname(directory)
    if (parent === directory) throw new Error(`Cannot locate the installed ${name} package.`)
    directory = parent
  }
  if (manifest.version !== version) throw new Error(`${name} is ${manifest.version}; the tracked patch requires ${version}.`)
  const scratch = mkdtempSync(resolve(tmpdir(), 'rove-editor-patch-'))
  try {
    const patch = resolve(root, relative), text = readFileSync(patch, 'utf8')
    for (const section of text.split(/^diff --git /m).slice(1)) {
      const file = section.match(/^\+\+\+ b\/(.+)$/m)?.[1]
      if (!file) continue
      let content = readFileSync(resolve(directory, file), 'utf8')
      // pnpm can retain the upstream terminal-newline convention. Normalize only
      // that terminator in a scratch copy; every actual patch line must match.
      const lines = section.split('\n')
      const noNewline = lines.some((line, index) => line === '\\ No newline at end of file' && /^[+ ]/.test(lines[index - 1] ?? ''))
      if (noNewline && content.endsWith('\n')) content = content.slice(0, -1)
      else if (!noNewline && !content.endsWith('\n')) content += '\n'
      const destination = resolve(scratch, file)
      mkdirSync(dirname(destination), { recursive: true }); writeFileSync(destination, content)
    }
    const result = spawnSync('git', ['apply', '--check', '--reverse', patch], { cwd: scratch, encoding: 'utf8' })
    if (result.status !== 0) throw new Error(`Installed ${identity} does not match ${relative}. Reinstall dependencies before building.\n${result.error?.message ?? result.stderr}`)
  } finally { rmSync(scratch, { recursive: true, force: true }) }
}
console.log(`Verified ${patches.length} installed editor dependency patches against their tracked changes.`)
