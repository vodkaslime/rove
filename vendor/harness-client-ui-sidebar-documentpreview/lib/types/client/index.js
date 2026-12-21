import { openPdf } from './pdf/runtime.js'
import { renderPdfPage } from './pdf/document.js'
import { TextPreview } from "./TextPreview.js";
import { TextTitle } from "./TextTitle.js";
import { TEXTPREVIEW_ID, textDefinition } from "./definition.js";
import { textFace } from "./face.js";
import { createReadPage } from "./rpc.js";
import { createTextStore } from "./store.js";
import { en, zh } from "./locales.js";
import { DocumentPreviewRegistry } from "./document/registry.js";
import { documentTabInfoFactory } from "./document/contract.js";
import { apply as registerText } from "./text/index.js";
import { apply as registerMarkdown } from "./markdown/index.js";
import { apply as registerHtml } from "./html/index.js";
import { apply as registerImage } from "./image/index.js";
import { apply as registerPdf } from "./pdf/index.js";
import { apply as registerCode } from "./code/index.js";
/** This package's copy namespace. */
const NS = 'sidebarDocumentPreview';
/**
 * Required browser services: the tab registry, the slot registry, copy, and the
 * Remote carrier with its `workspaceFiles` namespace.
 */
export const inject = [];
/**
 * Client plugin body: register the type, its dictionaries, its body, and its chip title.
 * @param ctx - client root context carrying the registry, the slots, copy, and the Remote face.
 */
export function apply(ctx) {
    ctx.provide('pdfPresentation', { openPdf, renderPdfPage });
}
//# sourceMappingURL=index.js.map