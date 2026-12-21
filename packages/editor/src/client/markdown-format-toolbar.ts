import { EditorState, StateEffect, StateField, type Extension } from '@codemirror/state'
import { EditorView, getTooltip, keymap, showTooltip, tooltips, type Tooltip } from '@codemirror/view'
import { searchPanelOpen } from '@codemirror/search'
import { markdownFormattingAvailable, markdownFormattingState, type MarkdownFormat } from './markdown-format.js'
import { markdownTableEditing } from './markdown-tables.js'
import type { MessageKey } from '@rove/runtime/i18n'

export const formatMessages = ['Text formatting', 'Bold selection', 'Italic selection', 'Strikethrough selection', 'Inline code selection', 'Toggle Markdown heading', 'Insert or edit link'] as const satisfies readonly MessageKey[]
const actions = [
  { kind: 'bold', label: 'Bold selection', symbol: 'B', shortcut: 'Control+B Meta+B' },
  { kind: 'italic', label: 'Italic selection', symbol: 'I', shortcut: 'Control+I Meta+I' },
  { kind: 'strike', label: 'Strikethrough selection', symbol: 'S', shortcut: 'Control+Shift+X Meta+Shift+X' },
  { kind: 'code', label: 'Inline code selection', symbol: '‹›', shortcut: 'Control+E Meta+E' },
  { kind: 'heading', label: 'Toggle Markdown heading', symbol: 'H₁', shortcut: '' },
] as const

/** The original CodeMirror tooltip owns positioning and disposal. No additional
 * toolbar row or document-selection owner is introduced. */
