/** Keep preset composition in its original Client entry and navigation owners. */
export function adaptPresets(name, local, source) {
  let output = source
  const typed = /\.tsx?$/.test(local) && !local.endsWith('.d.ts')
  const replace = (pattern, replacement, count = 1) => {
    const matches = typeof pattern === 'string' ? output.split(pattern).length - 1 : [...output.matchAll(pattern)].length
    if (matches !== count) throw new Error(`Missing preset integration point in ${name}/${local}: ${String(pattern)} (${matches})`)
    output = typeof pattern === 'string' ? output.replaceAll(pattern, replacement) : output.replace(pattern, replacement)
  }
  if (name === '@deepseek-ai/dsh-client-ui-conversation') {
    // Use the original composer block registry for both existing model-route
    // blocks and preset preparation. Each publisher removes only its own block.
    if (['src/client/contract/composer-blocks.ts', 'lib/types/client/contract/composer-blocks.d.ts'].includes(local)) {
      replace(/readonly reason: string;?/g, 'readonly reason: string;\n  /** Keep the draft editable while only submission is blocked. */\n  readonly editable?: boolean;')
      replace('block: ComposerBlock | undefined): void', 'block: ComposerBlock | undefined, owner?: object): void')
      replace('@param block - Block to raise, or undefined to clear it.', '@param block - Block to raise, or undefined to clear it.\n   * @param owner - Publisher identity; omitted retains the original default publisher.')
    }
    if (['src/client/contract/slots.ts', 'lib/types/client/contract/slots.d.ts'].includes(local)) {
      replace(/blocked\?: \{\s*readonly reason: string;?\s*\}/g, 'blocked?: ComposerBlock')
    }
    if (['src/client/input/blocks.ts', 'lib/types/client/input/blocks.js', 'lib/client.js'].includes(local)) {
      replace(/((?:class ComposerBlockRegistry[^\{]*|ComposerBlockRegistry = class )\{)/g, `$1\n  ${typed ? 'private readonly ' : ''}owners = new Map${typed ? '<SessionId, Map<object | undefined, ComposerBlock>>' : ''}();`)
      replace(typed ? 'set(sessionId: SessionId, block: ComposerBlock | undefined): void {' : 'set(sessionId, block) {',
        typed ? 'set(sessionId: SessionId, block: ComposerBlock | undefined, owner?: object): void {' : 'set(sessionId, block, owner) {')
      replace(/const store = this\.storeFor\(sessionId\);?/g,
        `let owners = this.owners.get(sessionId);
    if (block !== undefined) {
      if (!owners) this.owners.set(sessionId, owners = new Map());
      owners.set(owner, block);
    } else {
      owners?.delete(owner);
      if (owners?.size === 0) this.owners.delete(sessionId);
    }
    const candidates = [...(owners?.values() ?? [])];
    block = candidates.find(candidate => candidate.editable !== true) ?? candidates[0];
    const store = this.storeFor(sessionId);`)
      const current = local === 'lib/client.js' ? 'store.getSnapshot()' : 'current'
      replace(`${current}?.reason === block?.reason`, `${current}?.reason === block?.reason && ${current}?.editable === block?.editable`)
      replace(/this\.stores\.delete\(sessionId\);?/g, 'this.owners.delete(sessionId);\n    this.stores.delete(sessionId);')
    }
    if (local === 'lib/types/client/input/blocks.d.ts') {
      replace('private readonly stores;', 'private readonly stores;\n    private readonly owners;')
      replace('block: ComposerBlock | undefined): void', 'block: ComposerBlock | undefined, owner?: object): void')
    }
    if (['src/client/skeleton/InputBar.tsx', 'lib/types/client/skeleton/InputBar.js', 'lib/client.js'].includes(local)) {
      replace(/const disabled = removed \|\| inert \|\| !live \|\| blocked !== (?:undefined|void 0) \|\| parentOffline;?/g,
        'const disabled = removed || inert || !live || (blocked !== undefined && blocked.editable !== true) || parentOffline;\n  const submitBlocked = blocked !== undefined;')
      replace(/notice\?\.level === ['"]info['"] &&/g, '(notice?.level === "info" || blocked?.editable === true) &&')
      if (typed) replace('{notice.text}', '{blocked?.editable === true ? blocked.reason : notice?.text}')
      else replace('children: notice.text', 'children: blocked?.editable === true ? blocked.reason : notice?.text')
    }
  }
  if (name === '@deepseek-ai/dsh-api-session-controller') {
    // The Host already accepts agentPreset. Preserve it through the original
    // Client create command, including its addressability and failure rules.
    if (['src/client/contract/sessions.ts', 'lib/types/client/contract/sessions.d.ts',
      'src/client/sessions/manager.ts', 'lib/types/client/sessions/manager.d.ts',
      'src/client/sessions/service.ts', 'lib/types/client/sessions/service.d.ts'].includes(local)) {
      replace(/(create\([\s\S]*?sessionId\?: SessionId)(;?)/g, '$1; agentPreset?: string$2')
    }
    if (['src/client/sessions/manager.ts', 'lib/types/client/sessions/manager.js', 'lib/client.js'].includes(local)) {
      replace(/const shared = opts\.sessionId === (?:undefined|void 0) \? \{\} : \{ sessionId: opts\.sessionId \};?/g,
        `const shared = {
      ...(opts.sessionId === undefined ? {} : { sessionId: opts.sessionId }),
      ...(opts.agentPreset === undefined ? {} : { agentPreset: opts.agentPreset }),
    };`)
    }
  }
  if (name === '@deepseek-ai/dsh-client-ui-workspace') {
    if (['src/client/navigation.ts', 'lib/types/client/navigation.d.ts'].includes(local)) {
      replace(/openWorkspace\(workspaceId: WorkspaceId, beforeOpen\?: \(sessionId: SessionId\) => void\)/g,
        'openWorkspace(workspaceId: WorkspaceId, beforeOpen?: (sessionId: SessionId) => void, agentPreset?: string)', 2)
      replace(/startSession\(workspaceId\?: WorkspaceId\): void/g,
        'startSession(workspaceId?: WorkspaceId, agentPreset?: string): Promise<void>', 2)
      replace('@param beforeOpen - optional synchronous preparation for the selected Session, skipped after supersession.',
        '@param beforeOpen - optional synchronous preparation for the selected Session, skipped after supersession.\n   * @param agentPreset - create a separate Session with this preset before committing navigation.')
      replace('@param workspaceId - explicit target; absent inherits the current or most recent Workspace.',
        '@param workspaceId - explicit target; absent inherits the current or most recent Workspace.\n   * @param agentPreset - an explicit preset creates a separate Session; creation failures reject without changing selection.')
    }
    if (['src/client/navigation.ts', 'lib/types/client/navigation.js', 'lib/client.js'].includes(local)) {
      if (!typed) replace('async openWorkspace(workspaceId, beforeOpen)', 'async openWorkspace(workspaceId, beforeOpen, agentPreset)')
      replace(/const sessionId = await this\.connectWorkspace\(workspaceId\);?/g,
        'const sessionId = await (agentPreset === undefined ? this.connectWorkspace(workspaceId) : this.sessions.create({ workspaceId, agentPreset }));')
      replace(/if \(!isCurrent\(\)\)\s+return;?/g,
        `if (!isCurrent()) {
      if (agentPreset !== undefined) throw new Error('Session creation was superseded by another navigation');
      return;
    }`)
      if (typed) replace('  startSession(workspaceId?: WorkspaceId, agentPreset?: string): Promise<void> {',
        '  async startSession(workspaceId?: WorkspaceId, agentPreset?: string): Promise<void> {')
      else replace('startSession(workspaceId) {', 'async startSession(workspaceId, agentPreset) {')
      replace(/if \(target === (?:undefined|void 0)\) \{(?=\s*this\.sessions\.clear\()/g,
        `if (target === undefined) {
      if (agentPreset !== undefined) throw new Error('Open a workspace before creating an agent preset');`)
      replace(/(?:void )?this\.openWorkspace\(target\)\.catch\(\s*\(reason(?:: unknown)?\) => \{\s*console\.warn\(['"]new session failed:['"], reason\);?\s*\},?\s*\);?/g,
        `await this.openWorkspace(target, undefined, agentPreset).catch((reason${typed ? ': unknown' : ''}) => {
      if (agentPreset !== undefined) throw reason;
      console.warn('new session failed:', reason);
    });`)
    }
  }
  if (name === '@deepseek-ai/dsh-client-ui-agent-preset') {
    if (['src/client/index.ts', 'lib/types/client/index.js', 'lib/client.js'].includes(local)) {
      if (typed) replace('let creatorDraft: (() => void) | undefined', 'let creatorDraft: (() => Promise<void>) | undefined')
      replace(/creatorDraft = \(\) => \{[\s\S]*?seat\.stage\(['"]cordis['"], true\);?\s*scope\.uiWorkspace\.startSession\(\);?\s*\}/g,
        `creatorDraft = async () => {
        section.store.set({ ...section.store.getSnapshot(), status: 'loading', error: null });
        try {
          await scope.uiWorkspace.startSession(undefined, 'cordis');
          await seat.load();
        } catch (error) {
          section.store.set({ ...section.store.getSnapshot(), error: error instanceof Error ? error.message : String(error) });
          throw error;
        } finally {
          section.store.set({ ...section.store.getSnapshot(), status: 'ready' });
        }
      }`)
      // A service's activation does not imply that its presentation has
      // declared a slot. Use the original slot dependency lifetime on restore.
      for (const [variable, slot, component] of [
        ['chip', 'conversation.hero.agentPreset', 'AgentPresetSeat'],
        ['label', 'conversation.session.header.actions', 'AgentPresetLabel'],
      ]) {
        replace(`const ${variable} = scope.slots.register({`, `const ${variable} = scope.slots.inject('${slot}', () => scope.slots.register({`)
        replace(new RegExp(`\\}, ${component}\\);?`, 'g'), `}, ${component}));`)
      }
    }
    if (['src/client/seat-store.ts', 'lib/types/client/seat-store.js', 'lib/client.js'].includes(local)) {
      replace(/const staged = this\.staged;?/g, 'if (this.store.getSnapshot().busy) return;\n    const staged = this.staged;')
      replace(/const result = await this\.ctx\.remote\.agentPresets\.select\(session\.id, staged\);?/g,
        `const blocks = this.ctx.conversation.blocks;
    const release = this.ctx.effect(() => {
      blocks.set(session.id, { reason: 'Preparing agent preset…', editable: true }, this);
      return () => blocks.set(session.id, undefined, this);
    }, 'ui-agent-preset: composer preparation');
    try {
    const result = await this.ctx.remote.agentPresets.select(session.id, staged);`)
      replace(/this\.set\(\{\s*busy: false,\s*current: result\.value,?\s*\}\);?/g,
        `this.set({ busy: false, current: result.value });
    } catch (error) {
      this.staged = undefined;
      this.set({ busy: false, current: presetOf(session) ?? '', error: error instanceof Error ? error.message : String(error) });
    } finally {
      release();
    }`)
    }
    if (['src/client/locales.ts', 'lib/types/client/locales.js', 'lib/client.js'].includes(local)) {
      replace('Built for creating custom agent presets, with all Standard mode capabilities plus runtime inspection, plugin experiments, and preset-authoring guidance.',
        'Create custom Agent presets and workspace capabilities with the Workspace tools, runtime inspection and composition guidance.')
    }
  }
  return output
}
