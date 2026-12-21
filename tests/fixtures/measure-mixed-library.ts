import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir, cpus, totalmem } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { createDesktopRuntime } from '../../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../../packages/editor/src/host/documents.js'
import { createMixedLibrary } from './mixed-library.js'

const count = Number(process.argv[2]), output = process.argv[3]
if (!output) throw new Error('Usage: node --expose-gc --import tsx/esm tests/fixtures/measure-mixed-library.ts <count> <new-output.json>')
const root = await mkdtemp(join(tmpdir(), 'rove-mixed-measure-'))
const corpus = await createMixedLibrary(root, count)
const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
const operations: Record<string, number> = {}, originals: Record<string, unknown> = {}
const fs = runtime.ctx.fs as unknown as Record<string, (...args: unknown[]) => unknown>
for (const name of ['resolve', 'lstat', 'stat', 'listDir', 'readBytes']) {
  const original = fs[name]!.bind(runtime.ctx.fs); originals[name] = fs[name]
  fs[name] = (...args) => { operations[name] = (operations[name] ?? 0) + 1; return original(...args) }
}
const repository = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root)
const measures: Record<string, unknown>[] = []
const measure = async (name: string, run: () => Promise<void>) => {
  const before = { ...operations }, start = performance.now(); await run()
  measures.push({ name, ms: performance.now() - start, operations: Object.fromEntries(Object.entries(operations).map(([key, value]) => [key, value - (before[key] ?? 0)])) })
}
try {
  globalThis.gc?.(); const beforeMemory = process.memoryUsage()
  await measure('cold-list', async () => { const result = await repository.list(true); assert.equal(result.notes.length, corpus.native); assert.equal(result.markdown?.length, corpus.markdown); assert.deepEqual(result.errors, []) })
  for (let index = 0; index < 5; index++) await measure('warm-search-' + index, async () => {
    const result = await repository.searchLibrary({ text: index % 2 ? '星云记录' : 'needle-observation', limit: 200 })
    assert.equal(result.total, corpus.matches); assert.deepEqual(result.errors, [])
    assert.ok(result.notes.every(note => note.excerpt.includes(index % 2 ? '星云记录' : 'needle-observation')))
  })
  const path = corpus.paths[1]!
  await writeFile(join(root, path), corpus.sources.get(path)! + '\nOutside change token.\n')
  await measure('outside-edit', async () => { const result = await repository.searchLibrary({ text: 'Outside change token' }); assert.equal(result.total, 1); assert.equal(result.notes[0]?.path, path) })
  await writeFile(join(root, path), corpus.sources.get(path)!)
  await measure('concurrent-search', async () => { const results = await Promise.all(Array.from({ length: 4 }, () => repository.searchLibrary({ text: 'needle-observation' }))); for (const result of results) assert.equal(result.total, corpus.matches) })
  globalThis.gc?.(); const afterMemory = process.memoryUsage()
  const inputs: Record<string, string> = {}
  for (const path of ['packages/editor/src/host/library-scan.ts', 'packages/editor/src/host/document-files.ts', 'packages/editor/src/host/library-index.ts', 'packages/editor/src/host/markdown-index.ts', 'packages/editor/src/host/documents.ts', 'packages/editor/src/shared/library-search.ts', 'tests/fixtures/mixed-library.ts', 'tests/fixtures/measure-mixed-library.ts']) inputs[path] = createHash('sha256').update(await readFile(path)).digest('hex')
  await writeFile(output, JSON.stringify({ count, sourceBytes: corpus.sourceBytes, expectedMatches: corpus.matches, hardware: { cpu: cpus()[0]?.model, cores: cpus().length, memory: totalmem() },
    measures, beforeMemory, afterMemory, inputs }, null, 2) + '\n', { flag: 'wx' })
  console.log(JSON.stringify({ count, measures: measures.map(({ name, ms }) => ({ name, ms })), retainedHeap: afterMemory.heapUsed - beforeMemory.heapUsed }))
} finally {
  for (const [name, value] of Object.entries(originals)) fs[name] = value as typeof fs[string]
  await runtime.dispose(); await rm(root, { recursive: true, force: true })
}
