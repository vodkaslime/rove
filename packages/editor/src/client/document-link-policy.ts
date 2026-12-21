import { VALID_LINK_PROTOCOLS } from '@blocknote/core/extensions'
import { parseDocumentLink } from '../shared/document-links.js'
import { documentAsset } from '../shared/media.js'

/** Add only canonical local links to the editor's published protocol allowlist. */
export function allowedDocumentHref(href: string): boolean {
  if (parseDocumentLink(href)) return true
  try { return !!documentAsset(href) || VALID_LINK_PROTOCOLS.includes(new URL(href, 'https://document.invalid/').protocol.slice(0, -1)) }
  catch { return false }
}
