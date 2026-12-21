import { MAX_TRANSFER_BYTES } from '../shared/document-portability.js'
import type { DocumentSession } from './documents.js'

/** One clipboard gesture shares repeated URLs and prepares them in source order.
 * Downloads and their cancellation remain owned by the existing Web scope;
 * publication, recovery and history remain owned by the attachment importer. */
export function clipboardImageDownloads(notes: Pick<DocumentSession, 'fetchWebImage'>) {
  const files = new Map<string, Promise<File>>()
  let tail = Promise.resolve(), total = 0
  return (url: string): Promise<File> => {
    const previous = files.get(url)
    if (previous) return previous
    if (files.size >= 32) return Promise.reject(new Error('Paste up to 32 different web images at a time.'))
    const result = tail.then(async () => {
      if (total >= MAX_TRANSFER_BYTES) throw new Error('Clipboard content exceeds 64 MiB.')
      const file = await notes.fetchWebImage(url).result.catch(() => {
        // Transport errors can include credential-bearing query strings.
        throw new Error('A pasted web image could not be downloaded. Check the connection or copy the content again.')
      })
      if ((total += file.size) > MAX_TRANSFER_BYTES) throw new Error('Clipboard content exceeds 64 MiB.')
      return file
    })
    files.set(url, result)
    tail = result.then(() => undefined, () => undefined)
    return result
  }
}
