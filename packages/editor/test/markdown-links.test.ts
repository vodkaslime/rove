import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, rm, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { documentLink, documentReferences, parseDocumentLink } from '../src/shared/document-links.js'
import { libraryFileId, markdownSummary } from '../src/shared/markdown-library.js'
import { libraryReference, markdownAnchor, markdownLinkText, markdownReferences, resolveLibraryReference } from '../src/shared/markdown-links.js'
import { DocumentRepository } from '../src/host/documents.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
import { allowedDocumentHref } from '../src/client/document-link-policy.js'
import { languageName } from '../src/client/languages.js'
import { openLibraryDocument, openLibraryLink } from '../src/client/library-navigation.js'
import type { DocumentSession } from '../src/client/documents.js'

test('Markdown references preserve exact offsets and exclude metadata, code, HTML, ordinary images and escaped wiki syntax', () => {
  const source = '\ufeff---\r\nlink: [[metadata]]\r\n---\n# Heading\n[ordinary](other.md#section) and [[Other#Heading|label]]\r\n[reference][target]\n\n[target]: ./other.md "title"\n\n`[[inline]]`\n\n```md\n[[fenced]]\n```\n\n<div>[[html]]</div>\n\n![image](image.png) ![[embedded]] \\[[escaped]]\n'
  const refs = markdownReferences(source)
  assert.deepEqual(refs.map(ref => [ref.href, ref.wiki]), [['other.md#section', false], ['Other#Heading', true], ['./other.md', false], ['embedded', true]])
  assert.equal(refs.at(-1)!.embed, true)
  for (const ref of refs) assert.equal(source.slice(ref.from, ref.to), ref.sourceText)
  assert.match(refs[0]!.excerpt, /ordinary/)
  assert.equal(markdownAnchor(source, 'heading'), source.indexOf('# Heading'))
  assert.equal(markdownAnchor('# 中文 **标题**\n\n# 中文 标题\n\nParagraph ^block-id\n', '中文-标题-1'), 13)
  assert.equal(markdownAnchor('paragraph ^block\n', '^block'), 0)
  assert.equal(markdownAnchor('```md\n# Hidden\n```\n', 'hidden'), undefined)
  assert.equal(languageName('notes.MARKDOWN', 'auto'), 'markdown')
})

test('Wiki aliases containing emphasis share exact authoring and navigation ranges', () => {
  const source = '[[Note|**bold alias**]] and [[Other|_italic_]] `[[hidden]]` [link](target.md)\n'
  assert.deepEqual(markdownReferences(source).map(link => [link.href, link.sourceText]), [['Note', '[[Note|**bold alias**]]'], ['Other', '[[Other|_italic_]]'], ['target.md', '[link](target.md)']])
  assert.deepEqual(markdownReferences('![alt [[hidden]]](image.png) and [nested [[hidden]]](target.md)').map(link => link.href), ['target.md'])
})

test('mixed link identities, relative paths and ambiguous aliases never silently redirect or escape the workspace', () => {
  const one = markdownSummary('docs/中文 # %.md', '# Shared title'), two = markdownSummary('other/name.md', '# Another')
  const href = documentLink({ documentId: one.id, blockId: '中文 Heading' })
  assert.deepEqual(parseDocumentLink(href), { documentId: one.id, blockId: '中文 Heading' }); assert.equal(allowedDocumentHref(href), true)
  for (const bad of ['rove-file:..%2Foutside.md', 'rove-file:%2Fabsolute.md', 'rove-file:docs/unencoded.md', 'rove-file:docs%5Cescape.md', 'rove-file:%ff']) assert.equal(parseDocumentLink(bad), undefined)
  const generated = markdownLinkText('docs/source.md', one), link = markdownReferences(generated)[0]!
  assert.equal(resolveLibraryReference({ from: 'docs/source.md', href: link.href }, [one]).documentId, one.id)
  assert.equal(resolveLibraryReference({ from: './docs/old/../source.md', href: link.href }, [one]).documentId, one.id)
  assert.equal(markdownLinkText('./docs/source.md', one), generated)
  assert.equal(resolveLibraryReference({ from: 'docs/source.md', href: 'other/name', wiki: true }, [one, two]).documentId, two.id)
  assert.equal(resolveLibraryReference({ from: 'docs/source.md', href: 'Shared title', wiki: true }, [one, two]).documentId, one.id)
  assert.throws(() => resolveLibraryReference({ from: 'source.md', href: 'Shared title', wiki: true }, [one, { ...two, title: one.title }]), /ambiguous/)
  for (const invalid of ['../../escape.md', '%2e%2e/%2e%2e/escape.md', '/etc/passwd', 'javascript:alert(1)', 'https://example.com/a.md', 'folder%5Cbad.md']) assert.equal(libraryReference({ from: 'docs/source.md', href: invalid }, [one]), undefined)
  assert.equal(libraryReference({ from: 'docs/source.md', href: 'missing.md' }, [])?.documentId, libraryFileId('docs/missing.md'))
  assert.deepEqual(libraryReference({ from: one.path, href: '#heading' }, [one]), { documentId: one.id, blockId: 'heading' })
})

