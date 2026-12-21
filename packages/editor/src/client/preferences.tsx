import { PendingHistoryCleanup } from './history-cleanup.js'
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { EditorController, Preferences } from './controller.js'
import { languages } from './languages.js'
import { AppearancePreview, ColorControl, FontControl } from './appearance-controls.js'
import { EditorSyncSettings } from './document-sync-panel.js'
import { EditorRetentionSettings } from './document-retention-panel.js'
import { PropertyDefinitionsEditor } from './property-controls.js'
import css from './editor.module.css'

export function EditorPreferences({ editor, t, document = false, files = !document }: { editor: EditorController; t: Translate; document?: boolean; files?: boolean }) {
  const snapshot = useSyncExternalStore(editor.subscribe, editor.getSnapshot)
  const [settings, setSettings] = useState(snapshot.settings), [draft, setDraft] = useState(snapshot.settings.value)
  const [folders, setFolders] = useState((snapshot.settings.value.libraryFolders ?? ['Notes']).join('\n'))
  const [excluded, setExcluded] = useState((snapshot.settings.value.markdownExcludedPaths ?? []).join('\n'))
  const folderHelp = useId(), folderInput = useId(), excludedHelp = useId(), excludedInput = useId()
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [saved, setSaved] = useState(false)
  const [reset, setReset] = useState(0)
  const live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  const run = async (operation: () => ReturnType<EditorController['reloadSettings']>, save: boolean) => {
    setBusy(true); setError(''); setSaved(false)
    try { const next = await operation(); if (live.current) { setSettings(next); setDraft(next.value); setFolders((next.value.libraryFolders ?? ['Notes']).join('\n')); setExcluded((next.value.markdownExcludedPaths ?? []).join('\n')); setSaved(save); setReset(value => value + 1) } }
    catch (error) { if (live.current) setError(error instanceof Error ? error.message : String(error)) }
    finally { if (live.current) setBusy(false) }
  }
  const change = <K extends keyof Preferences>(key: K, value: Preferences[K]) => { setDraft(previous => ({ ...previous, [key]: value })); setSaved(false) }
  const disabled = busy || !snapshot.active || !snapshot.settings.writable
  const font = document ? draft.documentFontFamily ?? 'system-ui, sans-serif' : draft.fontFamily
  const size = document ? draft.documentFontSize ?? 16 : draft.fontSize
  return <div className={css.preferences}>
    {settings.revision !== snapshot.settings.revision && <p role="status">{t('Editor settings changed elsewhere. Reload to use the latest values.')}</p>}
    <PendingHistoryCleanup access={editor} t={t} disabled={!snapshot.active} hideEmpty />
    <form onSubmit={event => { event.preventDefault(); void run(() => editor.configure({ ...draft, libraryFolders: folders.split('\n').map(path => path.trim()).filter(Boolean), markdownExcludedPaths: excluded.split('\n').map(path => path.trim()).filter(Boolean) }, settings.revision), true) }}>
      <fieldset disabled={disabled}>
        <legend>{t('Appearance')}</legend>
        <p className={css.help}>{t(document ? 'Typography applies to documents and live Markdown.' : 'Typography applies to source text and code.')}</p>
        <FontControl key={`${document}:${reset}`} value={font} change={value => change(document ? 'documentFontFamily' : 'fontFamily', value)} t={t} />
        <div className={css.preferenceNumbers}>
        <label>{t('Font size')}<input required type="number" min={document ? 12 : 10} max={28} value={Number.isNaN(size) ? '' : size} onChange={event => change(document ? 'documentFontSize' : 'fontSize', event.target.valueAsNumber)} /></label>
        {document && <>
          <label>{t('Line height')}<input required type="number" min={1.2} max={2.4} step={0.05} value={draft.documentLineHeight ?? 1.65} onChange={event => change('documentLineHeight', event.target.valueAsNumber)} /></label>
          <label>{t('Page width')}<input required type="number" min={480} max={1400} value={draft.documentWidth ?? 850} onChange={event => change('documentWidth', event.target.valueAsNumber)} /></label>
        </>}
        </div>
        <AppearancePreview font={font} size={size} leading={document ? draft.documentLineHeight ?? 1.65 : 1.5} background={draft.background} foreground={draft.foreground} t={t} />
        <ColorControl label="Editor background" value={draft.background ?? ''} variable="--dsw-alias-bg-base" change={value => change('background', value)} t={t} />
        <ColorControl label="Editor text color" value={draft.foreground ?? ''} variable="--dsw-alias-label-primary" change={value => change('foreground', value)} t={t} />
        <p className={css.help}>{t('Colors apply to every surface of this editor.')}</p>
      </fieldset>
      {files && <fieldset disabled={disabled}>
        <legend>{t('Editing')}</legend>
        <label className={css.check}><input type="checkbox" checked={draft.autoSave !== false} onChange={event => change('autoSave', event.target.checked)} />{t('Automatically save workspace files')}</label>
        {!document && <>
        <label>{t('Syntax language')}<select value={draft.language ?? 'auto'} onChange={event => change('language', event.target.value as Preferences['language'])}>
          {languages.map(value => <option key={value} value={value}>{value === 'auto' ? t('Detect from file name') : value === 'text' ? t('Plain text') : value}</option>)}
        </select></label>
        <label>{t('Tab width')}<input required type="number" min={1} max={8} value={Number.isNaN(draft.tabSize) ? '' : draft.tabSize} onChange={event => change('tabSize', event.target.valueAsNumber)} /></label>
        <label className={css.check}><input type="checkbox" checked={draft.insertSpaces !== false} onChange={event => change('insertSpaces', event.target.checked)} />{t('Indent with spaces')}</label>
        <label className={css.check}><input type="checkbox" checked={draft.lineWrapping} onChange={event => change('lineWrapping', event.target.checked)} />{t('Wrap lines')}</label>
        <label className={css.check}><input type="checkbox" checked={draft.foldGutter !== false} onChange={event => change('foldGutter', event.target.checked)} />{t('Code folding')}</label>
        <label className={css.check}><input type="checkbox" checked={draft.lineNumbers} onChange={event => change('lineNumbers', event.target.checked)} />{t('Line numbers')}</label>
        <label className={css.check}><input type="checkbox" checked={draft.highlightLine !== false} onChange={event => change('highlightLine', event.target.checked)} />{t('Highlight current line')}</label>
        </>}
      </fieldset>}
      <fieldset disabled={disabled}>
        <legend>{t('Property definitions')}</legend>
        <PropertyDefinitionsEditor value={draft.propertyDefinitions ?? {}} change={value => change('propertyDefinitions', value)} t={t} />
      </fieldset>
      <fieldset disabled={disabled}>
        <legend>{t('Document library')}</legend>
        <div className={css.preferenceField}><label htmlFor={folderInput}>{t('Library folders')}</label><textarea id={folderInput} required rows={3} maxLength={32015} spellCheck={false} aria-describedby={folderHelp} value={folders} onChange={event => { setFolders(event.target.value); setSaved(false) }} /></div>
        <p id={folderHelp} className={css.help}>{t('One folder per line, relative to this workspace. The first is used for new documents and attachments. Keep other folders listed to browse their documents. Existing files stay where they are.')}</p>
        <p className={css.help}>{t('Markdown files are discovered throughout the workspace.')}</p>
        <div className={css.preferenceField}><label htmlFor={excludedInput}>{t('Exclude Markdown paths')}</label><textarea id={excludedInput} rows={3} maxLength={128063} spellCheck={false} aria-describedby={excludedHelp} value={excluded} onChange={event => { setExcluded(event.target.value); setSaved(false) }} /></div>
        <p id={excludedHelp} className={css.help}>{t('One workspace-relative file or folder per line, up to 64. Folder contents are excluded too. Paths are case-sensitive; wildcards are not supported.')}</p>
        <p className={css.help}>{t('Exclusions hide Markdown from the library and search. Files remain accessible by path and existing links; reference repair, attachment checks and sync still include them.')}</p>
      </fieldset>
      <div className={`${css.actions} ${css.preferenceActions}`}><button disabled={disabled}>{t('Apply editor preferences')}</button><button type="button" disabled={busy || !snapshot.active} onClick={() => void run(() => editor.reloadSettings(), false)}>{t('Reload')}</button></div>
    </form>
    {saved && <p role="status">{t('Editor preferences applied.')}</p>}
    {error && <p role="alert">{t('Reload before trying again.')} {t(error as MessageKey, {} as never)}</p>}
    <EditorSyncSettings editor={editor} t={t} />
    <EditorRetentionSettings editor={editor} t={t} />
  </div>
}
