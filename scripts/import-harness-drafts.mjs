import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'

const storage = readFileSync(new URL('./harness-draft-storage.ts', import.meta.url), 'utf8').replace('export class ConversationDraftStorage', 'class ConversationDraftStorage')
const methods = readFileSync(new URL('./harness-draft-controller.ts', import.meta.url), 'utf8')
const javascript = source => transformSync(source, { loader: 'ts', target: 'es2022' }).code
const classBody = source => source.slice(source.indexOf('{') + 1, source.lastIndexOf('}'))
const face = `
  /** Saved browser drafts; original upload admission and receipt ownership are unchanged. */
  readonly draftStatus: SnapshotStore<Record<string, { saving: boolean; restoring: boolean; error?: string }>>
  restoreDrafts(sessionId: SessionId): Promise<void>
  retryDrafts(sessionId: SessionId): Promise<void>
  discardDamagedDrafts(sessionId: SessionId): Promise<void>
  saveNativeDraft(sessionId: SessionId, id: DraftAttachmentId, data: unknown): void
  releaseSavedDraft(id: DraftAttachmentId): void
  markDraftSubmission(ids: readonly DraftAttachmentId[], requestId: string, text: string): Promise<void>
`

/** Extend the original Conversation attachment owner with durable browser drafts. */
export function adaptDrafts(name, local, source) {
  if (name !== '@deepseek-ai/dsh-client-ui-conversation') return source
  let output = source
  const replace = (pattern, replacement, count = 1) => {
    const matches = typeof pattern === 'string' ? output.split(pattern).length - 1 : [...output.matchAll(pattern)].length
    if (matches !== count) throw new Error(`Missing original draft integration point in ${local}: ${String(pattern)} (${matches})`)
    output = typeof pattern === 'string' ? output.replaceAll(pattern, replacement) : output.replace(pattern, replacement)
  }
  const bundle = local === 'lib/client.js'
  if (['src/client/contract/input.ts', 'lib/types/client/contract/input.d.ts'].includes(local)) {
    replace('export interface RoveConversationCarrier {', `export interface RoveConversationCarrier {
  /** Validate persisted native evidence without creating a live attachment. */
  validateAttachment?(id: DraftAttachmentId, data: unknown): void
  /** Restore a native draft without requiring its original terminal process. */
  restoreAttachment?(sessionId: import('@deepseek-ai/dsh-session/types').SessionId, id: DraftAttachmentId, data: unknown): boolean`)
  }
  if (['src/client/service.ts', 'lib/types/client/service.d.ts'].includes(local)) {
    replace('export interface IConversation {', `export interface IConversation {${face}`)
    replace('Create runtime-only draft attachments.', 'Create draft attachments and save their file bytes in this browser profile.')
  }
  if (local === 'lib/types/client/service.d.ts') {
    replace('export declare class ConversationController extends Service implements IConversation {', `export declare class ConversationController extends Service implements IConversation {${face}`)
    replace('releaseDraftAttachment(id: DraftAttachmentId): void;', 'releaseDraftAttachment(id: DraftAttachmentId, retainSaved?: boolean): void;')
  }
  if (['src/client/service.ts', 'lib/types/client/service.js'].includes(local) || bundle) {
    const typed = local.endsWith('.ts')
    let body = classBody(typed ? methods : javascript(methods))
    if (bundle) body = body.replace('createSnapshotStore({})', '(0, _deepseek_ai_dsh_client_store.createSnapshotStore)({})')
    replace(bundle ? /(var ConversationController = class extends [^{]+\{)/g : /(class ConversationController extends [^{]+\{)/g, `$1\n${body}`)
    const support = typed ? storage : javascript(storage)
    if (bundle) replace('return module.exports;', `${support}\nreturn module.exports;`)
    else output += `\n${support}`
    replace('const operations = [...this.fileUploadOperations.values()]', 'this.draftLifetime.abort();\n      await Promise.allSettled([...this.draftRestores.values()]);\n      await this.savedDrafts.close();\n      const operations = [...this.fileUploadOperations.values()]')
    replace(/this\.draftAttachments\.set\(attachment\.id, attachment\);?/g,
      'this.draftAttachments.set(attachment.id, attachment);\n      this.rememberDraft(sessionId, attachment);', 2)
    replace(/if \(attachment\?\.kind === ['"]file['"]\)\s+this\.beginFileUpload\(sessionId, attachment\);?/g,
      'if (attachment) this.rememberDraft(sessionId, attachment);\n      if (attachment?.kind === "file") this.beginFileUpload(sessionId, attachment);')
    replace(typed ? 'releaseDraftAttachment(id: DraftAttachmentId): void {' : 'releaseDraftAttachment(id) {',
      typed ? 'releaseDraftAttachment(id: DraftAttachmentId, retainSaved = false): void {\n    if (!retainSaved) this.releaseSavedDraft(id);' : 'releaseDraftAttachment(id, retainSaved = false) {\n    if (!retainSaved) this.releaseSavedDraft(id);')
    replace(/(this\.draftAttachments\.delete\(attachment\.id\);?)/g, '$1\n      this.releaseSavedDraft(attachment.id);')
    replace(/(await nextPaint\(\);?)/g,
      '$1\n      await this.markDraftSubmission(attachmentIds, submission.requestId, text);')
  }
  if (['src/client/input/hub.ts', 'lib/types/client/input/hub.js'].includes(local) || bundle) {
    if (local.endsWith('.ts')) replace('releaseDraftAttachment(id: DraftAttachmentId): void', 'releaseDraftAttachment(id: DraftAttachmentId, retainSaved?: boolean): void')
    replace(/(for \(const attachmentId of drafts\) \{[\s\S]*?conversation\?\.releaseDraftAttachment\(attachmentId)\)/g, '$1, true)')
  }
  if (['src/client/apply.ts', 'lib/types/client/apply.js'].includes(local) || bundle) {
    replace('const inputTriggers = inputHub.inputTriggers(sessionId)', 'void conversation.restoreDrafts(sessionId).catch(() => {});\n      const inputTriggers = inputHub.inputTriggers(sessionId)')
    replace("childFileCapability.set(carrier.roveConversation?.fileUploadSession !== undefined);",
      `childFileCapability.set(carrier.roveConversation?.fileUploadSession !== undefined);
    const selected = sessions.list.getSnapshot().current;
    if (selected) void conversation.restoreDrafts(selected).catch(() => {});`)
  }
  return output
}
