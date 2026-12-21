import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import { captureMarkdownPassage, writeMarkdownComments, type MarkdownComments } from '../src/shared/markdown-comments.js'
import { markdownResourceLink } from '../src/shared/markdown-resources.js'
import { sourceRecoveryAttachments } from '../src/client/attachment-owners.js'
import type { Draft } from '../src/client/controller.js'

test('the actual Host excludes private, recovered and published suggestion media from attachment cleanup', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-suggested-media-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const asset = async (name: string) => repo.importAsset(await runtime.ctx.attachments.saveFile({ data: Buffer.from(name), name }), 'image/svg+xml')
  const before = await asset('before.svg'), after = await asset('after.svg'), unused = await asset('unused.svg')
  const path = 'docs/review.md', text = 'A captured passage.', at = '2026-12-15T12:00:00.000Z'
  const passage = captureMarkdownPassage(text, 0, text.length), threadId = crypto.randomUUID(), commentId = crypto.randomUUID()
  const replacement = markdownResourceLink(path, after.path, after.name, true)
  const draft: Draft = { id: crypto.randomUUID(), path, text, base: text, version: '1', eol: '\n', anchor: 0, head: 0 }
  draft.commentDrafts = { '0': { documentId: draft.id!, slot: 0, passage, replacement, body: [{ id: crypto.randomUUID(), type: 'paragraph', content: [] }] } }
  await mkdir(join(root, 'docs')); await writeFile(join(root, path), text)
  const recovered = sourceRecoveryAttachments(JSON.parse(JSON.stringify(draft)))
  assert.deepEqual(recovered.errors, [])
  const privateCandidates = await repo.previewAttachmentCleanup(recovered, new AbortController().signal)
  assert.ok(!privateCandidates.files.some(file => file.path === after.path))
  assert.ok(privateCandidates.files.some(file => file.path === unused.path))
  const threads: MarkdownComments = { [threadId]: { id: threadId, initialCommentId: commentId, createdAt: at, quote: text, passage,
    comments: { [commentId]: { id: commentId, userId: crypto.randomUUID(), createdAt: at, updatedAt: at, body: [{ id: crypto.randomUUID(), type: 'paragraph', content: [] }],
      suggestion: { passage: { ...passage, text: markdownResourceLink(path, before.path, before.name, true) }, replacement } } } } }
  await writeFile(join(root, path), writeMarkdownComments(text, threads))
  const restarted = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const library = await restarted.attachmentLibrary()
  assert.deepEqual(library.errors, [])
  for (const entry of [before, after]) assert.ok(library.entries.find(item => item.path === entry.path)?.uses.some(use => use.path === path && use.blockIds.some(id => id.startsWith('suggestion:'))))
  const publishedCandidates = await restarted.previewAttachmentCleanup({ references: [], errors: [] }, new AbortController().signal)
  assert.deepEqual(publishedCandidates.files.map(file => file.path), [unused.path])
  threads[threadId]!.comments[commentId]!.suggestion!.decision = { accepted: false, by: crypto.randomUUID(), at }
  await writeFile(join(root, path), writeMarkdownComments(text, threads))
  assert.deepEqual((await restarted.previewAttachmentCleanup({ references: [], errors: [] }, new AbortController().signal)).files.map(file => file.path), [unused.path])
})
