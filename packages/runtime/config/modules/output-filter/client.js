const messages = {
  en: { title: 'Output filter', contains: 'Include text', excludes: 'Exclude text', caseSensitive: 'Match case', limit: 'Maximum lines',
    save: 'Save filter', reload: 'Reload', sample: 'Sample text', preview: 'Try saved filter', saved: 'Filter saved.',
    help: 'Literal text matching. Output inspectors can share this filter. Saving changes affects its next use.',
    count: '{matched} matching lines out of {total}', truncated: 'The result limit was reached.',
    error: 'Could not finish. Reload to check current settings before trying again.', loading: 'Loading filter…', readOnly: 'Settings are read-only.' },
  zh: { title: '输出过滤器', contains: '包含文本', excludes: '排除文本', caseSensitive: '区分大小写', limit: '最多显示行数',
    save: '保存过滤器', reload: '重新加载', sample: '示例文本', preview: '试用已保存的过滤器', saved: '过滤器已保存。',
    help: '按字面文本匹配。多个输出查看器可共享此过滤器，保存后在下次使用时生效。',
    count: '共 {total} 行，匹配 {matched} 行', truncated: '已达到结果行数上限。',
    error: '未能完成。请重新加载以检查当前设置，然后重试。', loading: '正在加载过滤器…', readOnly: '设置为只读。' },
};
return { inject: ['slots', 'locale'], apply(ctx) {
  const locale = 'rove.module.filter.' + moduleName;
  ctx.effect(() => ctx.locale.register(locale, messages));
  const translate = ctx.locale.bind(locale);
  function Filter({ t }) {
    const h = React.createElement;
    const [snapshot, setSnapshot] = React.useState(null), [draft, setDraft] = React.useState(null);
    const [sample, setSample] = React.useState(''), [result, setResult] = React.useState(null);
    const [busy, setBusy] = React.useState(false), [error, setError] = React.useState(''), [saved, setSaved] = React.useState(false);
    const generation = React.useRef(0);
    const call = async (method, args, update) => {
      const ticket = ++generation.current; setBusy(true); setError(''); setSaved(false);
      try { const reply = await host.call(method, args || {}); if (!reply.ok) throw new Error(reply.message); if (ticket === generation.current) update(reply.value); }
      catch (failure) { if (ticket === generation.current) setError(String(failure.message || failure)); }
      finally { if (ticket === generation.current) setBusy(false); }
    };
    const reload = () => call('read', {}, value => { setSnapshot(value); setDraft(value.value); setResult(null); });
    React.useEffect(() => { void reload(); return () => { generation.current++; }; }, []);
    const change = (key, value) => { setDraft(previous => ({ ...previous, [key]: value })); setSaved(false); setResult(null); };
    const label = { display: 'grid', gap: 6 };
    return h('section', { 'aria-label': t('title'), style: { padding: 16, height: '100%', overflow: 'auto', boxSizing: 'border-box', display: 'grid', gap: 14, alignContent: 'start' } },
      h('header', { style: { display: 'flex', gap: 12, alignItems: 'center' } }, h('strong', null, t('title')), h('button', { disabled: busy, onClick: reload }, t('reload'))),
      h('p', { style: { margin: 0, fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, t('help')),
      !draft ? h('p', { role: 'status' }, t('loading')) : h('form', { style: { display: 'grid', gap: 12 }, onSubmit: event => {
        event.preventDefault(); void call('save', { value: draft, revision: snapshot.revision }, value => { setSnapshot(value); setDraft(value.value); setSaved(true); setResult(null); });
      } },
        ...['contains', 'excludes'].map(key => h('label', { key, style: label }, t(key), h('input', { maxLength: 256, value: draft[key], disabled: busy || !snapshot.writable, onChange: event => change(key, event.target.value) }))),
        h('label', { style: { display: 'flex', gap: 8 } }, h('input', { type: 'checkbox', checked: draft.caseSensitive, disabled: busy || !snapshot.writable, onChange: event => change('caseSensitive', event.target.checked) }), t('caseSensitive')),
        h('label', { style: label }, t('limit'), h('input', { type: 'number', min: 1, max: 1000, step: 1, required: true, value: draft.limit, disabled: busy || !snapshot.writable, onChange: event => change('limit', event.target.value === '' ? '' : Number(event.target.value)) })),
        h('button', { type: 'submit', disabled: busy || !snapshot.writable || JSON.stringify(draft) === JSON.stringify(snapshot.value), style: { justifySelf: 'start' } }, t('save')),
        !snapshot.writable && h('p', { role: 'status' }, t('readOnly'))),
      h('label', { style: label }, t('sample'), h('textarea', { rows: 4, maxLength: 131072, value: sample, onChange: event => { setSample(event.target.value); setResult(null); }, style: { resize: 'vertical', fontFamily: 'monospace' } })),
      h('button', { disabled: busy || !snapshot, style: { justifySelf: 'start' }, onClick: () => call('preview', { text: sample }, setResult) }, t('preview')),
      result && h('div', null, h('p', { role: 'status' }, t('count', result)), result.truncated && h('p', null, t('truncated')),
        h('pre', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, result.lines.map(line => line.number + '  ' + line.text).join('\n'))),
      saved && h('p', { role: 'status' }, t('saved')),
      error && h('div', { role: 'alert' }, h('p', null, t('error')), h('pre', { style: { whiteSpace: 'pre-wrap' } }, error)));
  }
  ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: moduleName + '-filter', label: () => translate('title') + ' · ' + moduleName, locale, registrant: moduleName }, Filter));
} };
