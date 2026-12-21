/** Preserve native terminal admission while the original Conversation entry owns input. */
export function adaptConversation(name, local, source) {
  if (name !== '@deepseek-ai/dsh-client-ui-conversation') return source
  let output = source
  const replace = (pattern, replacement, count = 1) => {
    const matches = typeof pattern === 'string' ? output.split(pattern).length - 1 : [...output.matchAll(pattern)].length
    if (matches !== count) throw new Error(`Missing original Conversation integration point in ${local}: ${String(pattern)} (${matches})`)
    output = typeof pattern === 'string' ? output.replaceAll(pattern, replacement) : output.replace(pattern, replacement)
  }
  if (['src/client/contract/input.ts', 'lib/types/client/contract/input.d.ts'].includes(local)) {
    output += `
/** Native terminal carrier; the original input machine and attachment controller retain admission ownership. */
export interface RoveConversationCarrier {
  hasAttachment(id: DraftAttachmentId): boolean
  releaseAttachment(id: DraftAttachmentId): void
  checkCommand(ids: readonly DraftAttachmentId[]): void
  send(
    session: import('@deepseek-ai/dsh-api-session-controller/client').SessionFace,
    text: string, ids: readonly DraftAttachmentId[], mode: InputSubmitMode,
    signal: AbortSignal,
    admit: (session: import('@deepseek-ai/dsh-api-session-controller/client').SessionFace, ids: readonly DraftAttachmentId[]) => Promise<SubmitOutcome>,
  ): Promise<SubmitOutcome>
}
declare module '@deepseek-ai/cordis' {
  interface Context { roveConversation?: RoveConversationCarrier }
}
`
  }
  if (['src/client/contract/slots.ts', 'lib/types/client/contract/slots.d.ts'].includes(local)) {
    replace('export interface ComposerBarInjected {', `export interface ComposerBarInjected {
  /** Native terminal captures share input IDs without becoming uploaded files. */
  isNativeAttachment: ((id: DraftAttachmentId) => boolean) | undefined`)
  }
  if (['src/client/input/hub.ts', 'lib/types/client/input/hub.js', 'lib/client.js'].includes(local)) {
    // Sessions survive optional Conversation replacement. The original shell
    // disposer must also belong to its provider, not only the retained Session.
    replace(/actx\.effect\(\(\) => \{\s+const offs = \[/g,
      'this.rootCtx.effect(() => actx.effect(() => {\n      const offs = [')
    replace(/\}, ['"]conversation.input: session shell['"]\);?/g,
      '}, "conversation.input: session shell"), "conversation.input: provider shell");')
    if (local === 'lib/client.js') {
      replace('return (await this.conversation().serializeDraftAttachments(ids)).attachments;',
        `this.rootCtx.get('roveConversation')?.checkCommand(ids);
        return (await this.conversation().serializeDraftAttachments(ids)).attachments;`)
    } else {
      replace(/const result = await this\.conversation\(\)\.serializeDraftAttachments\(ids\);?/g,
        `this.rootCtx.get('roveConversation')?.checkCommand(ids);
            const result = await this.conversation().serializeDraftAttachments(ids);`)
    }
    replace(/for \(const attachmentId of (ids|drafts)\)\s+conversation\?\.releaseDraftAttachment\(attachmentId\);?/g,
      `for (const attachmentId of $1) {
        this.rootCtx.get('roveConversation')?.releaseAttachment(attachmentId);
        conversation?.releaseDraftAttachment(attachmentId);
      }`, 2)
    replace(/return this\.conversation\(\)\.sendSession\(session, text, attachmentIds, mode, signal\);?/g,
      `const carrier = this.rootCtx.get('roveConversation');
    return carrier === undefined
      ? this.conversation().sendSession(session, text, attachmentIds, mode, signal)
      : carrier.send(session, text, attachmentIds, mode, signal,
          (target, ids) => this.conversation().sendSession(target, text, ids, mode, signal));`)
  }
  if (['src/client/apply.ts', 'lib/types/client/apply.js', 'lib/client.js'].includes(local)) {
    // Cordis orders yielded disposers, while independent fiber effects drain
    // concurrently. Keep source hooks alive until the presentation and
    // controller scopes finish disposal, and await their startup in reverse.
    const contextType = local.endsWith('.ts') ? ': Context' : ''
    if (contextType) replace('export function apply(ctx: Context, config: Config = Config({})): void {',
      'export async function apply(ctx: Context, config: Config = Config({})): Promise<void> {')
    else replace('function apply(ctx, config = Config({})) {', 'async function apply(ctx, config = Config({})) {')
    replace('const uiConversation = new UiConversation(ctx, sessions)', `await ctx.effect(async function* () {
  let uiConversation${contextType ? '!: UiConversation' : ''};
  const assembly = ctx.plugin({ name: 'conversation-assembly', apply(scope${contextType}) {
    uiConversation = new UiConversation(scope, sessions);
  } });
  yield assembly.dispose;
  await assembly`)
    replace('const inputHub = new InputHub(ctx, t)', 'const inputHub = new InputHub(assembly.ctx, t)')
    replace(/ctx\.effect\(\(\) => \{\s+let currentSessionId/g,
      'const disposeViewSelection = ctx.effect(() => {\n    let currentSessionId')
    const controller = /ctx\.plugin\(ConversationController, \{\s*input: inputHub,\s*blocks: composerBlocks,\s*maxConcurrentFileUploads,?\s*\}\);?/g
    replace(controller, '});\n  yield presentation.dispose;\n  await presentation;')
    replace(/ctx\.uiSession\.provide\(\{([\s\S]*?)\n\s*\}\);?\s+(?=const registerConversationRoot)/g,
      `const sources = ctx.plugin({ name: 'conversation-sources', inject: ['uiSession'], apply(sourceScope${contextType}) {
    sourceScope.uiSession.provide({$1\n    });
  } });
  yield sources.dispose;
  await sources;
  const controller = ctx.plugin(ConversationController, { input: inputHub, blocks: composerBlocks, maxConcurrentFileUploads });
  yield controller.dispose;
  await controller;
  const presentation = ctx.inject(['conversation'], (scope${contextType}) => {
  const slots = scope.slots;
  const conversation = concreteConversation(scope);
  `)
    replace('concreteConversation(ctx).rebindDraftFiles', 'conversation.rebindDraftFiles')
    replace(/const conversation = concreteConversation\(ctx\);?/g, '')
    replace(/ctx\.plugin\(todoDockEntry\);?/g, 'yield ctx.plugin(todoDockEntry).dispose;')
    replace(/ctx\.plugin\(queueDockEntry\);?/g, 'yield ctx.plugin(queueDockEntry).dispose;\n  yield disposeViewSelection;\n  }, "ui-conversation: input and presentation");')
    replace(/resolveDraftAttachments: (?:undefined|void 0),?/g, 'resolveDraftAttachments: undefined,\n          isNativeAttachment: undefined,')
    replace(/resolveDraftAttachments: \(?ids\)? => conversation\.resolveDraftAttachments\(ids\),/g,
      `resolveDraftAttachments: ids => conversation.resolveDraftAttachments(ids),
        isNativeAttachment: id => ctx.get('roveConversation')?.hasAttachment(id) === true,`)
  }
  if (local === 'lib/types/client/apply.d.ts') {
    replace('export declare function apply(ctx: Context, config?: Config): void;',
      'export declare function apply(ctx: Context, config?: Config): Promise<void>;')
  }
  if (['src/client/skeleton/InputBar.tsx', 'lib/types/client/skeleton/InputBar.js', 'lib/client.js'].includes(local)) {
    // The composer owns cancellation even while a draft makes Send primary.
    replace('const interruptible = running && continuable', 'const interruptible = running && (continuable || subagent === null && !primaryStops)')
    if (local.endsWith('.tsx')) replace('aria-label={primaryLabel}', 'aria-label={primaryLabel}\n                data-composer-send={!primaryStops || undefined}')
    else replace('"aria-label": primaryLabel,', '"aria-label": primaryLabel, "data-composer-send": !primaryStops || undefined,')
    replace(/retryFileUpload,\s+toggleCommandMenu/g, 'retryFileUpload, isNativeAttachment,\n  toggleCommandMenu')
    replace(/const empty = draft\.trim\(\) === (?:''|"") && attachments\.length === 0;?/g,
      `const nativeAttachments = input?.attachmentIds.filter(id => isNativeAttachment?.(id)) ?? [];
  const empty = draft.trim() === '' && attachments.length === 0 && nativeAttachments.length === 0;`)
    replace(/if \(attachments\.length !== input\.attachmentIds\.length\)/g,
      'if (attachments.length + nativeAttachments.length !== input.attachmentIds.length)')
    replace(/inputActions\.pruneAttachments\(attachments\.map\(\(?attachment\)? => attachment\.id\)\);?/g,
      'inputActions.pruneAttachments([...attachments.map(attachment => attachment.id), ...nativeAttachments]);')
    replace(/locked,\s+machineBusy,\s+canSteerQueue,\s+running,\s+steeringAvailable,\s+busyEnter,/g,
      'locked, machineBusy, submitBlocked, canSteerQueue, running, steeringAvailable, busyEnter,', 2)
    replace(/canSubmit: \(\) => !gate\.current\.locked && !gate\.current\.machineBusy,/g,
      'canSubmit: () => !gate.current.locked && !gate.current.machineBusy && !gate.current.submitBlocked,')
    replace(/empty \|\| disabled \|\| machineBusy \|\| uploadsPending/g,
      'empty || disabled || machineBusy || uploadsPending || submitBlocked')
    replace(/if \(!empty && !disabled && !machineBusy && !uploadsPending\)/g,
      'if (!empty && !disabled && !machineBusy && !uploadsPending && !submitBlocked)')
    replace(/(workspaceTrigger \? t\(['"]hero.chooseWorkspace['"]\) : )placeholderText/g, '$1t("input.label")')
    if (local.endsWith('.tsx')) replace('ref={fileInputRef}', 'aria-label={t("file.pick")} ref={fileInputRef}')
    else replace('ref: fileInputRef,', '"aria-label": t("file.pick"), ref: fileInputRef,')
  }
  if (['src/client/locales.ts', 'lib/types/client/locales.js', 'lib/client.js'].includes(local)) {
    replace(/(['"]input.send['"]: ['"]发送消息['"],)/g, '"input.label": "给智能体发送消息",\n  "file.pick": "选择图片或文件",\n  $1')
    replace(/['"]input.send['"]: ['"]Send message['"],/g, '"input.label": "Message to agent",\n  "file.pick": "Choose images or files",\n  "input.send": "Run task",')
    replace(/['"]input.send.steer['"]: ['"]Steer message['"],/g, '"input.send.steer": "Send now",')
    replace(/['"]file.attach['"]: ['"]Add attachment['"],/g, '"file.attach": "Attach images or files",')
  }
  if (local === 'lib/types/client/locales.d.ts') {
    // Both exported dictionaries carry the same new accessible labels.
    replace(/(['"]input.send['"]: string;)/g, '"input.label": string;\n    "file.pick": string;\n    $1', 2)
  }
  return output
}
