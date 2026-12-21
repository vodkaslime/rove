return { inject: ['slots', 'locale', 'roveMailUi'], async apply(ctx) {
  const request = async (method, args = {}) => {
    const response = await host.call(method, args);
    if (!response.ok) throw Object.assign(new Error(response.message), { code: response.code });
    return response.value;
  };
  const info = await request('info');
  const mail = ctx.roveMailUi.create(info, request);
  const translate = ctx.locale.bind('rove');
  ctx.effect(() => () => mail.dispose());
  ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: info.viewId, label: () => translate('Mail'), locale: 'rove', registrant: '@rove/mail' }, props => React.createElement(ctx.roveMailUi.View, { ...props, mail })));
} };
