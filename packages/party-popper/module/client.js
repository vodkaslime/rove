return { inject: ['slots', 'locale', 'settingsScope'], async apply(ctx) {
  const { namespace, root } = await host.call('info', {});
  const settings = ctx.settingsScope.bind({ namespace });
  const h = React.createElement, translate = ctx.locale.bind('rove');
  const useSettings = () => React.useSyncExternalStore(changed => settings.subscribe(changed), () => settings.getSnapshot());

  styles.insert(`
    .rove-party-popper-layer {
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      pointer-events: none;
      overflow: visible;
      contain: layout style paint;
    }
    .rove-party-popper-confetti {
      position: absolute;
      left: 0;
      top: 0;
      width: var(--rove-party-popper-size);
      height: var(--rove-party-popper-length);
      border-radius: 2px;
      background: var(--rove-party-popper-color);
      box-shadow: 0 0 7px color-mix(in srgb, var(--rove-party-popper-color) 52%, transparent);
      opacity: 0;
      transform-origin: 50% 50%;
      animation: rove-party-popper-burst var(--rove-party-popper-duration) cubic-bezier(.16,.72,.24,1) var(--rove-party-popper-delay) forwards;
      will-change: transform, opacity;
    }
    .rove-party-popper-confetti[data-shape="dot"] { border-radius: 50%; }
    .rove-party-popper-confetti[data-shape="diamond"] { transform-origin: 50% 50%; border-radius: 1px; }
    @keyframes rove-party-popper-burst {
      0% { opacity: 0; transform: translate3d(var(--rove-party-popper-x), var(--rove-party-popper-y), 0) rotate(0deg) scale(.35); }
      9% { opacity: 1; }
      68% { opacity: .92; }
      100% { opacity: 0; transform: translate3d(calc(var(--rove-party-popper-x) + var(--rove-party-popper-dx)), calc(var(--rove-party-popper-y) + var(--rove-party-popper-dy)), 0) rotate(var(--rove-party-popper-rotate)) scale(1); }
    }
    .rove-party-popper-settings { display: grid; gap: 20px; max-width: 460px; }
    .rove-party-popper-settings h2, .rove-party-popper-settings p { margin: 0; }
    .rove-party-popper-settings header { display: grid; gap: 8px; }
    .rove-party-popper-settings p { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.6; }
    .rove-party-popper-settings fieldset { display: grid; gap: 16px; border: 0; padding: 0; margin: 0; min-width: 0; }
    .rove-party-popper-field { display: grid; gap: 6px; font-size: 12px; }
    .rove-party-popper-settings select { box-sizing: border-box; width: 100%; padding: 7px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 4px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; }
    .rove-party-popper-settings option { background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); }
    .rove-party-popper-settings select:focus-visible { outline: 1px solid var(--dsw-alias-label-secondary); outline-offset: -1px; }
    .rove-party-popper-preview { display: flex; align-items: center; padding: 8px; }
    .rove-party-popper-palette-preview { display: flex; gap: 5px; align-items: center; margin-top: 2px; }
    .rove-party-popper-palette-preview span { width: 18px; height: 8px; border-radius: 999px; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dsw-alias-label-primary) 14%, transparent); }
    @media (prefers-reduced-motion: reduce) { .rove-party-popper-confetti { animation: none; display: none; } }
  `);

  const colors = {
    // Opaque primary confetti: the familiar carnival party-popper look.
    classic: ['#e63946', '#2563eb', '#f6c945', '#159a62', '#f97316', '#fffaf0'],
    // Fluorescent pink and violet paper for club and late-night celebrations.
    neon: ['#ff2e93', '#ff5ac8', '#e000ff', '#a855f7', '#7c3aed', '#f0abfc'],
    // Soft matte paper for birthdays, showers and daytime celebrations.
    pastel: ['#ff9fb2', '#ffc38b', '#ffe58a', '#a8e6cf', '#9dd9ff', '#cdb4ff'],
    // Foil strips: gold, silver, copper and champagne with a dark foil anchor.
    metallic: ['#f4c95d', '#d7dce5', '#c87941', '#fff0cf', '#929baa', '#343943'],
    // Mineral and jewel tones built around brown, blue and green.
    jewel: ['#7c3f2c', '#a16207', '#2455c3', '#0f766e', '#15803d', '#86a34a'],
    // Editorial black-tie palette; warm white keeps it visible on dark themes.
    monochrome: ['#fffdf5', '#e2e6ed', '#aeb7c5', '#697386', '#3d4654'],
  };
  const paletteOptions = [
    ['classic', 'Classic paper'],
    ['neon', 'Neon paper'],
    ['pastel', 'Pastel paper'],
    ['metallic', 'Metallic paper'],
    ['jewel', 'Jewel paper'],
    ['monochrome', 'Black-tie paper'],
  ];
  const countFor = intensity => ({ light: 14, medium: 24, celebration: 38 }[intensity] ?? 24);

  const clampViewport = (point) => ({ x: Math.max(18, Math.min(innerWidth - 18, point.x)), y: Math.max(18, Math.min(innerHeight - 18, point.y)) });
  function inputCaretPoint(element) {
    const start = element.selectionStart;
    if (start === null || start === undefined) return undefined;
    const rect = element.getBoundingClientRect(), computed = getComputedStyle(element), mirror = document.createElement('div'), marker = document.createElement('span');
    const textarea = element instanceof HTMLTextAreaElement;
    mirror.style.position = 'fixed'; mirror.style.visibility = 'hidden'; mirror.style.pointerEvents = 'none'; mirror.style.left = `${rect.left - element.scrollLeft}px`; mirror.style.top = `${rect.top - element.scrollTop}px`;
    mirror.style.boxSizing = 'border-box'; mirror.style.whiteSpace = textarea ? 'pre-wrap' : 'pre'; mirror.style.overflowWrap = textarea ? 'break-word' : 'normal'; mirror.style.wordBreak = computed.wordBreak;
    if (textarea) { mirror.style.width = `${element.clientWidth}px`; mirror.style.height = `${element.clientHeight}px`; }
    for (const property of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant', 'lineHeight', 'letterSpacing', 'textTransform', 'textIndent', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth']) mirror.style[property] = computed[property];
    mirror.textContent = element.value.slice(0, start); marker.textContent = '\u200b'; mirror.append(marker); document.body.append(mirror);
    const markerRect = marker.getBoundingClientRect(); mirror.remove();
    return markerRect.width || markerRect.height ? { x: markerRect.left, y: markerRect.top + markerRect.height / 2 } : undefined;
  }
  function elementForNode(node) {
    return node instanceof Element ? node : node?.parentElement;
  }
  function selectionBlock(source, selection) {
    const anchor = elementForNode(selection?.anchorNode);
    const inline = anchor?.closest?.('.bn-inline-content');
    if (inline && (!source || source === inline || source.contains(inline) || inline.contains(source))) return inline;
    const content = anchor?.closest?.('.bn-block-content');
    if (content && (!source || source === content || source.contains(content) || content.contains(source))) return content;
    const fallback = source?.closest?.('.bn-inline-content, .bn-block-content');
    return fallback && (!source || source === fallback || source.contains(fallback) || fallback.contains(source)) ? fallback : undefined;
  }
  function emptyContenteditableCaret(source, selection) {
    const inline = selectionBlock(source, selection);
    const anchor = elementForNode(selection?.anchorNode);
    const host = anchor?.closest?.('[contenteditable="true"]') || source?.closest?.('[contenteditable="true"]') || source;
    if (!host) return undefined;
    // BlockNote exposes an inline line class. The Agent composer uses
    // Lexical and normally has a paragraph inside its contenteditable root;
    // use either line when it exists, then fall back to the root's padding.
    const content = inline
      ? inline.classList.contains('bn-inline-content') ? inline : inline.querySelector?.('.bn-inline-content') || inline
      : anchor?.closest?.('[data-lexical-text], p, li, pre') || host;
    const lineRect = content.getBoundingClientRect?.();
    const blockContent = content.closest?.('.bn-block-content') || inline;
    const blockRect = blockContent?.getBoundingClientRect?.();
    const hostRect = host.getBoundingClientRect?.();
    const outerRect = content.closest?.('[data-id]')?.getBoundingClientRect?.();
    const lineVisible = content !== host && lineRect && (lineRect.width || lineRect.height);
    const box = lineVisible ? lineRect : blockRect && (blockRect.width || blockRect.height) ? blockRect : outerRect && (outerRect.width || outerRect.height) ? outerRect : hostRect;
    if (!box) return undefined;
    const computed = getComputedStyle(lineVisible ? content : host), parsedLineHeight = Number.parseFloat(computed.lineHeight);
    const lineHeight = Number.isFinite(parsedLineHeight) && parsedLineHeight > 0 ? parsedLineHeight : 20;
    const insetX = lineVisible ? 0 : (Number.parseFloat(computed.borderLeftWidth) || 0) + (Number.parseFloat(computed.paddingLeft) || 0);
    const insetY = lineVisible ? 0 : (Number.parseFloat(computed.borderTopWidth) || 0) + (Number.parseFloat(computed.paddingTop) || 0);
    const bottomInset = lineVisible ? 0 : (Number.parseFloat(computed.borderBottomWidth) || 0) + (Number.parseFloat(computed.paddingBottom) || 0);
    const availableHeight = Math.max(0, box.height - insetY - bottomInset);
    const left = box.left + insetX;
    const top = box.top + insetY + Math.min(availableHeight || lineHeight, lineHeight) / 2;
    return { x: left, y: top };
  }
  function caretPoint(source) {
    if (source instanceof HTMLInputElement || source instanceof HTMLTextAreaElement) return inputCaretPoint(source);
    const editableHost = source?.closest?.('[contenteditable="true"]') || (source?.isContentEditable ? source : undefined);
    if (!editableHost) return undefined;
    const selection = getSelection();
    if (!selection || !selection.rangeCount || !editableHost.contains(selection.anchorNode)) return undefined;
    const range = selection.getRangeAt(0).cloneRange(); range.collapse(true);
    let rect = range.getBoundingClientRect?.();
    if (rect && !rect.width && !rect.height) rect = range.getClientRects?.()[0];
    if (rect && (rect.width || rect.height)) return { x: rect.left, y: rect.top + rect.height / 2 };
    // Browsers return an empty rect for a collapsed range in an empty
    // contenteditable block. Resolve that range to the active BlockNote line
    // instead of falling back to the whole editor pane's center.
    return emptyContenteditableCaret(editableHost, selection);
  }
  function sourcePoint(source, explicit) {
    if (explicit && Number.isFinite(explicit.x) && Number.isFinite(explicit.y)) return clampViewport(explicit);
    const caret = caretPoint(source);
    if (caret) return clampViewport(caret);
    const rect = source?.getBoundingClientRect?.();
    if (!rect || !rect.width && !rect.height) return { x: innerWidth / 2, y: innerHeight / 2 };
    const yRatio = source?.classList?.contains('terminal-pane') ? .78 : .42;
    return clampViewport({ x: rect.left + rect.width / 2, y: rect.top + rect.height * yRatio });
  }
  function terminalSource(terminalId) {
    if (typeof terminalId !== 'string') return undefined;
    const session = [...document.querySelectorAll('[data-terminal-id]')].find(node => node.dataset.terminalId === terminalId);
    return session?.querySelector('.terminal-pane') || session;
  }

  function createBurst(source, explicit, value) {
    const point = sourcePoint(source, explicit), count = countFor(value.intensity), palette = colors[value.palette] || colors.classic;
    const dialog = source?.closest?.('dialog[open]'), mount = dialog || document.body, layer = document.createElement('div');
    layer.className = 'rove-party-popper-layer'; layer.setAttribute('aria-hidden', 'true');
    for (let index = 0; index < count; index++) {
      const angle = (-Math.PI * .98) + Math.random() * (Math.PI * .96), speed = 52 + Math.random() * (value.intensity === 'celebration' ? 150 : 108), particle = document.createElement('span');
      particle.className = 'rove-party-popper-confetti';
      particle.dataset.shape = Math.random() > .7 ? 'dot' : Math.random() > .78 ? 'diamond' : 'strip';
      particle.style.setProperty('--rove-party-popper-x', `${point.x}px`); particle.style.setProperty('--rove-party-popper-y', `${point.y}px`);
      particle.style.setProperty('--rove-party-popper-dx', `${Math.cos(angle) * speed}px`); particle.style.setProperty('--rove-party-popper-dy', `${Math.sin(angle) * speed + 72 + Math.random() * 78}px`);
      particle.style.setProperty('--rove-party-popper-rotate', `${(Math.random() > .5 ? 1 : -1) * (180 + Math.random() * 540)}deg`); particle.style.setProperty('--rove-party-popper-delay', `${Math.random() * 70}ms`); particle.style.setProperty('--rove-party-popper-duration', `${620 + Math.random() * 340}ms`);
      particle.style.setProperty('--rove-party-popper-size', `${3 + Math.random() * 3}px`); particle.style.setProperty('--rove-party-popper-length', `${7 + Math.random() * 8}px`); particle.style.setProperty('--rove-party-popper-color', palette[Math.floor(Math.random() * palette.length)]); layer.append(particle);
    }
    mount.append(layer); return layer;
  }

  function Effects({ workspaceRoot }) {
    const snapshot = useSettings(), value = snapshot.value;
    const reduced = React.useRef(matchMedia('(prefers-reduced-motion: reduce)').matches);
    const live = React.useRef(true), layers = React.useRef(new Set());
    React.useEffect(() => {
      const media = matchMedia('(prefers-reduced-motion: reduce)');
      const clear = () => { layers.current.forEach(layer => layer.remove()); layers.current.clear(); };
      const change = () => { reduced.current = media.matches; if (media.matches) clear(); };
      media.addEventListener('change', change);
      return () => { live.current = false; clear(); media.removeEventListener('change', change); };
    }, []);
    React.useEffect(() => {
      if (workspaceRoot !== root || snapshot.status !== 'ready' || !value) return;
      const trigger = (source, explicit) => {
        if (!live.current || reduced.current || value.enterTrigger === 'off' || document.hidden || !document.hasFocus()) return;
        const layer = createBurst(source, explicit, value); layers.current.add(layer);
        window.setTimeout(() => { layers.current.delete(layer); layer.remove(); }, 1500);
      };
      const offTerminal = ctx.on('rove/terminal-enter', event => {
        if (event.workspaceRoot !== root || value.enterTrigger === 'off') return;
        trigger(terminalSource(event.terminalId), event.cursor);
      });
      const enter = event => {
        if (value.enterTrigger !== 'all' || event.key !== 'Enter' || !event.isTrusted || event.repeat || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey) return;
        const source = event.composedPath().find(node => node instanceof HTMLElement);
        if (!source || source.closest('[data-terminal-id]')) return;
        const editable = source.isContentEditable || source instanceof HTMLTextAreaElement && !source.readOnly && !source.disabled || source instanceof HTMLInputElement && !source.readOnly && !source.disabled && ['text', 'search', 'email', 'url', 'tel', 'password', 'number'].includes(source.type);
        if (editable) trigger(source, caretPoint(source));
      };
      window.addEventListener('keydown', enter, true);
      return () => { offTerminal(); window.removeEventListener('keydown', enter, true); };
    }, [workspaceRoot, snapshot.status, value?.enterTrigger, value?.intensity, value?.palette]);
    return null;
  }

  function Preferences({ t }) {
    const id = React.useId(), snapshot = useSettings(), value = snapshot.value;
    const previewButton = React.useRef(null), previewLayer = React.useRef(null), previewTimer = React.useRef(null);
    const [reduced, setReduced] = React.useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
    const [busy, setBusy] = React.useState(false), [error, setError] = React.useState('');
    React.useEffect(() => {
      const media = matchMedia('(prefers-reduced-motion: reduce)');
      const stop = () => {
        previewLayer.current?.remove(); previewLayer.current = null;
        if (previewTimer.current) { clearTimeout(previewTimer.current); previewTimer.current = null; }
      };
      const change = () => { setReduced(media.matches); stop(); };
      media.addEventListener('change', change); window.addEventListener('blur', stop); document.addEventListener('visibilitychange', stop);
      return () => { stop(); media.removeEventListener('change', change); window.removeEventListener('blur', stop); document.removeEventListener('visibilitychange', stop); };
    }, []);
    const preview = () => {
      if (reduced || document.hidden || !document.hasFocus() || !previewButton.current || !value) return;
      previewLayer.current?.remove();
      const rect = previewButton.current.getBoundingClientRect();
      previewLayer.current = createBurst(undefined, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, value);
      if (previewTimer.current) clearTimeout(previewTimer.current);
      previewTimer.current = setTimeout(() => { previewLayer.current?.remove(); previewLayer.current = null; previewTimer.current = null; }, 1500);
    };
    const save = async (field, next) => { setBusy(true); setError(''); try { await settings.set(field, next); if (settings.getSnapshot().value?.[field] !== next) throw new Error('The Host did not accept the change.'); } catch { setError(t('Party popper settings could not be saved. Check the connection and try again.')); } finally { setBusy(false); } };
    const selectedPalette = value?.palette || 'classic';
    const selectedColors = colors[selectedPalette] || colors.classic;
    return h('section', { className: 'rove-party-popper-settings', 'aria-label': t('Party popper'), 'data-party-popper-settings': namespace },
      h('header', null, h('h2', null, t('Party popper')), h('p', null, t('A colorful paper burst for every deliberate Enter.'))),
      !value ? h('p', { role: 'status' }, t('Loading settings…')) : h(React.Fragment, null,
        h('div', { className: 'rove-party-popper-preview' }, h('button', { ref: previewButton, type: 'button', onClick: preview, disabled: reduced }, t('Preview burst'))),
        h('fieldset', { disabled: busy || !snapshot.writable },
          h('div', { className: 'rove-party-popper-field' }, h('label', { htmlFor: id + '-trigger' }, t('Pop on Enter')), h('select', { id: id + '-trigger', value: value.enterTrigger, onChange: event => void save('enterTrigger', event.target.value) }, h('option', { value: 'all' }, t('All module inputs')), h('option', { value: 'terminal' }, t('Terminal only')), h('option', { value: 'off' }, t('Off')))),
          h('div', { className: 'rove-party-popper-field' }, h('label', { htmlFor: id + '-intensity' }, t('Burst size')), h('select', { id: id + '-intensity', value: value.intensity, onChange: event => void save('intensity', event.target.value) }, h('option', { value: 'light' }, t('Light burst')), h('option', { value: 'medium' }, t('Medium burst')), h('option', { value: 'celebration' }, t('Celebration burst')))),
          h('div', { className: 'rove-party-popper-field' },
            h('label', { htmlFor: id + '-palette' }, t('Paper colors')),
            h('select', { id: id + '-palette', value: selectedPalette, onChange: event => void save('palette', event.target.value) }, paletteOptions.map(([option, label]) => h('option', { key: option, value: option }, t(label)))),
            h('div', { className: 'rove-party-popper-palette-preview', 'aria-hidden': 'true' }, selectedColors.map((color, index) => h('span', { key: `${color}-${index}`, style: { backgroundColor: color } })))
          )
        )),
      reduced && h('p', { role: 'status' }, t('Party popper preview is paused while reduced motion is enabled.')),
      h('p', null, t('Changes save automatically for this workspace. Disable Party popper from Modules to stop it.')),
      value && !snapshot.writable && h('p', { role: 'status' }, t('Settings are read-only.')),
      error && h('p', { role: 'alert' }, error));
  }

  ctx.slots.inject('rove.workspace.effects', () => ctx.slots.register({ name: 'rove.workspace.effects', id: namespace, locale: 'rove' }, Effects));
  ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: namespace, label: () => translate('Party popper'), locale: 'rove', order: 43 }, Preferences));
} };
