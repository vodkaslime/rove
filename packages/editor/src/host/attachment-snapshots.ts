import { attachmentReferences, type AttachmentReferences } from '../shared/attachment-library.js'
import { validateDocument } from '../shared/document.js'
import { markdownAttachmentReferences, markdownAttachmentUse } from '../shared/markdown-resources.js'

/** Parse each preserved snapshot independently. One damaged copy cannot hide
 * readable before/after/captured references from the same operation. Relative
 * resources resolve from the authored document path, not the recovery folder. */
export async function attachmentSnapshot(result: AttachmentReferences, input: {
  path: string; authoredPath: string; kind: 'document' | 'markdown'; source?: 'trash' | 'history'; title?: string; read(): Promise<string>;
}) {
  try {
    const text = await input.read()
    if (input.kind === 'document') {
      const document = validateDocument(JSON.parse(text))
      for (const reference of attachmentReferences(document)) result.references.push({ reference, use: {
        documentId: document.id, title: document.title, path: input.path, source: input.source ?? 'history', blockIds: reference.blockIds, recovery: true,
      } })
    } else for (const reference of markdownAttachmentReferences(input.authoredPath, text)) result.references.push({ reference, use: {
      ...markdownAttachmentUse(input.authoredPath, input.title ?? input.authoredPath, reference, input.source ?? 'history'), path: input.path, recovery: true,
    } })
  } catch (error) { result.errors.push({ path: input.path, message: error instanceof Error ? error.message : String(error) }) }
}
