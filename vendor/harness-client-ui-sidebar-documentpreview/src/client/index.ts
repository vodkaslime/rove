import { openPdf } from './pdf/runtime.js'
import { renderPdfPage } from './pdf/document.js'
import type { Context } from '@deepseek-ai/cordis'

/**
 * Rove keeps the proven PDF worker implementation from Harness, but presents
 * it as a service for the editor. File navigation and text previews belong to
 * Rove's Files workspace module; this package no longer owns a SidebarRight.
 */
export interface PdfPresentation {
  openPdf: typeof openPdf
  renderPdfPage: typeof renderPdfPage
}

export type { PdfDocument, PdfSession } from './pdf/document.js'

declare module '@deepseek-ai/cordis' {
  interface Context { pdfPresentation: PdfPresentation }
}

export const inject: string[] = []

export function apply(ctx: Context): void {
  ctx.provide('pdfPresentation', { openPdf, renderPdfPage })
}
