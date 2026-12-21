/** Check that imported provider sources and runtime artifacts still match the recorded port. */
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
const root = resolve(import.meta.dirname, '../vendor')
const manifest = JSON.parse(await readFile(`${root}/harness-import.json`, 'utf8'))
for (const [path, expected] of Object.entries(manifest.files)) {
  const actual = createHash('sha256').update(await readFile(`${root}/${path}`)).digest('hex')
  if (actual !== expected.imported) throw new Error(`Imported Harness file differs: ${path}; review and record the upstream adaptation`)
}
console.log(`Verified ${Object.keys(manifest.files).length} Harness source and artifact files at ${manifest.revision}`)
