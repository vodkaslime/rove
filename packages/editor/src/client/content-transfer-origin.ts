import type { DocumentRead } from '../shared/document-edits.js'
import type { MarkdownTransferTarget } from './content-transfer-target.js'

export interface ExternalTransferOrigin { token: string; check(): void; validate(): Promise<void>; release(): void }
const origins = new WeakMap<DocumentRead | MarkdownTransferTarget, ExternalTransferOrigin>()
export function externalTransferOrigin(source: DocumentRead | MarkdownTransferTarget) { return origins.get(source) }
export function retainExternalTransfer(source: DocumentRead | MarkdownTransferTarget, origin: ExternalTransferOrigin) { origins.set(source, origin); return source }
