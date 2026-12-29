import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SettingsScope } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useI18n } from '../../../../apps/desktop/renderer/src/i18n.js'
import type { MessageKey } from '@rove/runtime/i18n'
import { friendlyErrorText } from '../../../../apps/desktop/renderer/src/friendly-error.js'
import {
  CUSTOM_PALETTE_ID, DEFAULT_PALETTE_ID, PALETTE_IDS, PALETTE_SETTINGS_NAMESPACE, PALETTES,
  createCustomPalette, isCustomPalette, isPaletteSelectionId, paletteForSettings, paletteContrastReport,
  type CustomPaletteMode, type CustomPaletteSettings, type PaletteId, type PaletteSelectionId, type PaletteSettings,
} from '../palette.js'

export interface PaletteSnapshot {
  id: PaletteSelectionId
  custom?: PaletteSettings['custom']
  status: 'loading' | 'ready' | 'unavailable'
  revision: number
}

export interface PaletteController {
  readonly scope: SettingsScope<PaletteSettings>
  readonly store: ReturnType<typeof createSnapshotStore<PaletteSnapshot>>
  getSnapshot(): PaletteSnapshot
  subscribe(listener: () => void): () => void
  setPalette(id: PaletteSelectionId): Promise<void>
  setCustom(custom: NonNullable<PaletteSettings['custom']>): Promise<void>
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    rovePalette: PaletteController
  }
}

/**
 * Binds the persisted palette to the theme runtime as one complete theme.
 * The runtime still exposes its compatibility colorScheme field to upstream
 * modules, but Rove has one user-facing palette selection and one token set.
 */
export function installPalette(ctx: Context): PaletteController {
  const scope = ctx.settingsScope.bind<PaletteSettings>({ namespace: PALETTE_SETTINGS_NAMESPACE })
  const store = createSnapshotStore<PaletteSnapshot>({ id: DEFAULT_PALETTE_ID, status: 'loading', revision: -1 })
  let release: (() => void) | undefined
  let disposed = false
  const sync = () => {
    if (disposed) return
    const snapshot = scope.getSnapshot()
    const settings = snapshot.value ?? { palette: DEFAULT_PALETTE_ID }
    const palette = paletteForSettings(settings)
    const id = settings.palette === CUSTOM_PALETTE_ID && palette.id === CUSTOM_PALETTE_ID ? CUSTOM_PALETTE_ID : palette.id
    release?.()
    release = ctx.theme.register({ id: palette.id, colorScheme: palette.appearance, tokens: palette.tokens })
    ctx.theme.setTheme(palette.id)
    store.set({ id, custom: settings.custom, status: snapshot.status, revision: snapshot.revision ?? -1 })
  }
  sync()
  ctx.effect(() => {
    const off = scope.subscribe(sync)
    return () => {
      disposed = true
      off()
      release?.()
      release = undefined
    }
  }, 'rove palette settings')
  const controller: PaletteController = {
    scope,
    store,
    getSnapshot: () => store.getSnapshot(),
    subscribe: listener => store.subscribe(listener),
    async setPalette(id) {
      if (!isPaletteSelectionId(id)) throw new Error('Unknown Rove palette')
      await scope.set('palette', id)
    },
    async setCustom(custom) {
      await scope.mutate([{ op: 'set', path: ['custom'], value: custom as never }, { op: 'set', path: ['palette'], value: CUSTOM_PALETTE_ID }])
    },
  }
  return controller
}

const paletteDescription: Record<PaletteId, MessageKey> = {
  'rove-night': 'The signature Rove workspace with acid lime signals.',
  carbon: 'Near-black surfaces and ice cyan for focused work.',
  aurora: 'Midnight blue with restrained cyan and violet energy.',
  amber: 'Warm phosphor light for terminal-heavy sessions.',
  frost: 'Cool slate blue designed for long sessions.',
  paper: 'Warm ivory and ink for daylight reading and writing.',
  'high-contrast': 'Black, white and cyan for maximum legibility.',
  citrus: 'Soft white surfaces with a confident orange signal.',
  'rose-noir': 'Velvet-black surfaces with a vivid pink signal.',
}

const paletteNameKey = (id: PaletteId): MessageKey => `palette.${id}.name` as MessageKey

