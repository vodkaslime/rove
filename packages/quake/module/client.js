return { inject: ['slots', 'locale', 'settingsScope'], async apply(ctx) {
  const { namespace, root } = await host.call('info', {});
  const settings = ctx.settingsScope.bind({ namespace });
  const h = React.createElement, translate = ctx.locale.bind('rove');
  const useSettings = () => React.useSyncExternalStore(changed => settings.subscribe(changed), () => settings.getSnapshot());
  const frames = strength => {
    const amplitude = { light: 2, medium: 4, strong: 8 }[strength] ?? 4;
    return [[0, 0], [-1, -.4], [1, .5], [-.65, .3], [.5, -.3], [-.25, .15], [.1, 0], [0, 0]]
      .map(([x, y]) => ({ x: x * amplitude, y: y * amplitude }));
  };
  styles.insert(`
    .rove-quake-settings { display: grid; gap: 20px; max-width: 460px; }
    .rove-quake-settings h2, .rove-quake-settings p { margin: 0; }
    .rove-quake-settings header { display: grid; gap: 8px; }
    .rove-quake-settings p { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.6; }
    .rove-quake-settings fieldset { display: grid; gap: 16px; border: 0; padding: 0; margin: 0; min-width: 0; }
    .rove-quake-field { display: grid; gap: 6px; font-size: 12px; }
    .rove-quake-settings select { box-sizing: border-box; width: 100%; padding: 7px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 4px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; }
    .rove-quake-settings option { background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); }
    .rove-quake-settings select:focus-visible { outline: 1px solid var(--dsw-alias-label-secondary); outline-offset: -1px; }
    .rove-quake-preview { display: flex; align-items: center; gap: 20px; padding: 8px; }
    .rove-quake-sample { width: 100px; height: 64px; flex-shrink: 0; border-radius: 6px; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); padding: 10px; box-sizing: border-box; }
    .rove-quake-sample i { display: block; width: 44px; height: 3px; margin: 7px 0; background: var(--dsw-alias-label-tertiary); }
    .rove-quake-sample i:first-child { width: 24px; background: var(--dsw-alias-brand-text); }
    .rove-quake-sample i:last-child { width: 32px; }
    @supports (appearance: base-select) {
      .rove-quake-settings select, .rove-quake-settings select::picker(select) { appearance: base-select; }
      .rove-quake-settings select::picker(select) { margin-block-start: 4px; padding: 3px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 4px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); box-shadow: var(--dsw-elevation-prominent); }
      .rove-quake-settings select::picker-icon { color: var(--dsw-alias-label-secondary); }
      .rove-quake-settings option { min-height: 28px; padding: 5px 8px; border-radius: 3px; }
      .rove-quake-settings option:is(:hover, :focus-visible) { background: var(--dsw-alias-interactive-bg-hover); outline: none; }
      .rove-quake-settings option:checked { background: var(--dsw-alias-interactive-bg-active); }
      .rove-quake-settings option::checkmark { color: var(--dsw-alias-brand-text); }
    }
  `);
  function Effects({ workspaceRoot, motion }) {
    const snapshot = useSettings(), value = snapshot.value;
    React.useEffect(() => {
      if (workspaceRoot !== root || snapshot.status !== 'ready' || !value) return;
      let stop, live = true;
      const shake = source => {
        stop?.();
        stop = motion.play({ scope: value.scope, source, frames: frames(value.strength), duration: 160 });
      };
      // Only the current workspace provides this optional service. The original
      // dynamic facade exposes provide/get; callers need no event-bus internals.
      const offRequest = ctx.provide('roveQuake', {
        shake(request) {
          if (live && request.workspaceRoot === root) shake(request.source);
        },
      });
      const offTerminal = ctx.on('rove/terminal-enter', event => {
        if (value.enterTrigger === 'off' || event.workspaceRoot !== root) return;
        const source = [...document.querySelectorAll('[data-terminal-id]')].find(node => node.dataset.terminalId === event.terminalId);
        if (source) shake(source);
      });
      const enter = event => {
        if (value.enterTrigger !== 'all' || event.key !== 'Enter' || !event.isTrusted || event.repeat || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey) return;
        const source = event.composedPath().find(node => node instanceof HTMLElement);
        // Terminal publishes its accepted input separately; never double-trigger.
        if (!source || source.closest('[data-terminal-id]')) return;
        const editable = source.isContentEditable || source instanceof HTMLTextAreaElement && !source.readOnly && !source.disabled
          || source instanceof HTMLInputElement && !source.readOnly && !source.disabled && ['text', 'search', 'email', 'url', 'tel', 'password', 'number'].includes(source.type);
        if (editable) shake(source);
      };
      // Capture before rich editors consume Enter. Observe only: no cancellation,
      // focus changes, text inspection or changes to the module's keyboard behavior.
      window.addEventListener('keydown', enter, true);
      return () => { live = false; offRequest(); offTerminal(); window.removeEventListener('keydown', enter, true); stop?.(); };
    }, [workspaceRoot, motion, snapshot.status, value?.scope, value?.strength, value?.enterTrigger]);
    return null;
  }
  function Preferences({ t }) {
    const id = React.useId(), sample = React.useRef(null), animation = React.useRef(null);
    const snapshot = useSettings(), value = snapshot.value;
    const [busy, setBusy] = React.useState(false), [error, setError] = React.useState('');
    const [reduced, setReduced] = React.useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
    React.useEffect(() => {
      const media = matchMedia('(prefers-reduced-motion: reduce)');
      const stop = () => animation.current?.cancel();
      const change = () => { setReduced(media.matches); stop(); };
      media.addEventListener('change', change);
      window.addEventListener('blur', stop); document.addEventListener('visibilitychange', stop);
      return () => { stop(); media.removeEventListener('change', change); window.removeEventListener('blur', stop); document.removeEventListener('visibilitychange', stop); };
    }, []);
    const preview = () => {
      animation.current?.cancel();
      if (reduced || document.hidden || !document.hasFocus() || !sample.current) return;
      const next = sample.current.animate(frames(value.strength).map(({ x, y }) => ({ translate: `${x}px ${y}px` })), { duration: 160 });
      animation.current = next;
      next.onfinish = () => next.cancel();
    };
    const save = async (field, next) => {
      setBusy(true); setError('');
      try {
        await settings.set(field, next);
        if (settings.getSnapshot().value?.[field] !== next) throw new Error('The Host did not accept the change.');
      } catch { setError(t('Quake settings could not be saved. Check the connection and try again.')); }
      finally { setBusy(false); }
    };
    return h('section', { className: 'rove-quake-settings', 'aria-label': t('Quake'), 'data-quake-settings': namespace },
      h('header', null, h('h2', null, t('Quake')), h('p', null, t('A brief shake across your workspace, from any module.'))),
      !value ? h('p', { role: 'status' }, t('Loading settings…')) : h(React.Fragment, null,
        h('div', { className: 'rove-quake-preview' },
          h('div', { className: 'rove-quake-sample', ref: sample, 'aria-hidden': true }, h('i'), h('i'), h('i')),
          h('button', { type: 'button', onClick: preview, disabled: reduced }, t('Preview shake'))),
        h('fieldset', { disabled: busy || !snapshot.writable },
          h('div', { className: 'rove-quake-field' }, h('label', { htmlFor: id + '-enter' }, t('Shake on Enter')),
            h('select', { id: id + '-enter', value: value.enterTrigger, onChange: event => void save('enterTrigger', event.target.value) },
              h('option', { value: 'all' }, t('All module inputs')), h('option', { value: 'terminal' }, t('Terminal only')), h('option', { value: 'off' }, t('Off')))),
          h('div', { className: 'rove-quake-field' }, h('label', { htmlFor: id + '-scope' }, t('Shake area')),
            h('select', { id: id + '-scope', value: value.scope, onChange: event => void save('scope', event.target.value) },
              h('option', { value: 'app' }, t('Whole app')), h('option', { value: 'pane' }, t('Current pane')))),
          h('div', { className: 'rove-quake-field' }, h('label', { htmlFor: id + '-strength' }, t('Shake strength')),
            h('select', { id: id + '-strength', value: value.strength, onChange: event => void save('strength', event.target.value) },
              h('option', { value: 'light' }, t('Light shake')), h('option', { value: 'medium' }, t('Medium shake')), h('option', { value: 'strong' }, t('Strong shake')))))),
      reduced && h('p', { role: 'status' }, t('Quake is paused while reduced motion is enabled.')),
      h('p', null, t('Changes save automatically for this workspace. Disable Quake from Modules to stop it.')),
      value && !snapshot.writable && h('p', { role: 'status' }, t('Settings are read-only.')),
      error && h('p', { role: 'alert' }, error));
  }
  ctx.slots.inject('rove.workspace.effects', () => ctx.slots.register({ name: 'rove.workspace.effects', id: namespace, locale: 'rove' }, Effects));
  ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: namespace, label: () => translate('Quake'), locale: 'rove', order: 41 }, Preferences));
} };
