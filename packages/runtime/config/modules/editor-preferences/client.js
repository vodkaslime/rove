return { inject: ['slots', 'locale', 'roveEditor'], async apply(ctx) {
  const scope = await host.call('info', {});
  const PreferencesPanel = ctx.roveEditor.Preferences;
  const translate = ctx.locale.bind('rove');
  ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace',
    id: moduleName + '-preferences', label: () => translate('Editor preferences') + ' · ' + moduleName, locale: 'rove', registrant: moduleName },
    function Preferences(props) { return React.createElement(PreferencesPanel, { ...props, scope }); }));
} };