export function markdownFormatToolbar(run: (kind: MarkdownFormat, view: EditorView) => boolean, enabled: (state: EditorState) => boolean, link: (view: EditorView) => void): Extension {
  const focus = StateEffect.define<boolean>(), dismiss = StateEffect.define<boolean>()
  const visibility = StateField.define({
    create: () => ({ focused: false, dismissed: false }),
    update(value, transaction) {
      let next = transaction.docChanged || transaction.selection ? { ...value, dismissed: false } : value
      for (const effect of transaction.effects) {
        if (effect.is(focus)) next = { ...next, focused: effect.value }
        if (effect.is(dismiss)) next = { ...next, dismissed: effect.value }
      }
      return next
    },
  })
  const updateFocus = (view: EditorView) => queueMicrotask(() => {
    if (!view.dom.isConnected || !view.state.field(visibility, false)) return
    const active = view.dom.ownerDocument.activeElement
    const focused = view.hasFocus || !!(active instanceof Element && view.dom.contains(active) && active.closest('.rove-markdown-format'))
    if (view.state.field(visibility).focused !== focused) view.dispatch({ effects: focus.of(focused) })
  })
  const create: Tooltip['create'] = view => {
    const dom = document.createElement('div'); dom.className = 'rove-markdown-format'; dom.setAttribute('role', 'toolbar')
    const close = () => { view.dispatch({ effects: dismiss.of(true) }); view.focus() }
    const buttons = actions.map((action, index) => {
      const button = document.createElement('button'); button.type = 'button'; button.tabIndex = index === 0 ? 0 : -1
      button.textContent = action.symbol; button.dataset.format = action.kind
      if (action.shortcut) button.setAttribute('aria-keyshortcuts', action.shortcut)
      button.onpointerdown = event => { if (event.button === 0) event.preventDefault() }
      button.onclick = () => { run(action.kind, view); view.focus() }
      dom.append(button); return button
    })
    const linkButton = document.createElement('button'); linkButton.type = 'button'; linkButton.tabIndex = -1
    linkButton.setAttribute('aria-keyshortcuts', 'Control+K Meta+K')
    linkButton.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m10 13 4-4m-6 7-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 1 1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" transform="translate(1 1)"/></svg>'
    linkButton.onpointerdown = event => { if (event.button === 0) event.preventDefault() }
    linkButton.onclick = () => link(view)
    dom.append(linkButton); buttons.push(linkButton)
    const update = () => {
      linkButton.setAttribute('aria-label', view.state.phrase('Insert or edit link')); linkButton.title = view.state.phrase('Insert or edit link')
      const status = markdownFormattingState(view.state)
      dom.setAttribute('aria-label', view.state.phrase('Text formatting'))
      for (let index = 0; index < actions.length; index++) {
        const action = actions[index]!, label = view.state.phrase(action.label)
        buttons[index]!.setAttribute('aria-label', label); buttons[index]!.title = label
        buttons[index]!.setAttribute('aria-pressed', String(status[action.kind]))
      }
    }
    dom.onkeydown = event => {
      if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault(); event.stopPropagation(); close(); return }
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowLeft' ? -1 : 1) + buttons.length) % buttons.length
      buttons.forEach((button, at) => { button.tabIndex = at === next ? 0 : -1 }); buttons[next]!.focus(); event.preventDefault(); event.stopPropagation()
    }
    dom.addEventListener('focusout', event => {
      if (event.relatedTarget instanceof Node && (dom.contains(event.relatedTarget) || view.contentDOM.contains(event.relatedTarget))) return
      updateFocus(view)
    })
    update(); return { dom, offset: { x: 0, y: 6 }, update }
  }
  const tooltip = StateField.define<Tooltip | null>({
    create: () => null,
    update(value, transaction) {
      const state = transaction.state, visible = state.field(visibility)
      if (!visible.focused || visible.dismissed || !enabled(state) || markdownTableEditing(state) || searchPanelOpen(state) || !markdownFormattingAvailable(state)) return null
      const selection = state.selection.main
      return value?.pos === selection.from && value.end === selection.to ? value : { pos: selection.from, end: selection.to, above: true, create }
    },
    provide: field => showTooltip.from(field),
  })
  return [visibility, tooltip, tooltips({ tooltipSpace: view => {
    // This space applies to all original tooltips, including block completion.
    // A short private editor can use its discussion panel below the sticky
    // header. Main editors still keep controls inside their writing viewport.
    const panel = view.dom.closest('[data-markdown-suggestion-editor]')?.closest('aside')
    const bounds = (panel ?? view.scrollDOM).getBoundingClientRect(), window = view.dom.ownerDocument.defaultView!
    const header = panel?.querySelector(':scope > header')?.getBoundingClientRect()
    return { top: Math.max(0, bounds.top, header?.bottom ?? 0), bottom: Math.min(window.innerHeight, bounds.bottom), left: Math.max(0, bounds.left), right: Math.min(window.innerWidth, bounds.right) }
  } }), EditorView.focusChangeEffect.of((_state, focused) => {
    // The original focus lifecycle lets browser selectionchange settle before
    // updating the view. A focus-event microtask can otherwise replace a fresh
    // DOM selection with the previous caret before input reaches CodeMirror.
    const active = document.activeElement
    const owner = active instanceof Element ? active.closest('.rove-markdown-format')?.closest<HTMLElement>('.cm-editor') : undefined
    // Each editor's field identity keeps a neighboring toolbar independent.
    const toolbarFocused = !!owner && !!EditorView.findFromDOM(owner)?.state.field(visibility, false)
    return focus.of(focused || toolbarFocused)
  }), keymap.of([
    { key: 'Alt-F10', run: view => {
      if (!enabled(view.state) || markdownTableEditing(view.state) || searchPanelOpen(view.state) || !markdownFormattingAvailable(view.state)) return false
      view.dispatch({ effects: [focus.of(true), dismiss.of(false)] })
      const current = view.state.field(tooltip)
      const button = current && getTooltip(view, current)?.dom.querySelector<HTMLButtonElement>('button')
      button?.focus(); return !!button
    } },
    { key: 'Escape', run: view => {
      if (!view.state.field(tooltip)) return false
      view.dispatch({ effects: dismiss.of(true) }); return true
    } },
  ]), EditorView.baseTheme({
    '.cm-tooltip.rove-markdown-format': { display: 'flex', alignItems: 'center', gap: '2px', padding: '3px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '7px', backgroundColor: 'var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-base))', color: 'var(--dsw-alias-label-primary)', boxShadow: '0 4px 16px #0003', zIndex: '80' },
    '.rove-markdown-format button': { display: 'grid', placeItems: 'center', width: '30px', height: '28px', padding: '0', border: '0', borderRadius: '4px', background: 'transparent', color: 'inherit', cursor: 'pointer', fontFamily: 'inherit', fontSize: '13px', lineHeight: '1' },
    '.rove-markdown-format button:hover, .rove-markdown-format button:focus-visible': { background: 'color-mix(in srgb, currentColor 10%, transparent)', outline: 'none' },
    '.rove-markdown-format button[aria-pressed=true]': { background: 'color-mix(in srgb, currentColor 12%, transparent)' },
    '.rove-markdown-format button:focus-visible': { boxShadow: 'inset 0 0 0 1px currentColor' },
    '.rove-markdown-format [data-format=bold]': { fontWeight: '750' },
    '.rove-markdown-format [data-format=italic]': { fontStyle: 'italic' },
    '.rove-markdown-format [data-format=strike]': { textDecoration: 'line-through' },
    '.rove-markdown-format [data-format=code]': { fontFamily: 'monospace', fontSize: '18px' },
  })]
}
