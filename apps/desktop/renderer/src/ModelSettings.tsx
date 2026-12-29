import { useI18n } from './i18n.js'
import { useEffect, useRef, useState } from 'react'
import type { ModelProfilesSnapshot, SavedModelProfile, ModelMigrationReview } from '../../electron/model-types.js'
import { friendlyErrorText } from './friendly-error.js'
import { Icon } from './WorkbenchControls.js'

const notices = {'saved-active': 'Profile saved and selected for this conversation and new conversations. Other conversations keep their models.', 'saved': 'Profile saved. It is available in the conversation model menu.', 'moved': 'Profile moved to Settings → Models. Existing conversations and the default selection keep their routes.', 'removed': 'Profile and saved key removed.', 'cleared': 'Default cleared. New conversations need a model selection. Conversations using saved profiles keep their models; any temporary connection has been disconnected.'} as const

type Draft = { id?: string; name: string; provider: string; model: string; endpoint: string; contextWindow: string; maxTokens: string; imageInput: boolean | undefined; apiKey: string; removeKey: boolean; revision: number }
const blank = (revision: number): Draft => ({ name: '', provider: 'openai-compatible', model: '', endpoint: 'https://api.openai.com/v1', apiKey: '', contextWindow: '', maxTokens: '', imageInput: undefined, removeKey: false, revision })
const capacities = (profile?: { contextWindow?: number; maxTokens?: number; imageInput?: boolean }) => ({ imageInput: profile?.imageInput, contextWindow: profile?.contextWindow?.toString() ?? '', maxTokens: profile?.maxTokens?.toString() ?? '' })

