const messages = {
  en: { title: 'Output inspector', terminal: 'Terminal source', command: 'Command', filter: 'Output filter',
    choose: 'Choose…', reload: 'Reload sources', refresh: 'Read output', loading: 'Loading sources…',
    noFilter: 'Create or enable an Output filter module, then reload sources.',
    noCommand: 'Run a command in a supported shell, then reload sources. Command history may be unavailable.',
    count: '{matched} matching lines out of {total}', clipped: 'Source output is bounded and may be incomplete.',
    limited: 'The filter result limit was reached.', source: 'Original output', captured: 'Captured', cwd: 'Directory',
    failed: 'Could not read output. Check the selected source and filter, then reload.',
    help: 'Reads the selected command without sending terminal input. Reload sources after restarting the app or changing modules.',
    running: 'Running', succeeded: 'Succeeded', failure: 'Failed', unknown: 'Status unknown', empty: 'No lines match this filter.' },
  zh: { title: '输出查看器', terminal: '终端来源', command: '命令', filter: '输出过滤器',
    choose: '请选择…', reload: '重新加载来源', refresh: '读取输出', loading: '正在加载来源…',
    noFilter: '请创建或启用输出过滤器模块，然后重新加载来源。',
    noCommand: '请在支持的 shell 中运行命令，然后重新加载来源。命令历史可能不可用。',
    count: '共 {total} 行，匹配 {matched} 行', clipped: '来源输出长度有限，内容可能不完整。',
    limited: '已达到过滤结果行数上限。', source: '原始输出', captured: '采集时间', cwd: '目录',
    failed: '未能读取输出。请检查选中的来源与过滤器，然后重新加载。',
    help: '只读取选中命令，不向终端发送输入。重启应用或切换模块后，请重新加载来源。',
    running: '运行中', succeeded: '成功', failure: '失败', unknown: '状态未知', empty: '没有匹配的行。' },
};
return { inject: ['slots', 'locale'], apply(ctx) {
  const locale = 'rove.module.output.' + moduleName;
  ctx.effect(() => ctx.locale.register(locale, messages));
  const translate = ctx.locale.bind(locale);
  const request = async (method, args) => {
    const reply = await host.call(method, args);
    if (!reply.ok) throw new Error(reply.message);
    return reply.value;
  };
  function Inspector({ t }) {
    const h = React.createElement;
    const [sources, setSources] = React.useState(null), [terminal, setTerminal] = React.useState('');
    const [commands, setCommands] = React.useState([]), [command, setCommand] = React.useState(''), [filter, setFilter] = React.useState('');
    const [output, setOutput] = React.useState(null), [busy, setBusy] = React.useState(false), [error, setError] = React.useState('');
    const generation = React.useRef(0);
    const action = async run => {
      const ticket = ++generation.current; setBusy(true); setError(''); setOutput(null);
      try { const commit = await run(); if (ticket === generation.current) commit(); }
      catch (failure) { if (ticket === generation.current) setError(String(failure.message || failure)); }
      finally { if (ticket === generation.current) setBusy(false); }
    };
    const reload = () => action(async () => {
      const next = await request('list', {});
      const found = next.terminals.some(row => row.id === terminal);
      const items = found ? await request('commands', { terminalId: terminal }) : [];
      return () => { setSources(next); setCommands(items); if (!found) setTerminal('');
        if (!items.some(row => row.id === command)) setCommand('');
        if (!next.filters.some(row => row.key === filter)) setFilter(''); };
    });
    React.useEffect(() => { void reload(); return () => { generation.current++; }; }, []);
    const terminalChanged = id => action(async () => {
      const items = id ? await request('commands', { terminalId: id }) : [];
      return () => { setTerminal(id); setCommands(items); setCommand(''); };
    });
    const status = value => value.status === 'running' ? 'running'
      : value.exitCode !== undefined ? value.exitCode === 0 ? 'succeeded' : 'failure'
        : value.succeeded !== undefined ? value.succeeded ? 'succeeded' : 'failure' : 'unknown';
    const labelStyle = { display: 'grid', gap: 6, minWidth: 0 };
    return h('section', { 'aria-label': t('title'), style: { padding: 16, height: '100%', overflow: 'auto', boxSizing: 'border-box', display: 'grid', alignContent: 'start', gap: 14 } },
      h('header', { style: { display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' } }, h('strong', null, t('title')), h('button', { disabled: busy, onClick: reload }, t('reload'))),
      h('p', { style: { margin: 0, color: 'var(--dsw-alias-label-secondary)', fontSize: 12 } }, t('help')),
      !sources ? h('p', { role: 'status' }, t('loading')) : h(React.Fragment, null,
        h('label', { style: labelStyle }, t('terminal'), h('select', { 'aria-label': t('terminal'), disabled: busy, value: terminal, onChange: event => terminalChanged(event.target.value) },
          h('option', { value: '' }, t('choose')), ...sources.terminals.map(row => h('option', { key: row.id, value: row.id }, row.name)))),
        h('label', { style: labelStyle }, t('command'), h('select', { 'aria-label': t('command'), disabled: busy || !terminal, value: command, onChange: event => { setCommand(event.target.value); setOutput(null); } },
          h('option', { value: '' }, t('choose')), ...commands.slice().reverse().map(row => h('option', { key: row.id, value: row.id }, row.command + ' · ' + t(status(row)))))),
        !commands.length && terminal && h('p', { role: 'status' }, t('noCommand')),
        h('label', { style: labelStyle }, t('filter'), h('select', { 'aria-label': t('filter'), disabled: busy, value: filter, onChange: event => { setFilter(event.target.value); setOutput(null); } },
          h('option', { value: '' }, t('choose')), ...sources.filters.map(row => h('option', { key: row.key, value: row.key }, row.name)))),
        !sources.filters.length && h('p', { role: 'status' }, t('noFilter')),
        h('button', { disabled: busy || !terminal || !command || !filter, style: { justifySelf: 'start' }, onClick: () => action(async () => {
          const result = await request('read', { terminalId: terminal, commandId: command, filterKey: filter }); return () => setOutput(result);
        }) }, t('refresh'))),
      output && h('div', null,
        h('p', { role: 'status' }, t('count', output.result)),
        h('p', { style: { fontSize: 12, overflowWrap: 'anywhere' } }, output.capture.command.command + ' · ' + t(status(output.capture.command))),
        h('p', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, t('captured') + ': ' + output.capture.capturedAt),
        output.capture.command.cwd && h('p', { style: { fontSize: 12, overflowWrap: 'anywhere' } }, t('cwd') + ': ' + output.capture.command.cwd),
        output.capture.truncated && h('p', null, t('clipped')),
        output.result.truncated && h('p', null, t('limited')),
        !output.result.lines.length && h('p', null, t('empty')),
        h('pre', { 'data-output-lines': true, style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontVariantNumeric: 'tabular-nums' } }, output.result.lines.map(line => line.number + '  ' + line.text).join('\n')),
        h('details', null, h('summary', null, t('source')), h('pre', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, output.capture.text))),
      error && h('div', { role: 'alert' }, h('p', null, t('failed')), h('pre', { style: { whiteSpace: 'pre-wrap' } }, error)));
  }
  ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: moduleName + '-output', label: () => translate('title') + ' · ' + moduleName, locale, registrant: moduleName }, Inspector));
} };
