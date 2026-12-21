/** Native parent-authorized file delivery over the original upload and Subagent contracts. */
export function adaptChildFiles(name, local, source) {
  let output = source
  const replace = (pattern, replacement, count = 1) => {
    const matches = typeof pattern === 'string' ? output.split(pattern).length - 1 : [...output.matchAll(pattern)].length
    if (matches !== count) throw new Error(`Missing original child file integration point in ${name}/${local}: ${String(pattern)} (${matches})`)
    output = typeof pattern === 'string' ? output.replaceAll(pattern, replacement) : output.replace(pattern, replacement)
  }
  if (name === '@deepseek-ai/dsh-client-file-upload') {
    if (['src/client/runtime.ts', 'lib/types/client/runtime.js', 'lib/client.js'].includes(local)) {
      // Electron's custom protocol cannot read an empty Blob body. An empty
      // POST uses the same original Worker and streaming Host intake.
      replace('xhr.send(request.body)', 'xhr.send(request.body.size === 0 ? null : request.body)')
    }
    if (['src/client/runtime.ts', 'lib/types/client/runtime.d.ts'].includes(local)) {
      replace('send(body: Blob): void', 'send(body: Blob | null): void')
    }
    return output
  }
  if (name === '@deepseek-ai/dsh-api-session-controller') {
    if (['src/commands.ts', 'lib/types/commands.js'].includes(local)) replace('function resolvePromptFileReceipts(', 'export function resolvePromptFileReceipts(')
    if (local === 'lib/types/commands.d.ts') output += `
/** Original ordinary-Agent receipt resolution, also used by native parent-to-child delivery. */
export declare function resolvePromptFileReceipts(
  content: import('./types.js').SessionPromptRequest['content'],
  stagedFile: (id: import('@deepseek-ai/dsh-client-file-upload/types').FileUploadReceiptId) => import('@deepseek-ai/dsh-attachment').FileAttachmentRef | undefined,
): { readonly content: import('@deepseek-ai/dsh-attachment').AttachmentAdmissionPart[]; readonly receiptIds: readonly import('@deepseek-ai/dsh-client-file-upload/types').FileUploadReceiptId[] };
`
    return output
  }
  if (name !== '@deepseek-ai/dsh-client-ui-conversation') return output
  const bundle = local === 'lib/client.js'
  if (['src/client/contract/input.ts', 'lib/types/client/contract/input.d.ts'].includes(local)) {
    replace('export interface RoveConversationCarrier {', `export interface RoveConversationCarrier {
  /** Ordinary Agent staging files for native delivery; does not activate a child. */
  fileUploadSession?(sessionId: import('@deepseek-ai/dsh-session/types').SessionId): import('@deepseek-ai/dsh-session/types').SessionId`)
  }
  if (['src/client/contract/slots.ts', 'lib/types/client/contract/slots.d.ts'].includes(local)) {
    replace('fileUploads: ObservableSnapshot<DraftFileUploads>', 'fileUploads: ObservableSnapshot<DraftFileUploads>\n    childFiles: ObservableSnapshot<boolean>')
  }
  if (['src/client/service.ts', 'lib/types/client/service.js'].includes(local) || bundle) {
    replace(/(const result = await this\.ctx\.fileUpload\.upload\(\s*)sessionId,/g,
      "$1this.ctx.get('roveConversation')?.fileUploadSession?.(sessionId) ?? sessionId,")
  }
  if (['src/client/apply.ts', 'lib/types/client/apply.js'].includes(local) || bundle) {
    replace('const registerComposerBar =', `const childFileCapability = ${bundle ? '(0, _deepseek_ai_dsh_client_store.createSnapshotStore)' : 'createSnapshotStore'}(false);
  scope.inject(['roveConversation'], carrier => {
    childFileCapability.set(carrier.roveConversation?.fileUploadSession !== undefined);
    carrier.effect(() => () => { childFileCapability.set(false); });
  });
  const registerComposerBar =`)
    replace('fileUploads: ABSENT_FILE_UPLOADS,', 'fileUploads: ABSENT_FILE_UPLOADS,\n            childFiles: childFileCapability,')
    replace('fileUploads: conversation.fileUploads,', 'fileUploads: conversation.fileUploads,\n            childFiles: childFileCapability,')
    replace("binding.session.getSnapshot().subagent !== null && files.some(file => !isImageMediaType(file.type))",
      "binding.session.getSnapshot().subagent !== null && ctx.get('roveConversation')?.fileUploadSession === undefined && files.some(file => !isImageMediaType(file.type))")
  }
  if (['src/client/skeleton/InputBar.tsx', 'lib/types/client/skeleton/InputBar.js'].includes(local) || bundle) {
    replace('useFileUploads,', 'useFileUploads, useChildFiles,')
    replace(/(const subagent = useSession\([^\n]+\n)/g, '$1  const nativeChildFiles = useChildFiles(enabled => enabled);\n  const acceptsFiles = subagent === null || nativeChildFiles;\n')
    replace("subagent === null ? 'file.attach' : 'image.attach'", "acceptsFiles ? 'file.attach' : 'image.attach'", 2)
    replace("subagent === null ? 'file.pick' : 'image.pick'", "acceptsFiles ? 'file.pick' : 'image.pick'")
    replace(/subagent === null \? (?:undefined|void 0) : imageLimits\?\.mediaTypes.join\(['"],['"]\)/g,
      "acceptsFiles ? undefined : imageLimits?.mediaTypes.join(',')")
  }
  return output
}
