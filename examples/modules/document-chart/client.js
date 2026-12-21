const messages = {
  en: { title: 'Local chart', description: 'An editable chart stored in this document.', edit: 'Edit chart', name: 'Chart title', values: 'Chart values',
    help: 'One label and number per line, separated by a comma.', save: 'Apply chart', cancel: 'Cancel', invalid: 'Enter 1–20 labels and finite, nonnegative numbers.',
    changed: 'The chart changed or is no longer editable. Reopen its settings.', snapshot: 'Saved values', initial: 'Sample chart', build: 'Build', test: 'Test', bundle: 'Bundle' },
  zh: { title: '本地图表', description: '可编辑的图表，数据保存在当前文档中。', edit: '编辑图表', name: '图表标题', values: '图表数据',
    help: '每行一个标签和数值，用英文逗号分隔。', save: '应用图表', cancel: '取消', invalid: '请输入 1–20 组标签和有限的非负数值。',
    changed: '图表已更改或无法继续编辑，请重新打开设置。', snapshot: '已保存的数值', initial: '示例图表', build: '构建', test: '测试', bundle: '打包' },
};
return { inject: ['roveEditor', 'locale'], async apply(ctx) {
  const { workspaceId } = await host.call('info', {});
  const locale = 'rove.example.document-chart.' + workspaceId;
  ctx.effect(() => ctx.locale.register(locale, messages));
  const t = ctx.locale.bind(locale), h = React.createElement;
  const summary = (title, values) => title + '\n' + values.map(row => row.label + ': ' + row.value).join('\n');
  function Chart({ block, language, editable, update }) {
    // The editor re-renders providers when the application language changes.
    const value = block.props;
    if (value.version !== 1 || !Array.isArray(value.values) || !value.values.length || value.values.length > 20
      || value.values.some(row => !row || typeof row.label !== 'string' || !Number.isFinite(row.value) || row.value < 0)) throw new Error('Unsupported chart data.');
    const [draft, setDraft] = React.useState(null), [error, setError] = React.useState('');
    const start = () => { setDraft({ title: value.title, values: value.values.map(row => row.label + ', ' + row.value).join('\n'), source: JSON.stringify(value) }); setError(''); };
    const apply = event => {
      event.preventDefault();
      if (draft.source !== JSON.stringify(value)) { setError(t('changed')); return; }
      const rows = draft.values.trim().split('\n').map(line => { const split = line.lastIndexOf(','); return { label: line.slice(0, split).trim(), value: split < 0 || !line.slice(split + 1).trim() ? NaN : Number(line.slice(split + 1).trim()) }; });
      if (!draft.title.trim() || rows.length > 20 || rows.some(row => !row.label || row.label.length > 60 || !Number.isFinite(row.value) || row.value < 0)) { setError(t('invalid')); return; }
      if (update({ props: { title: draft.title, values: rows }, text: summary(draft.title, rows) })) { setDraft(null); setError(''); }
      else setError(t('changed'));
    };
    const maximum = Math.max(1, ...value.values.map(row => row.value));
    return h('figure', { style: { margin: 0, padding: 12, border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 4 } },
      h('figcaption', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10, fontSize: 13 } },
        h('strong', { style: { flex: '1 1 120px' } }, value.title), editable && h('button', { type: 'button', onClick: start, style: { whiteSpace: 'nowrap', flexShrink: 0 } }, t('edit'))),
      h('div', { role: 'img', 'aria-label': summary(value.title, value.values) },
        value.values.map((row, index) => h('div', { key: index, style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: '4px 8px', marginBottom: 12, fontSize: 12 } },
          h('span', null, row.label), h('span', { style: { fontVariantNumeric: 'tabular-nums' } }, String(row.value)),
          h('div', { style: { gridColumn: '1 / -1', height: 6, background: 'var(--dsw-alias-border-l1)', borderRadius: 2, overflow: 'hidden' } },
            h('div', { style: { height: '100%', width: row.value / maximum * 100 + '%', background: 'var(--dsw-alias-brand-primary)', opacity: 0.8 } }))))),
      h('small', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 11 } }, t('snapshot')),
      draft && editable && h('form', { onSubmit: apply, style: { display: 'grid', gap: 8, marginTop: 12 } },
        h('label', null, t('name'), h('input', { 'aria-label': t('name'), maxLength: 120, value: draft.title, onChange: event => setDraft({ ...draft, title: event.target.value }), style: { width: '100%', boxSizing: 'border-box' } })),
        h('label', null, t('values'), h('textarea', { 'aria-label': t('values'), rows: Math.min(8, value.values.length + 1), maxLength: 4096, value: draft.values, onChange: event => setDraft({ ...draft, values: event.target.value }), style: { width: '100%', boxSizing: 'border-box', resize: 'vertical' } })),
        h('small', null, t('help')), error && h('p', { role: 'alert' }, error),
        h('div', { style: { display: 'flex', gap: 8 } }, h('button', { type: 'submit' }, t('save')), h('button', { type: 'button', onClick: () => setDraft(null) }, t('cancel')))));
  }
  ctx.effect(() => ctx.roveEditor.registerDocumentBlock({ workspaceId, type: 'rove-example.chart', label: t('title'), description: t('description'),
    create() { const title = t('initial'), values = [{ label: t('build'), value: 40 }, { label: t('test'), value: 65 }, { label: t('bundle'), value: 25 }]; return { props: { version: 1, title, values }, text: summary(title, values) }; },
    render: Chart,
  }));
} };
