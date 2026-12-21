return { inject: ['workspace', 'workspaceRegistry', 'fs', 'settings', 'session', 'roveDocuments'], apply(ctx) {
  const root = ctx.workspace.rootDir;
  const workspace = ctx.workspaceRegistry.list().find(item => item.path === root);
  if (!workspace) throw new Error('The workspace is not registered.');
  const namespace = 'rove-editor-' + workspace.id + '-' + moduleName;
  const maxBytes = 1048576;
  const editorSettings = ctx.settings.register(namespace, Schema.object({
    fontFamily: Schema.string().pattern(/\S/).max(256).default('ui-monospace, monospace'),
    fontSize: Schema.number().min(10).max(28).step(1).default(14),
    documentFontFamily: Schema.string().pattern(/\S/).max(256).default('system-ui, sans-serif'),
    documentFontSize: Schema.number().min(12).max(28).step(1).default(16),
    documentLineHeight: Schema.number().min(1.2).max(2.4).default(1.65),
    documentWidth: Schema.number().min(480).max(1400).step(1).default(850),
    propertyDefinitions: Schema.dict(Schema.object({
      type: Schema.union(['text', 'number', 'boolean', 'date', 'list', 'select']).required(),
      options: Schema.array(Schema.string().max(256)).max(128).default(undefined),
    })).default({}),
    libraryFolders: Schema.array(Schema.string().max(2000)).min(1).max(16).default(['Notes']),
    markdownExcludedPaths: Schema.array(Schema.string().max(2000)).max(64).default([]),
    autoSave: Schema.boolean().default(true),
    lineWrapping: Schema.boolean().default(true),
    lineNumbers: Schema.boolean().default(true),
    tabSize: Schema.number().min(1).max(8).step(1).default(2),
    insertSpaces: Schema.boolean().default(true),
    highlightLine: Schema.boolean().default(true),
    foldGutter: Schema.boolean().default(true),
    background: Schema.string().pattern(/^(#[0-9a-fA-F]{6})?$/).default(''),
    foreground: Schema.string().pattern(/^(#[0-9a-fA-F]{6})?$/).default(''),
    language: Schema.union(['auto', 'text', 'markdown', 'javascript', 'typescript', 'json', 'html', 'css', 'python', 'yaml', 'sql']).default('auto'),
  }), { validate: value => { ctx.roveDocuments.validatePropertyDefinitions(value.propertyDefinitions); ctx.roveDocuments.validateMarkdownExcludedPaths(value.markdownExcludedPaths); } });
  let live = true;
  ctx.effect(() => () => { live = false; });
  const check = () => { if (!live) throw new Error('The editor stopped.'); };
  const handle = (method, action) => ctx.effect(() => harness.handle(method, async args => {
    try { check(); return { ok: true, value: await action(args) }; }
    catch (error) { return { ok: false, message: String(error.message || error) }; }
  }));
  const settings = () => {
    const value = ctx.settings.describe({ redactSecrets: true }).find(item => item.ns === namespace);
    if (!value) throw new Error('Editor settings are unavailable.');
    return { value: value.value, revision: value.revision, writable: ctx.settings.writable };
  };
  const target = async path => {
    if (typeof path !== 'string' || !path.trim() || path.length > 4096) throw new Error('Choose a workspace file path.');
    const base = await ctx.fs.resolve(root);
    const file = await ctx.fs.resolve(path, { cwd: root });
    if (!ctx.fs.contains(base, file)) throw new Error('Choose a file inside this workspace.');
    check(); return file;
  };
  handle('info', () => ({ root, workspaceId: workspace.id, name: moduleName, namespace, maxBytes, fileSync: true, librarySync: true, sharingSync: true, sessionId: ctx.session.sessionId, settings: settings() }));
  const documents = ctx.roveDocuments.forWorkspace(root, namespace);
  documents.setLibraryFolders(settings().value.libraryFolders);
  documents.setMarkdownExcludedPaths(settings().value.markdownExcludedPaths);
  const liveText = documents.liveTextScope();
  ctx.effect(() => () => liveText.dispose());
  handle('liveText.join', args => liveText.join(args.path, args.fileVersion, args.role));
  handle('liveText.exchange', args => liveText.exchange(args));
  handle('liveText.leave', args => liveText.leave(args).then(() => null));
  let nativeLive;
  const liveBlocks = async () => { const owner = await (nativeLive ??= documents.liveBlockScope()); check(); return owner; };
  ctx.effect(() => () => nativeLive?.then(owner => owner.dispose()));
  handle('liveBlocks.join', async args => (await liveBlocks()).join(args.path, args.fileVersion, args.role));
  handle('liveBlocks.exchange', async args => (await liveBlocks()).exchange(args));
  handle('liveBlocks.leave', async args => (await liveBlocks()).leave(args).then(() => null));
  const publicationNamespace = namespace + '-publications';
  const publicationSettings = ctx.settings.register(publicationNamespace, Schema.object({
    enabled: Schema.boolean().default(false),
    host: Schema.union(['127.0.0.1', '0.0.0.0']).default('127.0.0.1'),
    port: Schema.number().min(0).max(65535).step(1).default(0),
  }), { validate: value => ctx.roveDocuments.validatePublicationSettings(value) });
  const publications = ctx.roveDocuments.publicationScope(root, namespace);
  ctx.effect(() => () => publications.dispose());
  const publicationConfiguration = () => {
    const descriptor = ctx.settings.describe({ redactSecrets: true }).find(item => item.ns === publicationNamespace);
    if (!descriptor) throw new Error('Editor settings are unavailable.');
    return { value: descriptor.value, revision: descriptor.revision, writable: ctx.settings.writable };
  };
  const startPublications = async () => {
    const configured = publicationConfiguration();
    const status = await publications.configure(publicationSettings.get());
    if (live && status.running && configured.value.port === 0 && ctx.settings.writable) {
      try { await ctx.settings.update(publicationNamespace, { port: status.port }, configured.revision); }
      catch { await publications.configure({ ...publicationSettings.get(), enabled: false }); throw new Error('Reading-link settings changed. Reload before starting the server.'); }
    }
    return status;
  };
  let publicationReady = Promise.resolve();
  const refreshPublications = () => { publicationReady = publicationReady.catch(() => undefined).then(startPublications); publicationReady.catch(() => undefined); return publicationReady; };
  refreshPublications();
  ctx.effect(() => publicationSettings.watch(() => refreshPublications()));
  handle('publications.configuration', publicationConfiguration);
  handle('publications.configure', async args => {
    if (!Number.isSafeInteger(args.revision) || args.revision < 0) throw new Error('Reload editor settings before writing.');
    if (!args.value || Object.keys(args.value).some(key => !['enabled', 'host', 'port'].includes(key))) throw new Error('Unknown editor setting.');
    await ctx.settings.update(publicationNamespace, args.value, args.revision);
    await refreshPublications(); check(); return publicationConfiguration();
  });
  handle('publications.status', async () => { await publicationReady; return publications.status(); });
  handle('publications.list', () => publications.list());
  handle('publications.publish', async args => {
    await publicationReady;
    if (!publications.status().running) throw new Error('Start the reading-link server before publishing.');
    return publications.publish(args.input, args.ref, check);
  });
  handle('publications.revoke', args => publications.revoke(args.id, args.version, check));
  handle('publications.remove', args => publications.remove(args.id, args.version, check));
  const syncNamespace = namespace + '-sync';
  const syncSettings = ctx.settings.register(syncNamespace, Schema.object({
    enabled: Schema.boolean().default(false),
    endpoint: Schema.string().max(2000).default(''),
    username: Schema.string().max(500).default(''),
    password: Schema.string().max(8000).role('secret').default(''),
    intervalSeconds: Schema.number().min(15).max(3600).step(1).default(60),
  }), { validate: value => ctx.roveDocuments.validateSyncSettings(value) });
  const sync = documents.syncScope(syncSettings.get());
  const retentionNamespace = namespace + '-retention';
  const retentionSettings = ctx.settings.register(retentionNamespace, Schema.object({
    historyEnabled: Schema.boolean().default(false),
    historyDays: Schema.number().min(1).max(36500).step(1).default(90),
    historyAllLocations: Schema.boolean().default(false),
    keepLatest: Schema.number().min(1).max(1000).step(1).default(20),
    trashEnabled: Schema.boolean().default(false),
    trashDays: Schema.number().min(1).max(36500).step(1).default(30),
    restoredEnabled: Schema.boolean().default(false),
    restoredDays: Schema.number().min(1).max(36500).step(1).default(30),
  }), { validate: value => ctx.roveDocuments.validateRetentionSettings(value) });
  const retention = documents.retentionScope(retentionSettings.get());
  ctx.effect(() => retentionSettings.watch(value => retention.configure(value)));
  ctx.effect(() => () => retention.dispose());
  const retentionConfiguration = () => {
    const descriptor = ctx.settings.describe({ redactSecrets: true }).find(item => item.ns === retentionNamespace);
    if (!descriptor) throw new Error('Editor settings are unavailable.');
    return { value: descriptor.value, revision: descriptor.revision, writable: ctx.settings.writable };
  };
  handle('retention.configuration', retentionConfiguration);
  handle('retention.configure', async args => {
    if (!Number.isSafeInteger(args.revision) || args.revision < 0) throw new Error('Reload editor settings before writing.');
    if (!args.value || Object.keys(args.value).some(key => !['historyEnabled', 'historyDays', 'keepLatest', 'historyAllLocations', 'trashEnabled', 'trashDays', 'restoredEnabled', 'restoredDays'].includes(key))) throw new Error('Unknown editor setting.');
    await ctx.settings.update(retentionNamespace, args.value, args.revision);
    check(); await retention.configure(retentionSettings.get()); return retentionConfiguration();
  });
  handle('retention.status', () => retention.getStatus());
  handle('retention.run', () => retention.run());
  ctx.effect(() => syncSettings.watch(value => sync.configure(value)));
  ctx.effect(() => editorSettings.watch(async (next, previous) => {
    documents.setMarkdownExcludedPaths(next.markdownExcludedPaths);
    if (JSON.stringify(next.libraryFolders) === JSON.stringify(previous.libraryFolders)) return;
    documents.setLibraryFolders(next.libraryFolders);
    await Promise.all([sync.configure(syncSettings.get(), true), retention.configure(retentionSettings.get(), true)]);
  }));
  ctx.effect(() => () => sync.dispose());
  const syncConfiguration = () => {
    const descriptor = ctx.settings.describe({ redactSecrets: true }).find(item => item.ns === syncNamespace);
    if (!descriptor) throw new Error('Editor settings are unavailable.');
    return { value: descriptor.value, hasPassword: !!syncSettings.get().password, revision: descriptor.revision, writable: ctx.settings.writable };
  };
  handle('sync.configuration', syncConfiguration);
  handle('sync.configure', async args => {
    if (!Number.isSafeInteger(args.revision) || args.revision < 0) throw new Error('Reload editor settings before writing.');
    if (!args.value || Object.keys(args.value).some(key => !['enabled', 'endpoint', 'username', 'password', 'intervalSeconds'].includes(key))) throw new Error('Unknown editor setting.');
    const patch = ctx.roveDocuments.syncSettingsPatch(syncSettings.get(), args.value);
    await ctx.settings.update(syncNamespace, patch, args.revision);
    check(); await sync.configure(syncSettings.get()); return syncConfiguration();
  });
  handle('sync.status', () => sync.getStatus());
  handle('sync.run', () => sync.run());
  handle('sync.resolve', args => sync.resolve(args));
  handle('sync.preview', args => sync.preview(args.path));
  handle('sync.review', args => sync.review(args));
  handle('sync.reviewFile', args => { const target = JSON.parse(args.path); return sync.reviewFile(target.id, target.side, target.path, args.offset, args.length); });
  handle('sync.releaseReview', args => sync.releaseReview(args.id).then(() => null));
  handle('sync.originals', () => sync.originals());
  handle('sync.originalFile', args => { const target = JSON.parse(args.path); return sync.originalFile(target.key, target.version, args.offset, args.length); });
  handle('sync.restoreOriginal', args => sync.restoreOriginal(args.key, args.version));
  const libraryHandle = (method, action) => handle(method, args => {
    documents.setLibraryFolders(settings().value.libraryFolders);
    documents.setMarkdownExcludedPaths(settings().value.markdownExcludedPaths);
    return action(args);
  });
  const access = ctx.roveDocuments.accessScope(root, namespace);
  ctx.effect(() => () => access.dispose());
  const sharingNamespace = namespace + '-sharing';
  const sharingSettings = ctx.settings.register(sharingNamespace, Schema.object({
    enabled: Schema.boolean().default(false),
    host: Schema.union(['127.0.0.1', '0.0.0.0']).default('127.0.0.1'),
    port: Schema.number().min(0).max(65535).step(1).default(0),
    https: Schema.union([null, Schema.object({ hostname: Schema.string().required(), certificateFile: Schema.string().required(), privateKeyFile: Schema.string().required() })]).default(null),
  }), { validate: value => ctx.roveDocuments.validateSharingSettings(value) });
  const sharing = ctx.roveDocuments.sharingScope(access);
  ctx.effect(() => () => sharing.dispose());
  const sharingConfiguration = () => {
    const descriptor = ctx.settings.describe({ redactSecrets: true }).find(item => item.ns === sharingNamespace);
    if (!descriptor) throw new Error('Editor settings are unavailable.');
    return { value: descriptor.value, revision: descriptor.revision, writable: ctx.settings.writable };
  };
  const startSharing = async () => {
    const configured = sharingConfiguration();
    const status = await sharing.configure(sharingSettings.get());
    if (live && status.running && configured.value.port === 0 && ctx.settings.writable) {
      try { await ctx.settings.update(sharingNamespace, { port: status.port }, configured.revision); }
      catch { await sharing.configure({ ...sharingSettings.get(), enabled: false }); throw new Error('Document-sharing settings changed. Refresh before starting the server.'); }
    }
    return status;
  };
  let sharingReady = Promise.resolve();
  const refreshSharing = () => { sharingReady = sharingReady.catch(() => undefined).then(startSharing); sharingReady.catch(() => undefined); return sharingReady; };
  refreshSharing();
  ctx.effect(() => sharingSettings.watch(() => refreshSharing()));
  handle('sharing.configuration', sharingConfiguration);
  handle('sharing.configure', async args => {
    if (!Number.isSafeInteger(args.revision) || args.revision < 0) throw new Error('Reload editor settings before writing.');
    if (!args.value || Object.keys(args.value).some(key => !['enabled', 'host', 'port', 'https'].includes(key))) throw new Error('Unknown editor setting.');
    await ctx.settings.update(sharingNamespace, args.value, args.revision);
    await refreshSharing(); check(); return sharingConfiguration();
  });
  handle('sharing.status', async () => { await sharingReady; return sharing.status(); });
  handle('sharing.document', async args => {
    await sharingReady; check();
    if (!sharing.status().running) return false;
    const grants = await access.list(); check();
    return grants.some(grant => grant.path === args.path && !grant.revoked && grant.expiresAt > Date.now()
      && (grant.documentId === undefined || grant.documentId === args.documentId));
  });
  libraryHandle('access.list', () => access.list());
  libraryHandle('access.create', args => access.create(args.input, check));
  libraryHandle('access.resources.preview', args => access.previewResources(args.path, args.fileVersion));
  libraryHandle('access.resources.replace', args => access.replaceResources(args.id, args.version, args.fileVersion, args.resources, check));
  libraryHandle('access.update', args => access.update(args.id, args.version, args.input, check));
  handle('access.revoke', args => access.revoke(args.id, args.version, check));
  handle('access.remove', args => access.remove(args.id, args.version, check).then(() => null));
  const web = ctx.roveDocuments.webScope();
  ctx.effect(() => () => web.dispose());
  handle('notes.webPage', args => web.fetch(args.id, args.href));
  handle('notes.webImage', args => web.image(args.id, args.href));
  handle('notes.cancelWebPage', args => { web.cancel(args.id); return null; });
  const selectionRequests = ctx.roveDocuments.agentScope(root);
  ctx.effect(() => () => selectionRequests.dispose());
  handle('notes.agentBegin', args => selectionRequests.begin(args));
  handle('notes.agentPoll', args => selectionRequests.poll(args.id));
  handle('notes.agentForget', args => selectionRequests.forget(args.id));
  libraryHandle('notes.list', () => documents.list(true));
  libraryHandle('notes.search', args => documents.search(args));
  libraryHandle('library.search', args => documents.searchLibrary(args));
  libraryHandle('files.searchReuse', args => documents.searchMarkdownReuse(args));
  libraryHandle('files.createMarkdown', args => documents.createMarkdown(args.title, args.folder, check));
  handle('files.openReuse', args => documents.openMarkdownReuse(args.path, args.version));
  libraryHandle('files.captureReuse', args => documents.captureMarkdownReuse(args));
  libraryHandle('files.useTemplate', args => documents.instantiateMarkdownTemplate(args.path, args.version, args.title));
  libraryHandle('files.useConvertedTemplate', args => documents.instantiateConvertedTemplate(args.source, args.version, args.text, args.title));
  handle('files.prepareFragment', args => documents.prepareMarkdownFragment(args.path, args.version, args.destination));
  handle('files.history', args => documents.sourceFileHistory(args.path, args.offset));
  handle('files.historyRevision', args => documents.sourceFileRevision(args.path, args.key));
  handle('files.checkpointHistory', args => documents.checkpointSourceFile(args.path, args.text, args.version));
  handle('files.prepareHistoryRestore', args => documents.prepareSourceRestore(args));
  libraryHandle('library.resolveLink', args => documents.resolveLibraryLink(args));
  libraryHandle('library.previewLink', args => documents.previewLibraryLink(args));
  libraryHandle('library.createLinkedMarkdown', args => documents.createLinkedMarkdown(args.link, args.path, check));
  libraryHandle('notes.resolveLink', args => documents.resolveLink(args.id));
  libraryHandle('notes.backlinks', args => documents.backlinks(args.id, args.offset, args.limit));
  libraryHandle('notes.folders', () => documents.folders());
  libraryHandle('notes.createFolder', args => documents.createFolder(args.path));
  handle('notes.relocate', args => documents.relocate(args.path, args.version, args.destination));
  handle('notes.trash', () => documents.trash());
  handle('trash.previewCleanup', args => documents.previewTrashRetention(args.olderThanDays, args.scope));
  handle('trash.pendingCleanup', () => documents.pendingTrashCleanup());
  handle('trash.clean', args => documents.cleanTrash(args.preview, args.selected, check));
  handle('trash.resumeCleanup', args => documents.resumeTrashCleanup(args.key, check));
  handle('notes.trashDocument', args => documents.trashDocument(args.path, args.version));
  handle('notes.restoreTrash', args => documents.restoreTrash(args.key, args.version, args.destination));
  libraryHandle('library.previewTrash', args => documents.previewTrashSelection(args.paths));
  libraryHandle('library.trashSelection', args => documents.trashSelection(args.files));
  libraryHandle('library.previewExternalFolder', args => documents.previewExternalFolder(args.from, args.to));
  libraryHandle('library.previewExternalMove', args => documents.previewExternalMove(args.from, args.to, args.version, args.rebase));
  libraryHandle('library.previewMove', args => documents.previewLibraryMove(args.paths, args.folder));
  libraryHandle('library.previewFolderMove', args => documents.previewFolderMove(args.from, args.to));
  libraryHandle('library.previewAttachmentRename', args => documents.previewAttachmentRename(args.path, args.version, args.name));
  const configureMovedFolders = async (before, after, commit) => {
    const current = settings(), folders = current.value.libraryFolders;
    if (JSON.stringify(folders) !== JSON.stringify(before) && JSON.stringify(folders) !== JSON.stringify(after)) throw new Error('Library folders changed. Restore the reviewed settings before continuing this move.');
    if (JSON.stringify(before) !== JSON.stringify(after) && JSON.stringify(folders) !== JSON.stringify(after)) {
      if (!current.writable) throw new Error('Library folder settings must be writable before moving this folder.');
      if (commit) await ctx.settings.update(namespace, { libraryFolders: after }, current.revision);
    }
    if (commit) documents.setLibraryFolders(after);
  };
  libraryHandle('library.applyMove', args => documents.applyLibraryMove(args.key, configureMovedFolders));
  libraryHandle('library.resumeMove', args => documents.resumeLibraryMove(args.key, configureMovedFolders));
  handle('library.moveRecoveries', () => documents.libraryMoveRecoveries());
  handle('library.moveOriginal', args => documents.libraryMoveOriginal(args.key, args.index));
  handle('library.moveCaptured', args => documents.libraryMoveCaptured(args.key, args.index, args.offset, args.length));
  handle('library.folderMoveOriginal', args => documents.folderMoveOriginal(args.key, args.index, args.captured, args.offset, args.length));
  handle('files.restoreTrash', args => documents.restoreMarkdownTrash(args.key, args.version, args.destination));
  handle('files.trashCaptured', args => documents.capturedMarkdownTrash(args.key, args.offset, args.length));
  handle('files.trashRetained', args => documents.retainedMarkdownTrash(args.key, args.variant, args.offset, args.length, args.version));
  handle('history.previewCleanup', args => documents.previewHistoryRetention(args.path, args.options));
  handle('history.retained', args => documents.retainedHistories(args.offset));
  handle('history.retainedVersions', args => documents.retainedHistoryVersions(args.namespace, args.offset));
  libraryHandle('history.previewRetained', args => documents.previewRetainedVersion(args));
  libraryHandle('history.restoreRetained', args => documents.restoreRetainedVersion(args, check));
  handle('history.clean', args => documents.cleanHistory(args.preview, args.selected, check));
  handle('history.pendingCleanup', () => documents.pendingHistoryCleanup());
  handle('history.resumeCleanup', args => documents.resumeHistoryCleanup(args.key, check));
  handle('notes.history', args => documents.history(args.path));
  handle('notes.historyRevision', args => documents.historyRevision(args.path, args.key));
  handle('notes.restoreRevision', args => documents.restoreRevision(args.path, args.key, args.historyVersion, args.version));
  libraryHandle('notes.create', args => documents.create(args.title, args.document, args.folder));
  libraryHandle('notes.importBundle', args => documents.importBundle(args.ref, args.folder, check));
  handle('notes.resumeBundleImport', args => documents.resumeBundleImport(args.key, check));
  handle('notes.bundleImports', () => documents.bundleImportRecoveries());
  handle('notes.open', args => documents.open(args.path));
  handle('notes.observe', args => documents.observe(args.documents));
  handle('notes.save', args => documents.save(args.path, args.document, args.version));
  libraryHandle('notes.previewBlockTransfer', args => documents.previewBlockTransfer(args));
  handle('notes.applyBlockTransfer', args => documents.applyBlockTransfer(args.key));
  handle('notes.resumeBlockTransfer', args => documents.resumeBlockTransfer(args.key));
  handle('notes.undoBlockTransfer', args => documents.undoBlockTransfer(args.key));
  handle('notes.redoBlockTransfer', args => documents.redoBlockTransfer(args.key));
  handle('notes.blockTransferHistory', () => documents.blockTransferHistory());
  handle('notes.blockTransferOriginal', args => documents.blockTransferOriginal(args.key, args.path));
  libraryHandle('notes.importAsset', args => documents.importAsset(args.ref, args.mediaType, args.folder));
  handle('notes.asset', args => documents.asset(args.path, args.offset, args.length));
  libraryHandle('notes.attachments', args => documents.attachmentLibrary(args.paths));
  handle('notes.restoreAttachmentTrash', args => documents.restoreAttachmentTrash(args.key, args.variant));
  handle('notes.attachmentTrashFile', args => { const [key, variant] = String(args.path).split('/'); return documents.attachmentTrashFile(key, variant, args.offset, args.length); });
  handle('notes.restoreAsset', args => documents.restoreAsset(args.path, args.ref, args.mediaType));
  handle('notes.inspectAsset', args => documents.inspectAsset(args.path));
  handle('notes.repairAsset', args => documents.repairAsset(args.path, args.version, args.digest, args.ref, args.mediaType));
  handle('notes.resumeAssetRepair', args => documents.resumeAssetRepair(args.key));
  handle('notes.preservedAsset', args => documents.preservedAsset(args.path, args.offset, args.length));
  handle('files.resource', args => documents.sourceResource(args.path, args.offset, args.length));
  handle('files.asset', args => documents.sourceAsset(args.path, args.offset, args.length));
  libraryHandle('files.previewMove', args => documents.previewMarkdownMove(args.path, args.version, args.destination));
  handle('files.applyMove', args => documents.applyMarkdownMove(args.key));
  handle('files.resumeMove', args => documents.resumeMarkdownMove(args.key));
  handle('files.moveRecoveries', () => documents.markdownMoveRecoveries());
  handle('files.moveOriginal', args => documents.markdownMoveOriginal(args.key, args.index));
  handle('files.moveCaptured', args => documents.markdownMoveCaptured(args.key, args.offset, args.length));
  handle('settings', settings);
  handle('configure', async args => {
    if (!Number.isSafeInteger(args.revision) || args.revision < 0) throw new Error('Reload editor settings before writing.');
    if (!args.value || Object.keys(args.value).some(key => !['fontFamily', 'fontSize', 'lineWrapping', 'lineNumbers', 'tabSize', 'insertSpaces', 'highlightLine', 'foldGutter', 'background', 'foreground', 'language', 'documentFontFamily', 'documentFontSize', 'documentLineHeight', 'documentWidth', 'autoSave', 'libraryFolders', 'markdownExcludedPaths', 'propertyDefinitions'].includes(key))) throw new Error('Unknown editor setting.');
    if ('propertyDefinitions' in args.value) ctx.roveDocuments.validatePropertyDefinitions(args.value.propertyDefinitions);
    if ('libraryFolders' in args.value) await documents.validateLibraryFolders(args.value.libraryFolders);
    if ('markdownExcludedPaths' in args.value) ctx.roveDocuments.validateMarkdownExcludedPaths(args.value.markdownExcludedPaths);
    if ('propertyDefinitions' in args.value) {
      await ctx.settings.mutate(namespace, Object.entries(args.value).map(([key, value]) => ({ op: 'set', path: [key], value })), args.revision);
    } else await ctx.settings.update(namespace, args.value, args.revision);
    check(); return settings();
  });
  handle('browse', async args => {
    const directory = await target(args.path || '.');
    const items = await ctx.fs.listDir(directory);
    check();
    const base = await ctx.fs.resolve(root);
    const entries = items.filter(item => (item.type === 'directory' || item.type === 'file') && ctx.fs.contains(base, item.target))
      .sort((a, b) => Number(b.type === 'directory') - Number(a.type === 'directory') || a.name.localeCompare(b.name));
    return { entries: entries.slice(0, 500).map(item => ({ name: item.name, type: item.type })), truncated: entries.length > 500 };
  });
  const readFile = async args => {
    const file = await target(args.path);
    const before = await ctx.fs.stat(file);
    if (!before) {
      if (!args.create) throw new Error('The file does not exist. Choose New file to create it.');
      return { path: args.path, text: '', version: null };
    }
    if (args.create) throw new Error('The file already exists. Open it instead.');
    if (before.type !== 'file') throw new Error('Choose a regular text file.');
    const bytes = await ctx.fs.readBytes(file, undefined, maxBytes);
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    if (text.includes('\u0000')) throw new Error('Binary files cannot be edited.');
    const after = await ctx.fs.stat(file);
    check();
    if (before.version !== after?.version) throw new Error('The file changed while reading. Open it again.');
    const fileIdentity = await documents.fileIdentity(args.path, after.version);
    check(); return { path: args.path, text, version: after.version, ...(fileIdentity ? { fileIdentity } : {}) };
  };
  handle('open', readFile);
  handle('files.observe', async args => {
    const result = await documents.observeSourceFiles(args.documents, path => readFile({ path }));
    check(); return result;
  });
  handle('save', async args => {
    if (typeof args.text !== 'string' || new TextEncoder().encode(args.text).length > maxBytes || args.text.includes('\u0000')) throw new Error('Expected UTF-8 text up to 1 MiB.');
    if (args.version !== null && (typeof args.version !== 'string' || !args.version)) throw new Error('Open the file before saving.');
    await target(args.path);
    // The original provider owns atomic publication and stale-version refusal.
    const result = await documents.saveSourceFile(args.path, args.text, args.version);
    check(); return result;
  });
} };
