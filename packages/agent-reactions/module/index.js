return { inject: ['workspace', 'workspaceRegistry', 'settings', 'proactive'], apply(ctx) {
  const root = ctx.workspace.rootDir;
  const workspace = ctx.workspaceRegistry.list().find(item => item.path === root);
  if (!workspace) throw new Error('The workspace is not registered.');
  const namespace = 'rove-agent-reactions-' + workspace.id;
  const settings = ctx.settings.register(namespace, Schema.object({
    maxEventsPerMinute: Schema.number().min(1).max(60).step(1).default(6),
    cooldownMs: Schema.number().min(0).max(3600000).step(1000).default(30000),
    maxExcerptLength: Schema.number().min(128).max(4096).step(1).default(1200),
  }));
  const recent = [];
  const lastDelivered = new Map();
  const trim = (now) => {
    while (recent[0] !== undefined && recent[0] < now - 60000) recent.shift();
  };
  const resolveEventAgent = event => {
    const agents = ctx.get('agents');
    if (!agents) return undefined;
    if (event.sessionId) return agents.get(event.sessionId);
    const selectedId = ctx.get('session')?.sessionId;
    const selected = selectedId ? agents.get(selectedId) : undefined;
    if (selected && selected.session.header.cwd === root) return selected;
    const current = agents.currentInitiator();
    if (current && current.session.header.cwd === root) return current;
    return agents.list().find(item => item.session.header.cwd === root);
  };
  const handleEvent = event => {
    if (!event || event.workspaceRoot !== root) return;
    const value = settings.get();
    const now = Date.now();
    trim(now);
    if (recent.length >= value.maxEventsPerMinute) return;
    const cooldownKey = event.dedupKey || `${event.source}:${event.type}:${event.summary}`;
    const previous = lastDelivered.get(cooldownKey);
    if (previous !== undefined && now - previous < value.cooldownMs) return;
    const agent = resolveEventAgent(event);
    if (!agent) return;
    // The module itself is the user's on/off switch. While it is running,
    // events start a normal follow-up when the Agent is idle and become queued
    // context when the Agent is busy. No second delivery mode is exposed.
    const result = ctx.proactive.deliver(event, 'followup', { maxExcerptLength: value.maxExcerptLength });
    if (result.status === 'delivered') { recent.push(now); lastDelivered.set(cooldownKey, now); }
  };
  ctx.effect(() => ctx.proactive.subscribe(handleEvent));
  const knownSources = ['terminal', 'editor', 'memo', 'mail', 'media'];
  const knownEventTypes = [
    'terminal.command-failed', 'terminal.visible-command-failed',
    'editor.save-failed', 'editor.sync-failed', 'editor.document-conflict', 'memo.reminder-due',
    'mail.provider-failed', 'media.playback-failed',
  ];
  ctx.effect(() => harness.handle('info', () => {
    return {
      namespace,
      root,
      sources: [...knownSources].sort(),
      eventTypes: [...knownEventTypes].sort(),
    };
  }));
} };
