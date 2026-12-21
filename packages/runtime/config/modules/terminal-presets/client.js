const messages = {
  en: {
    title: 'Terminal presets', preset: 'Saved preset', fresh: 'New preset', name: 'Preset name',
    save: 'Save preset', apply: 'Apply preset', remove: 'Delete preset', reload: 'Reload',
    scope: 'Applies to all terminals on this Host. Applied settings remain when this module is disabled.',
    select: 'Choose the settings to include. Unchecked fields stay unchanged.',
    fontFamily: 'Font family', fontSize: 'Font size', cursorStyle: 'Cursor style', cursorBlink: 'Blinking cursor',
    background: 'Background', foreground: 'Text color', cursor: 'Cursor color',
    block: 'Block', bar: 'Bar', underline: 'Underline', on: 'On', off: 'Off', theme: 'Theme', inherited: 'Empty colors follow the theme.',
    loading: 'Loading presets…', empty: 'No saved presets', saved: 'Preset saved.', applied: 'Preset applied.',
    deleted: 'Preset deleted.', failed: 'Could not finish. Reload to check current settings before trying again.',
    unavailable: 'Terminal settings are unavailable on this Host.', include: 'Include {field}',
    unsaved: 'Save your changes before applying.', readOnly: 'Settings are read-only.',
  },
  zh: {
    title: '终端预设', preset: '已保存的预设', fresh: '新建预设', name: '预设名称',
    save: '保存预设', apply: '应用预设', remove: '删除预设', reload: '重新加载',
    scope: '影响此 Host 上的所有终端。停用此模块会保留已应用的设置。',
    select: '选择要包含的设置。未勾选的字段保持不变。',
    fontFamily: '字体', fontSize: '字号', cursorStyle: '光标样式', cursorBlink: '光标闪烁',
    background: '背景', foreground: '文字颜色', cursor: '光标颜色',
    block: '方块', bar: '竖线', underline: '下划线', on: '开启', off: '关闭', theme: '跟随主题', inherited: '颜色留空时跟随主题。',
    loading: '正在加载预设…', empty: '尚无预设', saved: '预设已保存。', applied: '预设已应用。',
    deleted: '预设已删除。', failed: '未能完成。请重新加载以检查当前设置，然后重试。',
    unavailable: '此 Host 的终端设置不可用。', include: '包含{field}',
    unsaved: '请先保存修改，再应用预设。', readOnly: '设置为只读。',
  },
};
return { inject: ['slots', 'locale'], apply(ctx) {
  const locale = 'rove.module.presets.' + moduleName;
  ctx.effect(() => ctx.locale.register(locale, messages));
  const translate = ctx.locale.bind(locale);
  function Presets({ t }) {
    const h = React.createElement;
    const [snapshot, setSnapshot] = React.useState(null);
    const [selected, setSelected] = React.useState('');
    const [name, setName] = React.useState('');
    const [values, setValues] = React.useState({});
    const [dirty, setDirty] = React.useState(false);
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState('');
    const [notice, setNotice] = React.useState('');
    const generation = React.useRef(0);
    const act = async (method, args, after) => {
      const ticket = ++generation.current;
      setBusy(true); setError(''); setNotice('');
      try {
        const reply = await host.call(method, args || {});
        if (!reply.ok) throw new Error(reply.message);
        const next = reply.value;
        if (generation.current !== ticket) return;
        setSnapshot(next); if (after) after(next);
      } catch (failure) { if (generation.current === ticket) setError(String(failure.message || failure)); }
      finally { if (generation.current === ticket) setBusy(false); }
    };
    React.useEffect(() => { void act('read'); return () => { generation.current++; }; }, []);
    const pick = (id, next = snapshot) => {
      const preset = next && next.presets[id];
      setSelected(id); setName(preset ? preset.name : '');
      setValues(preset ? { ...preset.values } : {}); setDirty(false); setNotice('');
    };
    const change = (key, value) => { setValues(previous => ({ ...previous, [key]: value })); setDirty(true); setNotice(''); };
    const current = key => ['background', 'foreground', 'cursor'].includes(key)
      ? snapshot.terminal.value.colors[key] || null : snapshot.terminal.value[key];
    const labelStyle = { display: 'grid', gap: 6, minWidth: 0 };
    const controls = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 };
    return h('section', { 'aria-label': t('title'), style: { padding: 16, height: '100%', overflow: 'auto', boxSizing: 'border-box', display: 'grid', alignContent: 'start', gap: 14 } },
      h('header', { style: controls }, h('strong', null, t('title')),
        h('button', { disabled: busy, onClick: () => act('read', {}, next => pick(next.presets[selected] ? selected : '', next)) }, t('reload'))),
      h('p', { style: { margin: 0, color: 'var(--dsw-alias-label-secondary)', fontSize: 12 } }, t('scope')),
      !snapshot ? h('p', { role: 'status' }, t('loading')) : h(React.Fragment, null,
        h('label', { style: labelStyle }, t('preset'), h('select', { 'aria-label': t('preset'), disabled: busy, value: selected, onChange: event => pick(event.target.value) },
          h('option', { value: '' }, t('fresh')),
          ...Object.entries(snapshot.presets).map(([id, preset]) => h('option', { key: id, value: id }, preset.name)))),
        !snapshot.writable && h('p', { role: 'status' }, t('readOnly')),
        !snapshot.terminal ? h('p', { role: 'status' }, t('unavailable')) : h('form', { onSubmit: event => {
          event.preventDefault();
          const id = selected || 'preset-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
          void act('save', { id, name: name.trim(), values, revision: snapshot.revision }, next => { pick(id, next); setNotice('saved'); });
        }, style: { display: 'grid', gap: 14 } },
          h('label', { style: labelStyle }, t('name'), h('input', { required: true, maxLength: 80, value: name, disabled: busy || !snapshot.writable, onChange: event => { setName(event.target.value); setDirty(true); setNotice(''); } })),
          h('p', { style: { margin: 0, fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, t('select')),
          h('div', { style: { display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))' } },
            ...['fontFamily', 'fontSize', 'cursorStyle', 'cursorBlink', 'background', 'foreground', 'cursor'].map(key => {
              const included = Object.prototype.hasOwnProperty.call(values, key);
              const value = included ? values[key] : current(key);
              const input = { 'aria-label': t(key), disabled: busy || !snapshot.writable || !included, value: value === null ? '' : value,
                onChange: event => change(key, key === 'fontSize' ? (event.target.value === '' ? '' : Number(event.target.value)) : event.target.value || null) };
              return h('div', { key, style: labelStyle },
                h('label', { style: controls }, h('input', { type: 'checkbox', checked: included, disabled: busy || !snapshot.writable,
                  'aria-label': t('include', { field: t(key) }), onChange: event => {
                    if (event.target.checked) change(key, current(key));
                    else { setValues(previous => { const next = { ...previous }; delete next[key]; return next; }); setDirty(true); }
                  } }), t(key)),
                key === 'cursorStyle' ? h('select', input, ...['block', 'bar', 'underline'].map(option => h('option', { key: option, value: option }, t(option))))
                  : key === 'cursorBlink' ? h('select', { 'aria-label': t(key), value: String(!!value), disabled: input.disabled, onChange: event => change(key, event.target.value === 'true') }, h('option', { value: 'true' }, t('on')), h('option', { value: 'false' }, t('off')))
                    : h('input', { ...input, type: key === 'fontSize' ? 'number' : 'text',
                      ...(key === 'fontSize' ? { required: true, min: 8, max: 32, step: 1 }
                        : key === 'fontFamily' ? { required: true, maxLength: 256 }
                          : { pattern: '#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})', placeholder: t('theme'), spellCheck: false }) }));
            })),
          h('small', { style: { color: 'var(--dsw-alias-label-secondary)' } }, t('inherited')),
          h('div', { style: controls },
            h('button', { type: 'submit', disabled: busy || !snapshot.writable || !name.trim() || !Object.keys(values).length || !!selected && !dirty }, t('save')),
            h('button', { type: 'button', disabled: busy || !snapshot.writable || !selected || dirty || !snapshot.presets[selected], onClick: () => act('apply', { id: selected, revision: snapshot.revision, terminalRevision: snapshot.terminal.revision }, () => setNotice('applied')) }, t('apply')),
            selected && h('button', { type: 'button', disabled: busy || !snapshot.writable, onClick: () => act('remove', { id: selected, revision: snapshot.revision }, next => { pick('', next); setNotice('deleted'); }) }, t('remove'))),
          dirty && selected && h('small', null, t('unsaved')))),
      notice && h('p', { role: 'status', style: { margin: 0 } }, t(notice)),
      error && h('div', { role: 'alert' }, h('p', null, t('failed')), h('pre', { style: { whiteSpace: 'pre-wrap', fontSize: 12 } }, error)));
  }
  ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: moduleName + '-presets', label: () => translate('title') + ' · ' + moduleName, locale, registrant: moduleName }, Presets));
} };
