import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@rove/runtime'
import type {} from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-attachment'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import type {} from '@deepseek-ai/dsh-credentials'
import { publicationListener } from './host/document-publication-server.js'
import { documentSharingListener } from './host/document-sharing-server.js'
import { DocumentService } from './host/documents.js'
import { registerDocumentAgentTool } from './host/document-agent.js'
import type { WebRuntime } from '@deepseek-ai/dsh-web'
import { EditorAttachmentService } from './host/attachment-peer-service.js'
import { EditorDragService } from './host/document-drag-service.js'
export { EditorAttachmentService } from './host/attachment-peer-service.js'
export { EditorDragService } from './host/document-drag-service.js'

declare module '@deepseek-ai/cordis' { interface Context { roveDocuments: DocumentService } }

export const inject = ['modules', 'fs', 'attachments', 'sandboxPolicy', 'tools', 'credentials', 'proactive']
/** Bundle a normal, reviewable module; original owners retain activation and Disable. */
export async function apply(ctx: Context) {
  const policy = ctx.sandboxPolicy
  let web: WebRuntime | undefined
  ctx.inject(['web'], scope => { const runtime = scope.web; web = runtime; scope.effect(() => () => { if (web === runtime) web = undefined }) })
  const documents = new DocumentService(ctx.fs, ctx.attachments, () => policy.resolve(), () => web, publicationListener(ctx), ctx.credentials,
    documentSharingListener(ctx, fileURLToPath(new URL('./recipient/', import.meta.url))), input => ctx.proactive.observe(input))
  ctx.provide('roveDocuments', documents)
  ctx.plugin(EditorAttachmentService)
  ctx.plugin(EditorDragService)
  ctx.effect(() => registerDocumentAgentTool(ctx, documents.selectionRequests))
  await ctx.modules.registerPackage({ name: '@rove/editor', version: JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version, startup: 'automatic', directory: fileURLToPath(new URL('./module/', import.meta.url)) })
}
