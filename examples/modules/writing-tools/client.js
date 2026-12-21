return { inject: ['roveEditor', 'locale', 'slots'], async apply(ctx) {
  const service = ctx.roveEditor, locale = ctx.locale;
  const { workspaceId } = await host.call('info', {});
  const t = locale.bind('rove'), h = React.createElement;
  // Guarded service properties must be captured once to retain React identity.
  const SelectionAction = service.SelectionAction, subscribe = service.subscribe, getSnapshot = service.getSnapshot;
  const subscribeLocale = locale.subscribe, getLocale = locale.getSnapshot;
  ctx.effect(() => {
    const sheet = document.createElement('style');
    sheet.textContent = `.rove-writing-tools { box-sizing: border-box; max-width: 680px; padding: 20px; color: var(--dsw-alias-label-primary); font-size: 13px; }
      .rove-writing-tools > header { font-size: 15px; margin-bottom: 12px; }
      .rove-writing-tools > p { line-height: 1.6; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
      .rove-writing-tools > label { display: grid; gap: 6px; margin-block: 16px; }
      .rove-writing-tools > label > select, :is(.rove-writing-tools, .rove-writing-tools-actions) > button { max-width: 100%; min-height: 30px; padding: 5px 9px; font: inherit; color: inherit; background: transparent; border: 1px solid var(--dsw-alias-border-l1); border-radius: 4px; }
      :is(.rove-writing-tools, .rove-writing-tools-actions) > button { cursor: pointer; }
      :is(.rove-writing-tools, .rove-writing-tools-actions) > button:disabled { opacity: .5; cursor: default; }
      .rove-writing-tools > label > select:focus-visible, :is(.rove-writing-tools, .rove-writing-tools-actions) > button:focus-visible { outline: 1px solid currentColor; outline-offset: 2px; }
      .rove-writing-tools > blockquote { margin: 16px 0; padding: 0 0 0 12px; border-inline-start: 2px solid var(--dsw-alias-border-l1); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 240px; overflow-y: auto; }
      .rove-writing-tools > blockquote p { color: inherit; margin-block: 8px; }
      .rove-writing-tools-actions { display: flex; flex-wrap: wrap; gap: 8px; }`;
    document.head.appendChild(sheet); return () => sheet.remove();
  });
  function Companion() {
    const editors = React.useSyncExternalStore(subscribe, getSnapshot).filter(editor => editor.workspaceId === workspaceId);
    React.useSyncExternalStore(subscribeLocale, getLocale);
    const [id, setId] = React.useState(''), [selection, setSelection] = React.useState(null), [review, setReview] = React.useState(null), [error, setError] = React.useState('');
    const editor = editors.find(editor => editor.id === (id || editors[0]?.id));
    const capture = () => {
      setError(''); setSelection(null);
      try {
        const next = service.readSelection(editor.id);
        if (!next) setError(t('Select text before using an editor extension.'));
        else setSelection(next);
      } catch (error) { setError(t(error.message)); }
    };
    return h('section', { className: 'rove-writing-tools', 'aria-label': t('Writing tools') },
      h('header', null, h('strong', null, t('Writing tools'))),
      h('p', null, t('Select text in an editor, then capture it here.')),
      h('label', null, t('Editor module'), h('select', { 'aria-label': t('Editor module'), value: editor?.id || '', onChange: event => { setId(event.target.value); setSelection(null); setError(''); } },
        !editors.length && h('option', { value: '' }, t('Choose…')),
        editors.map(editor => h('option', { key: editor.id, value: editor.id }, editor.name)))),
      !editors.length && h('p', null, t('Create or enable a Text editor module first.')),
      h('button', { disabled: !editor, onClick: capture }, t('Capture selection')),
      error && h('p', { role: 'alert' }, error),
      selection && h(React.Fragment, null,
        h('p', null, selection.path || t('Untitled')),
        h('blockquote', { 'aria-label': t('Selected text') }, selection.parts.map(part => h('p', { key: part.id }, part.text))),
        h('div', { className: 'rove-writing-tools-actions' }, ['uppercase', 'length'].map(action => h('button', { key: action, disabled: !editor || editor.id !== selection.editorId,
          onClick: () => setReview({ selection, actionId: 'writing-tools.' + action }) }, t(action === 'uppercase' ? 'Uppercase selection' : 'Selection length'))))),
      review && h(SelectionAction, { ...review, close: () => setReview(null) }));
  }
  ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: 'writing-tools', label: 'writing-tools' }, Companion));
  const plain = value => typeof value === 'string' ? value : Array.isArray(value) ? value.map(plain).join('')
    : value && typeof value === 'object' ? typeof value.text === 'string' ? value.text : value.rows ? value.rows.map(row => row.cells.map(plain).join('\t')).join('\n') : plain(value.content) : '';
  const blocks = rows => rows.map(block => plain(block.content) + (block.children?.length ? '\n' + blocks(block.children) : '')).join('\n\n');
  let withdraw = [];
  const register = () => {
    withdraw.forEach(stop => stop());
    const add = (id, kind, label, description, run) => service.registerEditorExtension({ workspaceId, id: 'writing-tools.' + id, kind,
      label: t(label), description: t(description), surfaces: ['document', 'markdown'], run });
    withdraw = [
      add('uppercase', 'action', 'Uppercase selection', 'Convert selected text to uppercase.', context => ({ kind: 'replace', summary: t('Uppercase the selected text.'), parts: context.parts.map(part => ({ id: part.id, text: part.text.toLocaleUpperCase(context.language) })) })),
      add('length', 'action', 'Selection length', 'Count characters without changing the document.', context => ({ kind: 'message', text: t('{count} characters selected.', { count: context.parts.reduce((size, part) => size + Array.from(part.text).length, 0) }) })),
      add('heading', 'transform', 'Add document heading', 'Insert the document title as a heading.', context => {
        const summary = t('Add a heading to the document.');
        if (context.surface === 'document') return { kind: 'operations', summary, operations: [{ kind: 'insert', after: null,
          blocks: [{ id: crypto.randomUUID(), type: 'heading', props: { level: 1 }, content: [{ type: 'text', text: context.title, styles: {} }] }] }] };
        const raw = context.source, bom = raw.startsWith('\ufeff') ? '\ufeff' : '', eol = /\r?\n/.exec(raw)?.[0] || '\n';
        const body = raw.slice(bom.length), frontmatter = /^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)(?:\r?\n|$)/.exec(body)?.[0] || '';
        const offset = bom.length + frontmatter.length;
        return { kind: 'replace', summary, parts: [{ id: context.parts[0].id, text: raw.slice(0, offset) + (frontmatter && !frontmatter.endsWith('\n') ? eol : '') + '# ' + context.title.replace(/[\r\n]/g, ' ') + eol + eol + raw.slice(offset) }] };
      }),
      add('text', 'exporter', 'Plain text export', 'Export readable text to an independent file.', context => ({ kind: 'file', name: 'document.txt', mediaType: 'text/plain;charset=utf-8',
        data: context.surface === 'document' ? context.title + '\n\n' + blocks(context.document.blocks) : context.source })),
    ];
  };
  ctx.effect(() => {
    let active = true, language = locale.getSnapshot().active;
    register();
    const stop = locale.subscribe(() => {
      const next = locale.getSnapshot().active;
      if (active && next !== language) { language = next; register(); }
    });
    return () => { active = false; stop(); withdraw.forEach(dispose => dispose()); };
  });
} };
