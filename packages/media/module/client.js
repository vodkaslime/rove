return { inject: ['slots', 'locale', 'roveMediaUi', 'fileUpload', 'sessions'], async apply(ctx) {
  const request = async (method, args = {}) => {
    const response = await host.call(method, args);
    if (!response.ok) throw new Error(response.message);
    return response.value;
  };
  const selection = ctx.sessions.list.getSnapshot();
  const sessionId = selection.currentAddress?.parentSessionId || selection.current;
  if (!sessionId) throw new Error('Choose an owning conversation.');
  const info = await request('info', { sessionId });
  const player = await ctx.roveMediaUi.create(info, request, async (file, signal) => {
    const result = await ctx.fileUpload.upload(info.sessionId, file, file.name, signal);
    if (!result.ok) throw new Error(result.error.message);
    return result.value.file;
  });
  ctx.effect(() => () => player.dispose());
  const View = ctx.roveMediaUi.View, Mini = ctx.roveMediaUi.Mini, Preferences = ctx.roveMediaUi.Preferences;
  const translate = ctx.locale.bind('rove');
  ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: info.viewId, label: () => translate('Media player'), locale: 'rove', registrant: '@rove/media' }, props => React.createElement(View, { ...props, player })));
  ctx.slots.inject('rove.status', () => ctx.slots.register({ name: 'rove.status', id: info.viewId + '-playing', locale: 'rove' }, props => React.createElement(Mini, { ...props, player })));
  ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: info.viewId + '-settings', label: () => translate('Media player'), locale: 'rove', order: 42 }, props => React.createElement(Preferences, { ...props, player })));
} };
