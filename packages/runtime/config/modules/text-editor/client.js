return { inject: ['slots', 'locale', 'roveEditor', 'settingsScope', 'fileUpload'], async apply(ctx) {
  const request = async (method, args = {}) => {
    const result = await host.call(method, args);
    if (!result.ok) throw new Error(result.message);
    return result.value;
  };
  const info = await request('info');
  const editor = ctx.roveEditor.create(info, request, async file => {
    const result = await ctx.fileUpload.upload(info.sessionId, file, file.name);
    if (!result.ok) throw new Error(result.error.message);
    return result.value.file;
  });
  const EditorPanel = ctx.roveEditor.Editor;
  ctx.effect(() => async () => { await editor.prepareStop(); await editor.documents.dispose(); editor.dispose(); });
  const settings = ctx.settingsScope.bind({ namespace: info.namespace });
  const synchronize = () => {
    const snapshot = settings.getSnapshot();
    if (snapshot.status === 'ready' && snapshot.value && snapshot.revision !== undefined)
      editor.adoptSettings({ value: snapshot.value, revision: snapshot.revision, writable: snapshot.writable });
  };
  ctx.effect(() => settings.subscribe(synchronize));
  synchronize();
  const translate = ctx.locale.bind('rove');
  ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace',
    id: moduleName + '-editor', label: () => translate('Text editor') + ' · ' + moduleName, locale: 'rove', registrant: moduleName },
    function Editor(props) { return React.createElement(EditorPanel, { ...props, editor }); }));
} };