test('saved Markdown and native links share previews and paginated backlinks without rewriting either format', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-links-')), outside = await mkdtemp(join(tmpdir(), 'rove-markdown-links-outside-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }); await rm(outside, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root)
  let native = await repo.create('Native target')
  await mkdir(join(root, 'docs'))
  const target = markdownSummary('docs/target.md', '# Target\n\n## Deep heading\n'), url = documentLink({ documentId: target.id })
  native = await repo.save(native.path, { ...native.document, blocks: [{ id: 'link', type: 'paragraph', content: [{ type: 'link', href: url, content: [{ type: 'text', text: 'Markdown target', styles: {} }] }] }] }, native.version)
  const source = '\ufeff# Source\r\n[standard](target.md#deep-heading)\n\n[[Target|wiki label]]\r\n\n[native](' + documentLink({ documentId: native.document.id }) + ')\n'
  await writeFile(join(root, target.path), '# Target\n\n## Deep heading\n'); await writeFile(join(root, 'docs/source.md'), source)
  const bytes = await readFile(join(root, native.path))
  assert.deepEqual((await repo.searchLibrary({ text: 'Native', match: 'title' })).notes.map(note => note.id), [native.document.id])
  assert.equal((await repo.searchLibrary({ text: 'docs/source', match: 'title' })).notes[0]!.id, libraryFileId('docs/source.md'))
  assert.equal((await repo.resolveLibraryLink({ from: 'docs/source.md', href: 'target.md#deep-heading' })).blockId, 'deep-heading')
  assert.equal((await repo.resolveLibraryLink({ from: 'docs/source.md', href: 'Target', wiki: true })).summary.path, target.path)
  let backlinks = await repo.backlinks(target.id, 0, 2)
  assert.equal(backlinks.total, 3, JSON.stringify(backlinks)); assert.equal(backlinks.references.length, 2)
  assert.equal((await repo.backlinks(target.id, 2, 2)).references.length, 1)
  const sources = (await repo.backlinks(target.id)).references.filter(ref => ref.source.path === 'docs/source.md')
  assert.equal(sources.length, 2)
  for (const ref of sources) assert.equal(source.slice(ref.sourceOffset!, ref.sourceOffset! + ref.sourceText!.length), ref.sourceText)
  assert.equal((await repo.backlinks(native.document.id)).references[0]!.source.id, libraryFileId('docs/source.md'))
  assert.equal(documentReferences(native.document.blocks)[0]!.documentId, target.id)
  assert.equal(await readFile(join(root, 'docs/source.md'), 'utf8'), source); assert.deepEqual(await readFile(join(root, native.path)), bytes)
  await writeFile(join(root, 'docs/source.md'), '# Changed outside\n[native](' + documentLink({ documentId: native.document.id }) + ')\n')
  assert.equal((await repo.backlinks(target.id)).total, 1)
  await writeFile(join(root, target.path), '# New title\nnew preview\n')
  assert.equal((await repo.resolveLibraryLink({ from: 'docs/source.md', href: 'target.md' })).summary.title, 'New title')
  await rm(join(root, target.path))
  assert.equal((await repo.backlinks(target.id)).total, 1, 'broken canonical links remain discoverable')
  await assert.rejects(repo.resolveLibraryLink({ from: 'docs/source.md', href: 'target.md' }), /unavailable/)
  await writeFile(join(outside, 'escape.md'), '# Escape')
  await symlink(join(outside, 'escape.md'), join(root, 'escape.md'))
  await assert.rejects(repo.resolveLibraryLink({ from: 'docs/source.md', href: '../escape.md' }), /unavailable/)
  await assert.rejects(repo.backlinks(target.id, -1), /links page/)
})

test('malformed link requests are rejected before filesystem traversal', async () => {
  const repo = new DocumentRepository({} as never, {} as never, '/workspace')
  await assert.rejects(repo.resolveLibraryLink({ from: '../outside.md', href: 'target.md' }), /Invalid document link/)
  await assert.rejects(repo.resolveLibraryLink({ from: 'source.md', href: '\u0000' }), /Invalid document link/)
  await assert.rejects(repo.backlinks('file:..%2Fescape.md'), /Invalid document link/)
  await assert.rejects(repo.searchLibrary({ match: 'invalid' as never }), /Invalid document search filter/)
})

