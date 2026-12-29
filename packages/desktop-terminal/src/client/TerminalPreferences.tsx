import { useI18n, withLocale } from '../../../../apps/desktop/renderer/src/i18n.js'
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type { SettingsScope } from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import { deepEqualJson } from '@deepseek-ai/dsh-util-values'
import { DEFAULT_TERMINAL_PREFERENCES, TERMINAL_COLOR_KEYS, TERMINAL_SETTINGS_NAMESPACE, type TerminalColor, type TerminalPreferences } from '../../../../apps/desktop/electron/terminal-options.js'
import { friendlyErrorText } from '../../../../apps/desktop/renderer/src/friendly-error.js'

/** Bind the original Settings mirror and register the terminal's own settings section. */
export function installTerminalPreferences(ctx: Context) {
  const scope = ctx.settingsScope.bind<TerminalPreferences>({ namespace: TERMINAL_SETTINGS_NAMESPACE })
  ctx.inject(['slots'], ctx => ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section', id: 'terminal', order: 5, locale: 'rove', label: () => ctx.locale.bind('rove')('Terminal'),
  }, withLocale(ctx, () => <TerminalSettings scope={scope} />))))
  ctx.inject(['slots'], ctx => ctx.slots.inject('rove.module.terminal.settings', () => ctx.slots.register({ name: 'rove.module.terminal.settings' }, withLocale(ctx, () => <TerminalSettings scope={scope} embedded />))))
  return scope
}

