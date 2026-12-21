/** Reproducible local-file search corpus; no model calls or desktop profile changes. */
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const root = await mkdtemp(join(tmpdir(), 'rove-library-benchmark-'))
const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
try {
  await mkdir(join(root, 'Notes'))
  let bytes = 0
  for (let batch = 0; batch < 100; batch++) await Promise.all(Array.from({ length: 10 }, async (_, index) => {
    const number = batch * 10 + index
    const document: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Note ' + number, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-10T00:00:00Z', tags: [number % 2 ? 'development' : 'writing'], properties: {},
      blocks: Array.from({ length: 20 }, (_, block) => ({ id: 'block-' + block, type: 'paragraph', content: [{ type: 'text', text: ('Useful words for a working document. 中文笔记。 ').repeat(8) + (block === 19 ? ' unique-marker-' + number + '-end' : ''), styles: {} }] })) }
    const content = JSON.stringify(document); bytes += Buffer.byteLength(content)
    await writeFile(join(root, 'Notes', String(number).padStart(4, '0') + '.rove.json'), content)
  }))
  const repository = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root)
  const memoryBefore = process.memoryUsage(), start = performance.now()
  assert.equal((await repository.search({ text: 'unique-marker-999-end' })).total, 1)
  const coldMs = performance.now() - start, warmMs: number[] = []
  for (let index = 0; index < 10; index++) {
    const start = performance.now()
    assert.equal((await repository.search({ text: 'unique-marker-' + index + '-end' })).total, 1)
    warmMs.push(performance.now() - start)
  }
  const memoryAfter = process.memoryUsage()
  const report = { corpus: { notes: 1000, blocksPerNote: 20, bytes }, node: process.version, platform: process.platform,
    coldSearchMs: Math.round(coldMs), warmSearchMs: warmMs.map(value => Math.round(value)), warmMedianMs: Math.round([...warmMs].sort((a, b) => a - b)[5]!),
    heapDeltaBytes: memoryAfter.heapUsed - memoryBefore.heapUsed, rssDeltaBytes: memoryAfter.rss - memoryBefore.rss,
    limits: 'Host search only. No renderer startup, editing, media, IME or collaboration benchmark is implied.' }
  await mkdir('.artifacts', { recursive: true })
  await writeFile('.artifacts/document-library-benchmark.json', JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report, null, 2))
} finally { await runtime.dispose(); await rm(root, { recursive: true, force: true }) }
