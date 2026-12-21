import type { Context } from '@deepseek-ai/cordis';
export interface PdfPresentation {
    openPdf: typeof import('./pdf/runtime.js').openPdf;
    renderPdfPage: typeof import('./pdf/document.js').renderPdfPage;
}
export type { PdfDocument, PdfSession } from './pdf/document.js';
declare module '@deepseek-ai/cordis' {
    interface Context {
        pdfPresentation: PdfPresentation;
    }
}
export declare const inject: string[];
export declare function apply(ctx: Context): void;