function TerminalSettings({ scope, embedded = false }: { scope: SettingsScope<TerminalPreferences>; embedded?: boolean }) {
  const { t, locale } = useI18n()
  const snapshot = useSyncExternalStore(listener => scope.subscribe(listener), () => scope.getSnapshot())
  const [draft, setDraft] = useState(snapshot.value ?? DEFAULT_TERMINAL_PREFERENCES)
  const [revision, setRevision] = useState(snapshot.revision)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    if (!dirty && snapshot.value) { setDraft(snapshot.value); setRevision(snapshot.revision) }
  }, [snapshot, dirty])
  const change = <K extends keyof TerminalPreferences>(key: K, value: TerminalPreferences[K]) => {
    setDraft(current => ({ ...current, [key]: value })); setDirty(true); setSaved(false); setError('')
  }
  const reload = () => {
    if (snapshot.value) setDraft(snapshot.value)
    setRevision(snapshot.revision); setDirty(false); setSaved(false); setError('')
  }
  const save = async (reset = false) => {
    setSaving(true); setError(''); setSaved(false)
    const desired = reset ? DEFAULT_TERMINAL_PREFERENCES : { ...draft, fontFamily: draft.fontFamily.trim() }
    try {
      await scope.mutate(Object.entries(desired).map(([key, value]) => reset
        ? { op: 'unset' as const, path: [key] }
        : { op: 'set' as const, path: [key], value }), revision)
      const accepted = scope.getSnapshot()
      if (!accepted.value || !deepEqualJson(accepted.value, desired)) {
        throw new Error(t("Settings could not be saved. Reload the saved settings and try again."))
      }
      setDraft(accepted.value); setRevision(accepted.revision); setDirty(false); setSaved(true)
    } catch (error) { setError(friendlyErrorText(error, t)) }
    finally { setSaving(false) }
  }
  const colorField = (key: TerminalColor, label: string) => <label key={key}>{label}<span className="terminal-color-input">
    <span aria-hidden="true" style={{ background: draft.colors?.[key] || undefined }} />
    <input aria-label={t("Terminal {value}", { value: label.toLowerCase() })} placeholder={t("Default")} autoComplete="off" spellCheck={false} maxLength={7} pattern="#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?" value={draft.colors?.[key] ?? ''} onChange={event => {
      const colors = { ...draft.colors }
      const value = event.target.value.trim()
      if (value) colors[key] = value
      else delete colors[key]
      change('colors', colors)
    }} />
  </span></label>
  const changedElsewhere = dirty && revision !== snapshot.revision
  return <section className="terminal-settings" aria-label={t("Terminal preferences")}>
    {!embedded && <h2>{t("Terminal")}</h2>}
    <p>{t("Applies to all terminals on this connection. Shells keep running.")}</p>
    {snapshot.status !== 'ready' && <p role="status">{snapshot.status === 'loading' ? t("Loading terminal preferences…") : t("Terminal preferences are unavailable.")}</p>}
    {snapshot.status === 'ready' && !snapshot.writable && <p role="status">{t("Terminal preferences are read-only.")}</p>}
    <form onSubmit={event => { event.preventDefault(); void save() }}>
      <fieldset disabled={saving || snapshot.status !== 'ready' || !snapshot.writable}>
        <label>{t("Font family")}<input data-search-setting="fontFamily" value={draft.fontFamily} maxLength={256} required pattern=".*\S.*" onChange={event => change('fontFamily', event.target.value)} /></label>
        <small>{t("Use a locally installed monospace font or a comma-separated fallback list.")}</small>
        <div className="terminal-settings-grid">
          <label>{t("Terminal font size")}<input data-search-setting="fontSize" type="number" min={8} max={32} step={1} required value={Number.isNaN(draft.fontSize) ? '' : draft.fontSize} onChange={event => change('fontSize', event.target.valueAsNumber)} /></label>
          <label>{t("Minimum text contrast")}<input type="number" min={1} max={21} step={0.1} required value={Number.isNaN(draft.minimumContrastRatio) ? '' : draft.minimumContrastRatio} onChange={event => change('minimumContrastRatio', event.target.valueAsNumber)} /></label>
          <label>{t("Cursor style")}<select data-search-setting="cursorStyle" value={draft.cursorStyle} onChange={event => change('cursorStyle', event.target.value as TerminalPreferences['cursorStyle'])}>
            <option value="block">{t("Block")}</option><option value="bar">{t("Bar")}</option><option value="underline">{t("Underline")}</option>
          </select></label>
          <label>{t("Scrollback lines")}<input type="number" min={0} max={100000} step={1} required value={Number.isNaN(draft.scrollback) ? '' : draft.scrollback} onChange={event => change('scrollback', event.target.valueAsNumber)} /></label>
          <label className="terminal-checkbox"><input type="checkbox" checked={draft.cursorBlink} onChange={event => change('cursorBlink', event.target.checked)} />{t("Blink cursor")}</label>
          <label className="terminal-checkbox"><input data-search-setting="screenReaderMode" type="checkbox" checked={draft.screenReaderMode} onChange={event => change('screenReaderMode', event.target.checked)} />{t("Screen reader support")}</label>
          <label className="terminal-checkbox"><input type="checkbox" checked={draft.restoreOutput} onChange={event => change('restoreOutput', event.target.checked)} />{t("Restore output in saved terminal layouts")}</label>
          <label className="terminal-checkbox"><input type="checkbox" checked={draft.restoreDirectory} onChange={event => change('restoreDirectory', event.target.checked)} />{t("Restore working directories in saved terminal layouts")}</label>
        </div>
        <label className="terminal-checkbox"><input data-search-setting="nativeShortcuts" type="checkbox" checked={draft.nativeShortcuts} onChange={event => change('nativeShortcuts', event.target.checked)} />{t('Terminal native shortcuts')}</label>
        <p>{t('Keep Ctrl+F in the shell. Use Ctrl+Shift+F (⌘+Shift+F on macOS) for app search.')}</p>
        <details className="terminal-settings-colors"><summary>{t("Colors")}{Object.keys(draft.colors ?? {}).length > 0 && <small>{t("Custom")}</small>}</summary>
          <p>{t("Use hex colors, such as #101820. Leave blank for the app theme or default ANSI palette.")}</p>
          <div className="terminal-settings-grid">
            {colorField('background', t("Background"))}{colorField('foreground', t("Text"))}
            {colorField('cursor', t("Cursor"))}{colorField('cursorAccent', t("Cursor text"))}
            {colorField('selectionBackground', t("Selection"))}{colorField('selectionForeground', t("Selected text"))}
          </div>
          <details><summary>{t("ANSI palette")}</summary><div className="terminal-settings-grid">{TERMINAL_COLOR_KEYS.slice(6).map(key => colorField(key, t(colorNames[key as keyof typeof colorNames])))}</div></details>
          <button type="button" disabled={!Object.keys(draft.colors ?? {}).length} onClick={() => change('colors', {})}>{t("Use default colors")}</button>
        </details>
        <details className="terminal-settings-help"><summary>{t("About these settings")}</summary>
          <p>{t("Text colors adjust to the background for readability. The default contrast ratio is 4.5; choose 1 to keep exact colors.")}</p>
          <p>{t("Screen reader support exposes output and announces new output. Ctrl+Shift+F6 (⌘+Shift+F6 on macOS) focuses the terminal tab. Tab and Shift+Tab reach other controls; Enter on the tab returns to the shell.")}</p>
          <p>{t("Reducing scrollback discards older output. Saved layouts keep up to 1 MiB of normal output per tab on this computer. Reopening starts new shells.")}</p>
          <p>{t("Working directory restoration is independent of saved output. On Linux, local shells reopen in their last directory, falling back to the workspace if it is unavailable.")}</p>
        </details>
        <div className="terminal-settings-actions">
          <button type="submit" disabled={!dirty || changedElsewhere}>{saving ? t("Saving…") : t("Save terminal settings")}</button>
          <button type="button" onClick={() => void save(true)} disabled={changedElsewhere}>{t("Restore terminal defaults")}</button>
        </div>
      </fieldset>
    </form>
    {changedElsewhere && <p role="alert">{t("Terminal settings changed elsewhere. Reload them before saving your changes.")}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {(changedElsewhere || error) && <button onClick={reload}>{t("Reload saved settings")}</button>}
    {saved && <p role="status">{t("Terminal settings saved.")}</p>}
  </section>
}

const colorNames = {
  black: 'Black', brightBlack: 'Bright black',
  red: 'Red', brightRed: 'Bright red',
  green: 'Green', brightGreen: 'Bright green',
  yellow: 'Yellow', brightYellow: 'Bright yellow',
  blue: 'Blue', brightBlue: 'Bright blue',
  magenta: 'Magenta', brightMagenta: 'Bright magenta',
  cyan: 'Cyan', brightCyan: 'Bright cyan',
  white: 'White', brightWhite: 'Bright white',
} as const
