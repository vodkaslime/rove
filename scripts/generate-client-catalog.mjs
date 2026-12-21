/** Generate or verify Rove Slot contracts with the original Harness tooling. */
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { checkClientCatalog, clientCatalogOutputs, writeClientCatalog } from './harness-client-catalog.mjs'

const root = resolve(import.meta.dirname, '..')
if (process.argv.includes('--check')) {
  console.log(`Verified ${await checkClientCatalog(root)} Client Slot contracts`)
} else {
  const path = resolve(root, 'vendor/harness-import.json')
  const manifest = JSON.parse(await readFile(path, 'utf8'))
  const result = await clientCatalogOutputs(root)
  await writeClientCatalog(root, manifest.files, result)
  await writeFile(path, JSON.stringify(manifest, null, 2) + '\n')
  console.log(`Generated ${result.entries.length} Client Slot contracts`)
}
