return { inject: ['roveSearch', 'locale', 'slots'], async apply(ctx) {
  const { root } = await host.call('info', {}), search = ctx.roveSearch, h = React.createElement;
  ctx.effect(() => ctx.locale.register('example.searchable-status', {
    en: { title: 'Local status', editor: 'Editor available', shell: 'Shell available', hint: 'Search this view with Ctrl/⌘ F, or find it from app search.' },
    zh: { title: '本地状态', editor: '编辑器可用', shell: 'Shell 可用', hint: '使用 Ctrl/⌘ F 搜索此视图，或从应用搜索中查找。' },
  }));
  const t = ctx.locale.bind('example.searchable-status'), rows = ['editor', 'shell'];
  search.register({ id: 'example:status', moduleId: 'searchable-status', workspaceRoot: root, viewIds: ['example:status-view'], label: () => t('title'),
    search({ query, signal }) {
      signal.throwIfAborted();
      return { items: rows.filter(id => t(id).toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(id => ({ id, title: t(id), location: t('title'),
        async reveal(signal) {
          await search.navigate({ kind: 'view', id: 'example:status-view' }, signal);
          for (let attempt = 0; attempt < 100; attempt++) {
            signal.throwIfAborted();
            const row = document.querySelector('[data-example-status="' + id + '"]');
            if (row?.getClientRects().length) { row.focus(); row.scrollIntoView({ block: 'nearest' }); return; }
            await new Promise(resolve => setTimeout(resolve, 20));
          }
          throw new Error('The search destination is unavailable.');
        },
      })) };
    },
  });
  const subscribe = ctx.locale.subscribe, snapshot = ctx.locale.getSnapshot;
  function View() {
    React.useSyncExternalStore(subscribe, snapshot);
    const element = React.useRef(null);
    React.useEffect(() => search.bindView({ id: 'example:status-view', workspaceRoot: root, element: element.current, providerIds: ['example:status'], label: () => t('title') }), []);
    return h('section', { ref: element, tabIndex: -1, style: { padding: 18, color: 'var(--dsw-alias-label-primary)' } },
      h('h2', { style: { fontSize: 15 } }, t('title')), h('p', null, t('hint')),
      rows.map(id => h('p', { key: id, tabIndex: 0, 'data-example-status': id }, t(id))));
  }
  ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: 'example:status-view', label: () => t('title') }, View));
} }
