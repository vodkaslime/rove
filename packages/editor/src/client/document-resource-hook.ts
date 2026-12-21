import { useCallback, useSyncExternalStore } from 'react'
import type { DocumentFileResources } from './document-context.js'

/** Resource refresh is presentation state, never a document edit or undo step. */
export function useDocumentResourceRevision(notes: Pick<DocumentFileResources, 'onFileChange' | 'fileRevision'> | undefined, url: string) {
  return useSyncExternalStore(
    useCallback((listener: () => void) => notes?.onFileChange(url, listener) ?? (() => {}), [notes, url]),
    useCallback(() => notes?.fileRevision(url) ?? 0, [notes, url]),
  )
}
