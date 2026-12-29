return { inject: ['slots', 'locale', 'settingsScope'], async apply(ctx) {
  const info = await host.call('info', {});
  const namespace = info.namespace;
  const settings = ctx.settingsScope.bind({ namespace });
  const h = React.createElement, translate = ctx.locale.bind('rove');
  const useSettings = () => React.useSyncExternalStore(changed => settings.subscribe(changed), () => settings.getSnapshot());

  styles.insert(`
    .rove-agent-reactions-settings { display: grid; gap: 14px; width: min(100%, 560px); max-width: 560px; color: var(--dsw-alias-label-primary); }
    .rove-agent-reactions-settings h2, .rove-agent-reactions-settings h3, .rove-agent-reactions-settings p { margin: 0; }
    .rove-agent-reactions-settings header { display: grid; gap: 5px; padding: 2px 0 4px; }
    .rove-agent-reactions-settings header h2 { font-size: 17px; font-weight: 650; letter-spacing: -.01em; }
    .rove-agent-reactions-settings p, .rove-agent-reactions-settings small { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.5; }
    .rove-agent-reactions-settings .card { display: grid; gap: 10px; padding: 14px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); }
    .rove-agent-reactions-settings .card-heading { display: flex; align-items: flex-start; gap: 12px; justify-content: space-between; }
    .rove-agent-reactions-settings .card-heading h3 { font-size: 13px; font-weight: 620; }
    .rove-agent-reactions-settings .card-heading p { margin-top: 3px; max-width: 480px; }
    .rove-agent-reactions-settings .status { flex: 0 0 auto; padding: 3px 7px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 10px; white-space: nowrap; }
    .rove-agent-reactions-settings fieldset { display: grid; gap: 12px; border: 0; margin: 0; padding: 0; min-width: 0; }
    .rove-agent-reactions-settings label { display: grid; gap: 6px; font-size: 12px; }
    .rove-agent-reactions-settings label > small { margin-top: -2px; }
    .rove-agent-reactions-settings input { box-sizing: border-box; min-height: 32px; width: 100%; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; padding: 6px 8px; }
    .rove-agent-reactions-settings input:focus-visible { outline: 1px solid var(--dsw-alias-brand-text); outline-offset: 1px; }
    .rove-agent-reactions-settings details { border-top: 1px solid var(--dsw-alias-border-l1); padding-top: 10px; }
    .rove-agent-reactions-settings details > summary { display: flex; align-items: center; justify-content: space-between; gap: 8px; cursor: pointer; list-style: none; color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 560; }
    .rove-agent-reactions-settings details > summary::-webkit-details-marker { display: none; }
    .rove-agent-reactions-settings details > summary::after { content: '›'; color: var(--dsw-alias-label-tertiary); font-size: 16px; transform: rotate(90deg); }
    .rove-agent-reactions-settings details:not([open]) > summary::after { transform: rotate(0deg); }
    .rove-agent-reactions-settings .advanced-body { display: grid; gap: 12px; padding-top: 12px; }
    .rove-agent-reactions-settings .advanced-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
    .rove-agent-reactions-settings .advanced-grid label { min-width: 0; }
    .rove-agent-reactions-settings .saved { color: var(--dsw-alias-label-secondary); font-size: 11px; }
    .rove-agent-reactions-settings [role='alert'] { color: var(--dsw-alias-status-error-text, #b42318); }
    @media (max-width: 560px) { .rove-agent-reactions-settings .advanced-grid { grid-template-columns: 1fr; } }
  `);

  function Preferences({ t }) {
    const snapshot = useSettings(), value = snapshot.value;
    const [busy, setBusy] = React.useState(false), [error, setError] = React.useState('');
    const [saved, setSaved] = React.useState(false);
    const save = async (field, next) => {
      setBusy(true); setError(''); setSaved(false);
      try { await settings.set(field, next); setSaved(true); }
      catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
      finally { setBusy(false); }
    };
    return h('section', { className: 'rove-agent-reactions-settings', 'aria-label': t('Active mode') },
      h('header', null,
        h('h2', null, t('Active mode')),
        h('p', null, t('When this module is enabled, the Agent can notice important events in your modules and follow up with a useful next step.'))),
      !value ? h('p', { role: 'status' }, t('Loading settings…')) : h(React.Fragment, null,
        h('fieldset', { disabled: busy || !snapshot.writable },
          h('div', { className: 'card' },
            h('div', { className: 'card-heading' },
              h('div', null, h('h3', null, t('Active mode is on')), h('p', null, t('Turn this module off from Modules when you want the Agent to stay quiet.'))),
              h('span', { className: 'status' }, t('On'))),
            h('p', null, t('The Agent never interrupts a running turn. New observations are queued until it is safe to continue.'))
          ),
          h('details', null,
            h('summary', null, t('Advanced limits')),
            h('div', { className: 'advanced-body' },
              h('p', { className: 'subtle' }, t('These limits keep repeated events from creating noise or using unnecessary model tokens.')),
              h('div', { className: 'advanced-grid' },
                h('label', null, t('Events per minute'), h('input', { type: 'number', min: 1, max: 60, step: 1, value: value.maxEventsPerMinute, onChange: event => void save('maxEventsPerMinute', event.target.valueAsNumber) })),
                h('label', null, t('Repeat cooldown (seconds)'), h('input', { type: 'number', min: 0, max: 3600, step: 1, value: Math.round(value.cooldownMs / 1000), onChange: event => void save('cooldownMs', event.target.valueAsNumber * 1000) })),
                h('label', null, t('Maximum event detail'), h('input', { type: 'number', min: 128, max: 4096, step: 1, value: value.maxExcerptLength, onChange: event => void save('maxExcerptLength', event.target.valueAsNumber) }))
              )
            )
          )
        ),
        saved && h('p', { className: 'saved', role: 'status' }, t('Saved locally')),
        snapshot.writable === false && h('p', { role: 'status' }, t('Settings are read-only.')),
        error && h('p', { role: 'alert' }, error)
      )
    );
  }
  ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: namespace, label: () => translate('Active mode'), locale: 'rove', order: 44 }, Preferences));
} };