const customFields = [
  'canvas', 'surface1', 'surface2', 'surface3', 'text', 'muted', 'border', 'borderStrong',
  'accent', 'accentHover', 'accentSoft', 'selection', 'focus', 'terminalBackground', 'terminalCursor',
] as const satisfies readonly (keyof CustomPaletteMode)[]
const fieldLabel: Record<typeof customFields[number], string> = {
  canvas: 'Canvas', surface1: 'Surface 1', surface2: 'Surface 2', surface3: 'Surface 3', text: 'Primary text', muted: 'Secondary text',
  border: 'Border', borderStrong: 'Strong border', accent: 'Accent', accentHover: 'Accent hover', accentSoft: 'Accent soft',
  selection: 'Selection', focus: 'Focus', terminalBackground: 'Terminal background', terminalCursor: 'Terminal cursor',
}

function cloneCustom(value: CustomPaletteSettings): CustomPaletteSettings {
  const colors = value.colors ?? (paletteForSettings({ palette: value.base }).appearance === 'dark' ? value.dark ?? value.light! : value.light ?? value.dark!)
  return { version: 1, name: value.name, base: value.base, colors: { ...colors } }
}

/** Compact preset cards for the General settings page. */
export function PaletteSettings({ controller }: { controller: PaletteController }) {
  const { t } = useI18n()
  // Dynamic palette keys are validated by the registry, but the generated
  // translator type cannot infer their parameter shape. Keep the cast here so
  // every preset still goes through the normal locale fallback path.
  const translate = (key: MessageKey) => t(key, {} as never)
  const text = (key: string) => t(key as MessageKey, {} as never)
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const [error, setError] = useState(''), [errorDetail, setErrorDetail] = useState(''), [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<CustomPaletteSettings>(() => snapshot.custom ? cloneCustom(snapshot.custom) : createCustomPalette())
  const importInput = useRef<HTMLInputElement>(null)
  useEffect(() => { if (!editing && snapshot.custom) setDraft(cloneCustom(snapshot.custom)) }, [editing, snapshot.custom])
  const currentName = snapshot.id === CUSTOM_PALETTE_ID ? snapshot.custom?.name ?? text('Custom palette') : translate(paletteNameKey(snapshot.id))
  const choose = async (id: PaletteSelectionId) => {
    setError(''); setErrorDetail('')
    try { await controller.setPalette(id) }
    catch (cause) { setError(friendlyErrorText(cause, t)); setErrorDetail(cause instanceof Error ? cause.message : String(cause)) }
  }
  const openEditor = () => {
    const base = snapshot.custom?.base ?? (snapshot.id !== CUSTOM_PALETTE_ID ? snapshot.id : DEFAULT_PALETTE_ID)
    setDraft(snapshot.custom ? cloneCustom(snapshot.custom) : createCustomPalette(base))
    setError(''); setErrorDetail(''); setEditing(true)
  }
  const saveCustom = async () => {
    setError(''); setErrorDetail('')
    try { await controller.setCustom(draft); setEditing(false) }
    catch (cause) { setError(friendlyErrorText(cause, t)); setErrorDetail(cause instanceof Error ? cause.message : String(cause)) }
  }
  const exportCustom = () => {
    const safeName = draft.name.trim().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'custom-palette'
    const url = URL.createObjectURL(new Blob([JSON.stringify({ format: 'rove-palette', version: 1, palette: draft }, null, 2)], { type: 'application/json' }))
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `rove-${safeName}.json`; document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 0)
  }
  const importCustom = async (file: File | undefined) => {
    if (!file) return
    try {
      const parsed: unknown = JSON.parse(await file.text())
      const candidate = parsed && typeof parsed === 'object' && 'palette' in parsed ? (parsed as { palette?: unknown }).palette : parsed
      if (!isCustomPalette(candidate)) throw new Error(text('Palette JSON is invalid.'))
      setDraft(cloneCustom(candidate)); setEditing(true); setError(''); setErrorDetail('')
    } catch (cause) { setError(friendlyErrorText(cause, t)); setErrorDetail(cause instanceof Error ? cause.message : String(cause)) }
    finally { if (importInput.current) importInput.current.value = '' }
  }
  const customPreview = paletteForSettings({ palette: CUSTOM_PALETTE_ID, custom: draft })
  const contrast = () => paletteContrastReport({ palette: CUSTOM_PALETTE_ID, custom: draft })
  return <section className="rove-palette-setting" aria-label={t('Palette')}>
    <div className="rove-palette-setting-heading">
      <div><strong>{t('Palette')}</strong><p>{t('Choose the color personality shared by every module and terminal.')}</p></div>
      <span className="rove-palette-current" aria-live="polite">{currentName}</span>
    </div>
    <div className="rove-palette-grid" role="group" aria-label={t('Palette presets')}>
      {PALETTE_IDS.map(id => {
        const palette = PALETTES[id]
        const selected = snapshot.id === id
        return <button
          key={id}
          type="button"
          className="rove-palette-card"
          aria-pressed={selected}
          data-selected={selected ? 'true' : 'false'}
          onClick={() => void choose(id)}
        >
          <span className="rove-palette-swatch" aria-hidden="true">
            <i style={{ background: palette.preview.canvas }} />
            <i style={{ background: palette.preview.surface }} />
            <i style={{ background: palette.preview.accent }} />
            <i style={{ background: palette.preview.cursor }} />
          </span>
          <span className="rove-palette-card-copy">
            <strong>{translate(paletteNameKey(id))}</strong>
            <small>{translate(paletteDescription[id])}</small>
          </span>
          {selected && <span className="rove-palette-check" aria-hidden="true">✓</span>}
        </button>
      })}
      <button type="button" className="rove-palette-card rove-palette-custom-card" aria-pressed={snapshot.id === CUSTOM_PALETTE_ID} data-selected={snapshot.id === CUSTOM_PALETTE_ID ? 'true' : 'false'} onClick={openEditor}>
        <span className="rove-palette-swatch" aria-hidden="true">
          <i style={{ background: customPreview.preview.canvas }} /><i style={{ background: customPreview.preview.surface }} />
          <i style={{ background: customPreview.preview.accent }} /><i style={{ background: customPreview.preview.cursor }} />
        </span>
        <span className="rove-palette-card-copy"><strong>{snapshot.custom?.name ?? text('Custom palette')}</strong><small>{text('Tune semantic colors without changing module behavior.')}</small></span>
        {snapshot.id === CUSTOM_PALETTE_ID && <span className="rove-palette-check" aria-hidden="true">✓</span>}
      </button>
    </div>
    {editing && <div className="rove-palette-editor">
      <div className="rove-palette-editor-heading"><div><strong>{text(snapshot.custom ? 'Edit custom palette' : 'Create custom palette')}</strong><p>{text('Edit semantic roles; Rove keeps controls and terminal output readable.')}</p></div><button type="button" onClick={() => setEditing(false)}>{text('Cancel')}</button></div>
      <div className="rove-palette-editor-meta"><label>{text('Name')}<input value={draft.name} maxLength={64} onChange={event => setDraft(value => ({ ...value, name: event.target.value }))} /></label><label>{text('Start from')}<select value={draft.base} onChange={event => setDraft(createCustomPalette(event.target.value as PaletteId, draft.name))}>{PALETTE_IDS.map(id => <option key={id} value={id}>{translate(paletteNameKey(id))}</option>)}</select></label></div>
      <div className="rove-palette-mode-grid"><fieldset><legend>{text('Palette colors')}</legend><div className="rove-palette-color-grid">{customFields.map(field => <label key={field}><span>{text(fieldLabel[field])}</span><input type="color" value={draft.colors[field]} aria-label={text(fieldLabel[field])} onChange={event => setDraft(value => ({ ...value, colors: { ...value.colors, [field]: event.target.value } }))} /></label>)}</div><small className={contrast().passes ? 'rove-palette-contrast good' : 'rove-palette-contrast'}>{contrast().passes ? text('Contrast checks passed') : text('Improve contrast before saving')}</small></fieldset></div>
      <div className="rove-palette-editor-actions"><input ref={importInput} type="file" accept="application/json,.json" hidden onChange={event => void importCustom(event.target.files?.[0])} /><button type="button" onClick={() => importInput.current?.click()}>{text('Import palette')}</button><button type="button" onClick={exportCustom}>{text('Export palette')}</button><button type="button" className="primary-action" disabled={!contrast().passes || !draft.name.trim()} onClick={() => void saveCustom()}>{text('Save custom palette')}</button></div>
    </div>}
    {error && <div className="rove-palette-error" role="alert"><p>{error}</p>{errorDetail && <details><summary>{t('Error details')}</summary><pre>{errorDetail}</pre></details>}</div>}
  </section>
}