test('source link navigation rejects stale resolutions and passage jumps preserve source and undo', async t => {
  const info: EditorInfo = { name: crypto.randomUUID(), workspaceId: 'links', root: '/workspace', maxBytes: 1048576, settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: false, tabSize: 2 } } }
  let release: (() => void) | undefined
  let saved = ''
  const raw = '\ufeff# Source\r\n[go](target.md)\n\n## 中文标题\r\n', target = markdownSummary('target.md', '# Target')
  const controller = new EditorController(info, (async (method, args) => {
    if (method === 'open') return { path: 'source.md', text: raw, version: 'v1' }
    if (method === 'library.previewLink') { await new Promise<void>(resolve => { release = resolve }); return { kind: 'existing', target: { documentId: target.id, summary: target } } }
    if (method === 'save') { saved = args!.text as string; return { version: 'v2' } }
    throw new Error(method)
  }) as Request, () => {})
  t.after(() => controller.dispose())
  await controller.open('source.md')
  let opened = 0
  const detach = controller.navigateLinks(async () => { opened++ })
  const original = controller.getSnapshot(), opening = controller.followMarkdownLink(12)
  controller.applyEdit({ instanceId: original.instanceId, documentId: original.documentId, revision: original.revision, from: 0, to: 0, text: 'draft\n' })
  release!(); await opening; assert.equal(opened, 0); assert.match(controller.getSnapshot().error, /changed/)
  controller.undo(); assert.equal(controller.getSnapshot().text, raw.replace(/\r\n/g, '\n'))
  const link = markdownReferences(raw)[0]!
  controller.revealMarkdown(undefined, { offset: link.from, text: link.sourceText })
  assert.equal(controller.getSnapshot().text, raw.replace(/\r\n/g, '\n')); assert.equal(controller.getSnapshot().canUndo, false)
  controller.revealMarkdown('中文标题'); assert.equal(controller.getSnapshot().line, 4)
  assert.throws(() => controller.revealMarkdown('missing'), /no longer exists/)
  await controller.save(); assert.equal(saved, raw)
  const second = controller.followMarkdownLink(12); release!(); await second; assert.equal(opened, 1)
  detach()
})

test('a pending mixed link open rejects competing navigation, stale typing and mismatched destinations', async t => {
  const info: EditorInfo = { name: crypto.randomUUID(), workspaceId: 'links', root: '/workspace', maxBytes: 1048576, settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: false, tabSize: 2 } } }
  const controller = new EditorController(info, (async (method, args) => {
    if (method === 'open') return { path: args!.path, text: '# ' + args!.path, version: 'v1' }
    throw new Error(method)
  }) as Request, () => {})
  t.after(() => controller.dispose())
  const target = markdownSummary('target.md', '# Target')
  let release: (() => void) | undefined, summary = target, visited = ''
  const notes = {
    getSnapshot: () => ({ loading: false, sourceSlots: [] }),
    resolveLibraryLink: async () => { await new Promise<void>(resolve => { release = resolve }); return { documentId: target.id, summary } },
    visitFile: (path: string) => { visited = path },
    showSource: (slot: number) => slot,
  } as unknown as DocumentSession
  await controller.open('source.md')
  const opening = openLibraryLink(notes, controller, { documentId: target.id }, 0)
  await assert.rejects(openLibraryDocument(notes, controller, 'another.md'), /Wait for the current document operation/)
  const state = controller.getSnapshot()
  controller.applyEdit({ instanceId: state.instanceId, documentId: state.documentId, revision: state.revision, from: 0, to: 0, text: 'retained draft\n' })
  release!(); await assert.rejects(opening, /changed/)
  assert.equal(controller.getSnapshot().path, 'source.md'); assert.match(controller.getSnapshot().text, /retained draft/); assert.equal(visited, '')
  summary = { ...target, path: 'different.md' }
  const mismatched = openLibraryLink(notes, controller, { documentId: target.id }, 0)
  release!(); await assert.rejects(mismatched, /changed while opening/)
  summary = target
  const valid = openLibraryLink(notes, controller, { documentId: target.id }, 0)
  release!(); assert.equal((await valid).mode, 'source'); assert.equal(visited, 'target.md')
  await controller.open('source.md'); assert.match(controller.getSnapshot().text, /retained draft/)
})
