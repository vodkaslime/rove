import { createHash } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { DocumentRepository } from '../../packages/editor/src/host/documents.js'
import type { createDesktopRuntime } from '../../packages/runtime/test/desktop-runtime.js'
import { documentLink } from '../../packages/editor/src/shared/document-links.js'
import { clipboardPng } from './document-clipboard-image.js'

export async function prepareRetainedRecovery(repo: DocumentRepository, root: string, runtime: Awaited<ReturnType<typeof createDesktopRuntime>>) {
  const png = clipboardPng(), source = 'Notes/Previous/writing.md'
  await mkdir(join(root, 'Notes/Previous'), { recursive: true })
  await writeFile(join(root, 'Notes/Previous/picture.png'), png)
  await writeFile(join(root, 'Notes/Previous/peer.md'), '# Linked peer\n')
  const text = '\ufeff---\r\nkind: recovered\r\n---\r\n# Historical Markdown\r\n\r\nExact **writing** and ![History image](picture.png).\r\n\r\n[Self](writing.md#historical-markdown) [Peer](peer.md)\r\n'
  const first = await repo.saveSourceFile(source, text, null)
  await repo.saveSourceFile(source, '# More recent writing\n', first.version)
  const sourceKey = (await repo.sourceFileHistory(source)).entries.find(row => row.reason === 'save' && row.excerpt.includes('Historical Markdown'))!.key
  const sourceNamespace = '.rove/documents/file-history/' + createHash('sha256').update(source).digest('hex')
  const ref = await runtime.ctx.attachments.saveFile({ data: png, name: 'history.png' }), asset = await repo.importAsset(ref, 'image/png')
  let native = await repo.create('Initial native')
  native = await repo.save(native.path, { ...native.document, title: 'Historical native', tags: ['history'], properties: { priority: 7 }, blocks: [
    { id: 'historical-heading', type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: 'Historical native body', styles: {} }] },
    { id: 'historical-paragraph', type: 'paragraph', content: [{ type: 'text', text: 'Retained native writing.', styles: { bold: true } }, { type: 'link', href: documentLink({ documentId: native.document.id, blockId: 'historical-heading' }), content: [{ type: 'text', text: 'Self passage', styles: {} }] }] },
    { id: 'historical-image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset.path) + '#image%2Fpng', alt: 'Native history picture', caption: 'Historical caption', previewWidth: 160 } },
    { id: 'opaque-history', type: 'future-module-block', props: { provider: 'retained-fixture', data: { preserved: [1, 'exact', true] } }, content: [] },
  ] }, native.version)
  const snapshot = native
  native = await repo.save(native.path, { ...native.document, title: 'Later native', blocks: [] }, native.version)
  const nativeKey = (await repo.history(native.path)).entries.find(row => row.excerpt.includes('Retained native writing.'))!.key
  const nativeNamespace = '.rove/documents/history/' + native.document.id
  const original = { markdown: await readFile(join(root, sourceNamespace, sourceKey + '.json'), 'utf8'), native: await readFile(join(root, nativeNamespace, nativeKey + '.json'), 'utf8') }
  await rm(join(root, source)); await rm(join(root, native.path))
  return { source, text, sourceNamespace, sourceKey, native: snapshot, nativeNamespace, nativeKey, original, asset: asset.path, png }
}
