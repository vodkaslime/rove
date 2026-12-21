/** Verify shipped shell integration and license against their source import. */
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const root = new URL('../packages/runtime/config/shell-integration/', import.meta.url)
const manifest = JSON.parse(await readFile(new URL('upstream.json', root), 'utf8'))
for (const { file, sha256 } of manifest.files) {
  const actual = createHash('sha256').update(await readFile(new URL(file, root))).digest('hex')
  if (actual !== sha256) throw new Error(`Imported shell integration changed: ${file}`)
}
console.log(`Verified ${manifest.files.length} shell integration source/license files at ${manifest.revision}`)