/** Write-only key editor; saved credentials never enter renderer state. */
export function ModelSettings({ agentBusy, onClose, onChanged }: { agentBusy: boolean; onClose(): void; onChanged(): void }) {
  const { t, locale } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const alive = useRef(true)
  const initialized = useRef(false)
  const reads = useRef(0)
  const [snapshot, setSnapshot] = useState<ModelProfilesSnapshot>()
  const [draft, setDraft] = useState<Draft>(blank(0))
  const [working, setWorking] = useState(false)
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState<'saved-active' | 'saved' | 'moved' | 'removed' | 'cleared' | { name: string }>()
  const [testResult, setTestResult] = useState<{ ok: true; latencyMs: number } | { ok: false; message: string }>()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [pendingEditor, setPendingEditor] = useState<{ profile?: SavedModelProfile; revision: number }>()
  const [migration, setMigration] = useState<ModelMigrationReview>()
  const [moved, setMoved] = useState<{ route: string; settingsPath: string }>()
  const migrationPanel = useRef<HTMLDivElement>(null)
  const migrationButton = useRef<HTMLButtonElement>(null)
  const migrationTrigger = useRef<HTMLButtonElement>(null)
  const migrationResult = useRef<HTMLDivElement>(null)
  const discardPanel = useRef<HTMLDivElement>(null)
  const deletePanel = useRef<HTMLDivElement>(null)
  const pending = working || testing
  const saved = snapshot?.profiles.find(profile => profile.id === draft.id)
  const hasSavedKey = saved?.authentication === 'key'
  const valid = Boolean(draft.model.trim() && draft.provider.trim() && draft.endpoint.trim()) && [draft.contextWindow, draft.maxTokens].every(value => !value || (Number.isSafeInteger(Number(value)) && Number(value) > 0))
  const capacityInput = () => ({ ...(draft.imageInput === undefined ? {} : { imageInput: draft.imageInput }), ...(draft.contextWindow ? { contextWindow: Number(draft.contextWindow) } : {}), ...(draft.maxTokens ? { maxTokens: Number(draft.maxTokens) } : {}) })
  const canSave = valid && Boolean(draft.name.trim()) && (!draft.apiKey.trim() || snapshot?.storage.available)

  const edit = (profile: SavedModelProfile | undefined, revision: number) => {
    setDraft(profile ? { ...profile, ...capacities(profile), apiKey: '', removeKey: false, revision } : blank(revision))
    setError(''); setNotice(undefined); setTestResult(undefined); setConfirmDelete(false)
    setMigration(undefined); setMoved(undefined)
    setDirty(false); setPendingEditor(undefined)
  }
  const requestEdit = (profile: SavedModelProfile | undefined, revision: number) => {
    if (dirty) setPendingEditor({ profile, revision })
    else edit(profile, revision)
  }
  const refresh = async () => {
    const read = ++reads.current
    try {
      const value = await window.rove.model.profiles()
      if (!alive.current || read !== reads.current) return
      setSnapshot(value)
      if (!initialized.current) {
        initialized.current = true
        const active = value.profiles.find(profile => profile.id === value.active.id)
        if (active) edit(active, value.revision)
        else setDraft({ ...blank(value.revision), ...value.active.profile, ...capacities(value.active.profile) })
      }
    } catch (error) { if (alive.current && read === reads.current) setError(friendlyErrorText(error, t)) }
  }
  useEffect(() => {
    alive.current = true
    const element = dialog.current!
    const previous = document.activeElement
    element.showModal()
    void refresh()
    const off = window.rove.model.onChanged(() => { void refresh(); onChanged() })
    return () => {
      alive.current = false; reads.current++; off()
      void window.rove.model.cancelTest().catch(() => {})
      element.close()
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [])
  useEffect(() => {
    if (!migration || pending) return
    migrationPanel.current?.scrollIntoView({ block: 'nearest' })
    migrationButton.current?.focus({ preventScroll: true })
  }, [migration, pending])
  useEffect(() => {
    if (!moved) return
    migrationResult.current?.scrollIntoView({ block: 'nearest' })
    migrationResult.current?.focus({ preventScroll: true })
  }, [moved])
  useEffect(() => {
    const panel = pendingEditor ? discardPanel.current : confirmDelete ? deletePanel.current : undefined
    panel?.scrollIntoView({ block: 'nearest' })
    panel?.focus({ preventScroll: true })
  }, [pendingEditor, confirmDelete])

  const change = (patch: Partial<Draft>) => { setDraft(current => ({ ...current, ...patch })); setDirty(true); setTestResult(undefined); setNotice(undefined); setConfirmDelete(false); setMigration(undefined) }
  const input = () => ({ ...(draft.id ? { id: draft.id } : {}), profile: { provider: draft.provider, model: draft.model, endpoint: draft.endpoint, ...capacityInput(), ...(draft.apiKey.trim() ? { apiKey: draft.apiKey } : {}) },
    useSavedKey: Boolean(draft.id && hasSavedKey && !draft.apiKey.trim() && !draft.removeKey) })
  const action = async (work: () => Promise<void>) => {
    setWorking(true); setError(''); setNotice(undefined)
    try { await work(); onChanged() }
    catch (error) { if (alive.current) setError(friendlyErrorText(error, t)); await refresh() }
    finally { if (alive.current) setWorking(false) }
  }
  const save = (use: boolean) => action(async () => {
    const result = await window.rove.model.save({ id: draft.id, revision: draft.revision, name: draft.name, provider: draft.provider, model: draft.model, endpoint: draft.endpoint, ...capacityInput(),
      key: draft.apiKey.trim() ? { action: 'replace', value: draft.apiKey } : { action: draft.removeKey ? 'remove' : 'keep' } })
    if (!alive.current) return
    setSnapshot(result.snapshot)
    setDraft(current => ({ ...current, id: result.id, revision: result.snapshot.revision, ...(result.credentialError ? {} : { apiKey: '', removeKey: false }) }))
    if (result.credentialError) { setError(t("Profile saved, but its key could not be saved: {credentialError}", { credentialError: result.credentialError })); return }
    setDirty(false)
    if (use) {
      try {
        const selected = await window.rove.model.select(result.id, result.snapshot.revision)
        if (!alive.current) return
        setSnapshot(selected); setDraft(current => ({ ...current, revision: selected.revision }))
        setNotice('saved-active')
      } catch (error) { throw new Error(t("Profile saved, but could not be selected: {value}", { value: friendlyErrorText(error, t) })) }
    } else setNotice('saved')
  })
  const select = (profile: SavedModelProfile | null) => action(async () => {
    const value = await window.rove.model.select(profile?.id ?? null, snapshot!.revision)
    if (!alive.current) return
    setSnapshot(value)
    // Selection only changed a different field; keep the user's draft content.
    if (draft.revision === snapshot!.revision) setDraft(current => ({ ...current, revision: value.revision }))
    setNotice(profile ? { name: profile.name } : 'cleared')
  })
  const testConnection = async () => {
    setTesting(true); setError(''); setTestResult(undefined)
    try {
      const result = await window.rove.model.test(input())
      if (alive.current) setTestResult(result)
    } catch (error) { if (alive.current) setError(friendlyErrorText(error, t)) }
    finally { if (alive.current) setTesting(false) }
  }

  return <dialog ref={dialog} className="settings-dialog model-dialog" aria-labelledby="models-title" onCancel={event => { event.preventDefault(); onClose() }}>
    <header>
      <div><h2 id="models-title">{t("Saved model profiles")}</h2><p>{t("Save and reuse a Chat Completions connection.")}</p></div>
      <button type="button" className="model-close" onClick={onClose} aria-label={t("Close saved profiles")} title={t("Close")}><Icon name="close" /></button>
    </header>
    {!snapshot ? <div className="model-loading"><p role="status">{t("Loading model profiles…")}</p>{error && <p className="error" role="alert">{error}</p>}</div> : <div className="model-layout">
      <nav className="model-profiles" aria-label={t("Saved model profiles")}>
        <div className="model-list-heading"><strong>{t("Saved profiles")}</strong><button className="workbench-button" disabled={pending} onClick={() => requestEdit(undefined, snapshot.revision)} aria-label={t("New profile")} title={t("New profile")}><Icon name="plus" /></button></div>
        <div className="model-profile-list">
          {!snapshot.profiles.length && <p className="empty-state">{t("Save a profile to use it again after restart.")}</p>}
          {snapshot.profiles.map(profile => <div className={`model-profile-row ${profile.id === draft.id ? 'selected' : ''}`} key={profile.id} data-model-profile={profile.id}>
            <button className="model-edit" disabled={pending} aria-current={profile.id === draft.id ? 'true' : undefined} aria-label={t("Edit {name}", { name: profile.name })} onClick={() => requestEdit(profile, snapshot.revision)}><strong>{profile.name}</strong><small>{profile.model}</small></button>
            <button className="model-use" disabled={pending || agentBusy} aria-label={t("Use {name}", { name: profile.name })} onClick={() => void select(profile)}>{t("Use")}</button>
          </div>)}
        </div>
        <details className="model-default model-disclosure">
          <summary>{t("Default model profile")}</summary>
          <p className="model-current" aria-label={t("Default model profile")}>{snapshot.active.profile ? `${snapshot.active.profile.provider} / ${snapshot.active.profile.model}` : t("No default saved profile")}
            <span>{snapshot.active.source === 'environment' ? t("Launch environment · overrides startup selection") : snapshot.active.source === 'temporary' ? t("This app run only") : snapshot.active.source === 'saved' ? t("Saved profile") : t("Choose a model from the conversation input menu")}</span></p>
          <button className="secondary" disabled={pending || agentBusy} onClick={() => void select(null)}>{t("Clear default")}</button>
          <p className="model-help">{t("Saved conversation models stay available. Clearing the default also disconnects any temporary connection. Launch environment settings apply again on restart.")}</p>
        </details>
      </nav>
      <form className="model-editor" onSubmit={event => { event.preventDefault(); if (canSave && !pending && !agentBusy) void save(true) }}>
        <div className="model-editor-fields">
          {snapshot.warning && <p className="model-notice" role="status">{snapshot.warning}</p>}
          {pendingEditor && <div ref={discardPanel} tabIndex={-1} className="model-notice" role="alert"><p>{t("Discard unsaved edits before opening ")}{pendingEditor.profile?.name ?? t("a new profile")}?</p><div className="model-actions"><button type="button" onClick={() => edit(pendingEditor.profile, pendingEditor.revision)}>{t("Discard edits")}</button><button type="button" className="secondary" onClick={() => setPendingEditor(undefined)}>{t("Keep editing")}</button></div></div>}
          <div className="model-field-grid">
            <label>{t("Profile name")}<input autoComplete="off" value={draft.name} disabled={pending} onChange={event => change({ name: event.target.value })} placeholder={t("For example, Local development")} /></label>
            <label>{t("Model ID")}<input value={draft.model} disabled={pending} onChange={event => change({ model: event.target.value })} placeholder={t("Model")} /></label>
          </div>
          <label>{t("API base URL")}<input value={draft.endpoint} disabled={pending} onChange={event => change({ endpoint: event.target.value })} placeholder={t("Endpoint")} type="url" /></label>
          <p className="model-help">{t("Use the API root, usually ending in ")}<code>/v1</code>{t(". Rove adds ")}<code>{"/chat/completions"}</code>.</p>
          <label>{t("API key")}<input value={draft.apiKey} disabled={pending || draft.removeKey} onChange={event => change({ apiKey: event.target.value })} placeholder={hasSavedKey ? t("Leave blank to keep the saved key") : t("Optional for local endpoints")} type="password" autoComplete="off" spellCheck={false} /></label>
          {hasSavedKey && <label className="model-checkbox"><input type="checkbox" checked={draft.removeKey} disabled={pending} onChange={event => change({ removeKey: event.target.checked, apiKey: '' })} />{t("Remove saved key and use no API key")}</label>}
          <p className="model-help">{draft.removeKey ? t("Saving will remove this profile’s saved key.") : hasSavedKey ? saved?.credential.configured ? t("A key is saved. Its value is never sent back to this editor.") : t("The saved key is missing. Enter a new key or choose no API key.") : t("An empty key uses the endpoint without API-key authentication.")}</p>
          {snapshot.active.source === 'environment' && !draft.id && <p className="model-help">{t("The launch environment’s key is not copied here. Enter a key explicitly to save it with this profile.")}</p>}
          {saved?.credentialError && <p className="model-notice">{saved.credentialError}</p>}
          {!snapshot.storage.available && <p className="model-notice" role="status">{snapshot.storage.message}</p>}
          {snapshot.storage.available && <p className="model-help">{t("Saved keys are encrypted with your operating system’s credential storage.")}</p>}
          <details className="model-disclosure" data-model-options="">
            <summary>{t("Advanced settings")}</summary>
            <div className="model-field-grid">
              <label>{t("Provider label")}<input value={draft.provider} disabled={pending} onChange={event => change({ provider: event.target.value })} placeholder={t("Provider")} /></label>
              <label>{t("Image input")}<select aria-label={t("Image input")} value={draft.imageInput === undefined ? 'catalog' : draft.imageInput ? 'enabled' : 'disabled'} disabled={pending} onChange={event => change({ imageInput: event.target.value === 'catalog' ? undefined : event.target.value === 'enabled' })}>
                <option value="catalog">{t("Use provider catalog")}</option><option value="enabled">{t("Supported")}</option><option value="disabled">{t("Not supported")}</option>
              </select></label>
              <label>{t("Context window (tokens)")}<input type="number" min="1" step="1" value={draft.contextWindow} disabled={pending} onChange={event => change({ contextWindow: event.target.value })} placeholder="262144" /></label>
              <label>{t("Maximum output tokens")}<input type="number" min="1" step="1" value={draft.maxTokens} disabled={pending} onChange={event => change({ maxTokens: event.target.value })} placeholder={t("Provider default")} /></label>
            </div>
            <p className="model-help">{t("For a custom vision model, choose Supported. Unknown models otherwise accept text only.")}</p>
            <p className="model-help">{t("Set the capacity supported by your model server. Automatic compaction starts at 80% of this window. An empty field uses the adapter default of 262,144 tokens.")}</p>
          </details>
          <details className="model-disclosure" data-profile-actions="">
            <summary>{t("Profile actions")}</summary>
            <div className="model-actions">
              <button type="button" className="secondary" disabled={!valid || pending || agentBusy} onClick={() => void action(async () => {
                await window.rove.model.use(input())
                setDraft(current => ({ ...current, apiKey: '' }))
                onClose()
              })}>{t("Use for this session")}</button>
              <button type="button" className="secondary" disabled={pending} onClick={() => requestEdit(snapshot.profiles.find(profile => profile.id === draft.id), snapshot.revision)}>{t("Reload editor")}</button>
              {draft.id && <><button ref={migrationTrigger} type="button" className="secondary" disabled={pending || agentBusy || dirty} onClick={() => void action(async () => {
                const review = await window.rove.model.reviewMigration(draft.id!, draft.revision)
                if (alive.current) { setMigration(review); setConfirmDelete(false) }
              })}>{t("Move to Models…")}</button><button type="button" className="stop-button" disabled={pending || agentBusy} onClick={() => { setConfirmDelete(true); setMigration(undefined) }}>{t("Delete profile")}</button></>}
            </div>
            {draft.id && <p className="model-help">{t("Move a saved profile to Settings → Models to use its connection from the CLI, SDK and ACP. Save or reload unsaved edits first.")}</p>}
            <p className="model-help">{t("Manage single-model Chat Completions connections and encrypted keys. For provider catalogs, model discovery, Responses or Anthropic Messages, use Settings → Models. Choose a model for each conversation from its input menu.")}</p>
          </details>
          {migration && <div ref={migrationPanel} className="model-notice" role="region" aria-label={t("Review model migration")}>
            <p>{t("Move “")}{saved?.name}{t("” to Settings → Models? Existing conversations keep the same model route. Future edits will use the Models page.")}</p>
            <p>{saved?.model} · {saved?.endpoint}</p>
            {hasSavedKey && <p>{t("Your API key will be stored in this computer’s system credential storage. The existing encrypted copy will be removed only after the move succeeds.")}</p>}
            <details><summary>{t("Storage details")}</summary><p>{t("Settings: ")}<code>{migration.settingsPath}</code></p><p>{t("Credentials: ")}<code>{migration.credentialsPath}</code></p></details>
            <div className="model-actions"><button ref={migrationButton} type="button" disabled={pending || agentBusy || dirty} onClick={() => void action(async () => {
              const result = await window.rove.model.migrate(draft.id!, draft.revision, migration.providerRevision, true)
              if (!alive.current) return
              setSnapshot(result.snapshot)
              edit(result.snapshot.profiles.find(profile => profile.id === draft.id), result.snapshot.revision)
              if (result.warning) setError(result.warning)
              else setNotice('moved')
              setMoved({ route: result.route, settingsPath: migration.settingsPath })
            })}>{hasSavedKey ? t("Move profile and store key locally") : t("Move profile")}</button><button type="button" className="secondary" disabled={pending} onClick={() => { setMigration(undefined); migrationTrigger.current?.focus() }}>{t("Keep saved profile")}</button></div>
          </div>}
          {confirmDelete && <div ref={deletePanel} tabIndex={-1} className="model-notice" role="alert"><p>{t("Delete “")}{saved?.name}{t("” and its saved key? Conversations using it will need another model. Other conversations keep their models.")}</p><div className="model-actions">
            <button type="button" className="stop-button" disabled={pending || agentBusy} onClick={() => void action(async () => {
              const value = await window.rove.model.remove(draft.id!, snapshot.revision)
              if (!alive.current) return
              setSnapshot(value); edit(undefined, value.revision); setNotice('removed')
            })}>{t("Delete ")}{saved?.name}</button><button type="button" className="secondary" onClick={() => setConfirmDelete(false)}>{t("Keep profile")}</button></div></div>}
          {moved && <div ref={migrationResult} tabIndex={-1} role="region" aria-label={t("Model migration result")} className="model-help"><p>{t("For CLI, SDK or ACP, set ")}<code>{"ROVE_SETTINGS_PATH"}</code> {t(" to ")}<code>{moved.settingsPath}</code>{t(". Provider route: ")}<code>{moved.route}</code>.</p><p>{t("Manage this connection in Settings → Models.")}</p></div>}
        </div>
        <footer className="model-editor-footer">
          {agentBusy && <p className="model-notice">{t("Tasks are running in this workspace. You can test a profile; finish or cancel all running tasks before changing saved models.")}</p>}
          {error && <p className="error" role="alert">{error}</p>}
          {notice && <p className="model-success" role="status">{typeof notice === 'object' ? t("Using {name}.", { name: notice.name }) : t(notices[notice])}</p>}
          {testing && <p role="status">{t("Waiting for the model…")}</p>}
          {testResult && <p className={testResult.ok ? 'model-success' : 'model-notice'} role="status">{testResult.ok ? t("Model responded in {value} s.", { value: (testResult.latencyMs / 1000).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) }) : testResult.message}</p>}
          <div className="model-footer-actions">
            <div className="model-actions"><button type="button" className="secondary" disabled={!valid || pending} onClick={() => void testConnection()}>{t("Test connection")}</button>
              {testing && <button type="button" className="secondary" onClick={() => void window.rove.model.cancelTest().catch(error => setError(friendlyErrorText(error, t)))}>{t("Cancel test")}</button>}
            </div>
            <div className="model-actions"><button type="button" className="secondary" disabled={!canSave || pending || agentBusy} onClick={() => void save(false)}>{t("Save profile")}</button><button type="submit" disabled={!canSave || pending || agentBusy}>{t("Save and use")}</button></div>
          </div>
          <p className="model-help">{t("Testing sends one small model request and may incur provider usage.")}</p>
        </footer>
      </form>
    </div>}
  </dialog>
}
