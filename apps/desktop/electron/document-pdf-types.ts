export interface DocumentPdfOptions {
  pageSize: 'A4' | 'Letter'; landscape: boolean; margin: 'standard' | 'narrow'; pageNumbers: boolean
}
export interface DocumentPdfRequest extends DocumentPdfOptions { id: string; html: string }
export type DocumentPdfResult = { data: Uint8Array; error?: never } | { error: string; data?: never }

export function validateDocumentPdfRequest(value: unknown): DocumentPdfRequest {
  const input = value as DocumentPdfRequest
  if (!input || typeof input.id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(input.id)
    || typeof input.html !== 'string' || !input.html.trim() || !['A4', 'Letter'].includes(input.pageSize)
    || !['standard', 'narrow'].includes(input.margin) || typeof input.landscape !== 'boolean' || typeof input.pageNumbers !== 'boolean')
    throw new Error('Invalid PDF export options.')
  if (Buffer.byteLength(input.html, 'utf8') > 96 * 1024 * 1024) throw new Error('The PDF export exceeds the document transfer limit.')
  return input
}
