return { inject: ['slots', 'locale', 'roveMemoUi', 'fileUpload'], async apply(ctx) {
  const request = async (method, args = {}) => {
    const response = await host.call(method, args);
    if (!response.ok) throw Object.assign(new Error(response.message), { code: response.code, current: response.current });
    return response.value;
  };
  const info = await request('info');
  const memo = ctx.roveMemoUi.create(info, request, async (file, signal) => {
    const result = await ctx.fileUpload.upload(info.sessionId, file, file.name, signal);
    if (!result.ok) throw new Error(result.error.message);
    return result.value.file;
  });
  const View = ctx.roveMemoUi.View, Reminders = ctx.roveMemoUi.Reminders;
  const translate = ctx.locale.bind('rove');
  ctx.effect(() => () => memo.dispose());
  ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: info.viewId, label: () => translate('Memos'), locale: 'rove', registrant: '@rove/memo' },
    props => React.createElement(View, { ...props, memo })));
  ctx.slots.inject('rove.status', () => ctx.slots.register({ name: 'rove.status', id: info.viewId + '-reminders', locale: 'rove' },
    props => React.createElement(Reminders, { ...props, memo })));
} };
