/** Project the original Harness catalog into all shipped runner artifacts. */
import { globSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import ts from 'typescript'

/** Rove-owned inputs needed by an independent import, including package identities. */
export function clientCatalogInputs(root) {
  return [...globSync([
    'packages/*/package.json', 'packages/*/src/**/*.ts', 'packages/*/src/**/*.tsx',
    'apps/*/package.json', 'apps/*/src/**/*.ts', 'apps/*/src/**/*.tsx',
    'apps/*/renderer/src/**/*.ts', 'apps/*/renderer/src/**/*.tsx',
  ], { cwd: root })].map(path => path.replaceAll('\\', '/')).sort()
}

export async function clientCatalogOutputs(root) {
  const { collectSlotEntries, renderClientCatalog } = await import(pathToFileURL(join(root, 'vendor/harness-client-catalog/gen-client-catalog.js')).href)
  const entries = collectSlotEntries(root)
  const source = renderClientCatalog(entries)
  const emitted = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText
  const bundlePath = 'harness-cordis-client-runner/lib/client.js'
  const bundle = await readFile(join(root, 'vendor', bundlePath), 'utf8')
  const file = ts.createSourceFile(bundlePath, bundle, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  const arrays = []
  const visit = node => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'CLIENT_SLOT_API'
      && node.initializer && ts.isArrayLiteralExpression(node.initializer)) arrays.push(node.initializer)
    ts.forEachChild(node, visit)
  }
  visit(file)
  if (arrays.length !== 1) throw new Error(`Expected one original Client Slot catalog, found ${arrays.length}`)
  const array = arrays[0]
  return { entries, files: new Map([
    ['harness-cordis-client-runner/src/client/slot-catalog.ts', source],
    ['harness-cordis-client-runner/lib/types/client/slot-catalog.js', emitted],
    [bundlePath, bundle.slice(0, array.getStart(file)) + JSON.stringify(entries, null, 2) + bundle.slice(array.end)],
  ]) }
}

export async function checkClientCatalog(root) {
  const result = await clientCatalogOutputs(root)
  for (const [path, content] of result.files) {
    if (await readFile(join(root, 'vendor', path), 'utf8') !== content) {
      throw new Error(`Stale Client Slot catalog: ${path}; run pnpm generate:slots`)
    }
  }
  return result.entries.length
}

export async function writeClientCatalog(root, hashes, result) {
  for (const [path, content] of result.files) {
    if (!hashes[path]) throw new Error(`Missing original import record: ${path}`)
    await writeFile(join(root, 'vendor', path), content)
    hashes[path] = { ...hashes[path], imported: createHash('sha256').update(content).digest('hex') }
  }
}
