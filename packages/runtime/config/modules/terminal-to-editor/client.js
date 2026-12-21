return { inject: ['slots', 'locale', 'roveEditor'], async apply(ctx) {
  const CapturePanel = ctx.roveEditor.Capture;
  const request = async (method, args = {}) => {
    const result = await host.call(method, args);
    if (!result.ok) throw new Error(result.message);
    return result.value;
  };
  const translate = ctx.locale.bind('rove');
  const sourceType = 'rove.terminal-output.' + moduleName;
  const scope = await request('list');
  ctx.effect(() => ctx.roveEditor.registerTerminalOutput({ workspaceId: scope.workspaceId, root: scope.root, type: sourceType, name: moduleName }, request));
  ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace',
    id: moduleName + '-capture', label: () => translate('Terminal to editor') + ' · ' + moduleName, locale: 'rove', registrant: moduleName },
    function Capture(props) { return React.createElement(CapturePanel, { ...props, request, sourceType }); }));
} };
