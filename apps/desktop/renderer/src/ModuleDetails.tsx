import { statusLabel, moduleRecoveryLabel } from './status-label.js'
import { useI18n } from './i18n.js'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ModuleView, RoveModule, ModuleTemplate, ModuleDraftInfo, DynamicPlugin, ModuleSourceSnapshot } from '@rove/runtime'
import { DraftsPane } from './DraftsPane.js'
import { DynamicPluginsPane } from './DynamicPluginsPane.js'
import type { ClientRuntime } from './client-types.js'
import { runProjectClient } from './project-run.js'
import { ExportModule } from './ExportModule.js'
import { ActionMenu, Icon } from './WorkbenchControls.js'
import { ModuleIcon } from './ModuleIcon.js'
import { ModuleSource } from './ModuleSource.js'
import { friendlyErrorText } from './friendly-error.js'

export function ModuleDetails({ client, sessionId, modules, plugins, views, drafts, refresh, create = false, onCreated, onCopy, actions }: { onCopy?(source: ModuleSourceSnapshot): void; onCreated?(name: string): void; create?: boolean; actions?: ReactNode; client: ClientRuntime; sessionId: string; modules: RoveModule[]; plugins: DynamicPlugin[]; views: ModuleView[]; drafts: ModuleDraftInfo[]; refresh: () => void }) {
  const { t, locale } = useI18n()
  const moduleName = (module: RoveModule) => module.packageName === '@rove/agent-reactions' ? t("Active mode") : module.displayName ?? module.name
  const reviewDialog = useRef<HTMLDialogElement>(null)
  const reviewOpener = useRef<HTMLButtonElement>(null)
  const exportOpener = useRef<HTMLButtonElement>(null)
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(create)
  const [description, setDescription] = useState('')
  const [template, setTemplate] = useState<ModuleTemplate>('system-metrics')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [review, setReview] = useState<Awaited<ReturnType<typeof window.rove.modules.inspect>>>()
  const [exporting, setExporting] = useState<Awaited<ReturnType<typeof window.rove.modules.inspect>>>()
  useEffect(() => { if (review) reviewDialog.current?.showModal() }, [review])
  const closeReview = () => {
    reviewDialog.current?.close(); setReview(undefined)
    requestAnimationFrame(() => reviewOpener.current?.focus())
  }
  const projects = modules.filter(module => module.source !== 'builtin')
  const temporary = plugins.filter(plugin => !plugin.projectName)
  const load = async (name: string, digest?: string) => {
    const module = await window.rove.modules.load(name, digest)
    await runProjectClient(client, sessionId, module)
  }
  const run = async (action: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    setError('')
    try { await action() } catch (error) { setError(friendlyErrorText(error, t)) }
    finally { refresh(); setBusy(false) }
  }
  const stop = async (name?: string) => {
    setStopping(true)
    try { if (name) await window.rove.modules.stop(name); else await window.rove.modules.stopAll() }
    catch (error) { setError(friendlyErrorText(error, t)) }
    finally { setStopping(false); refresh() }
  }
  return <section className="module-workflows" aria-label={t("Module controls")}>
    {creating && <form id="module-create-form" className="module-create" onSubmit={event => {
      event.preventDefault()
      void run(async () => {
        const descriptions = { 'system-metrics': t("Local system metrics"), note: t("My workspace note"), 'terminal-presets': t("Reusable Terminal preferences"), 'output-filter': t("Reusable command output filter"), 'output-inspector': t("Inspect filtered command output"), 'text-editor': t("Edit text and Markdown files"), 'editor-preferences': t("Configure an editor module"), 'terminal-to-editor': t("Insert command output into a document") }
        const module = await window.rove.modules.create({ name, description: description.trim() || descriptions[template], template })
        await runProjectClient(client, sessionId, module)
        onCreated?.(name); setName(''); setDescription(''); setCreating(false)
      })
    }}>
      <label>{t("Name")}<input autoFocus aria-label={t("Module name")} placeholder={"laptop-stats"} autoComplete="off" spellCheck={false} pattern="[a-z0-9](?:[a-z0-9]|-){1,48}" required value={name} onChange={event => setName(event.target.value)} /></label>
      <label>{t("Template")}<select aria-label={t("Module template")} value={template} onChange={event => setTemplate(event.target.value as ModuleTemplate)}>
        <option value="system-metrics">{t("System metrics")}</option><option value="note">{t("Note")}</option>
        <option value="terminal-presets">{t("Terminal presets")}</option>
        <option value="output-filter">{t("Output filter")}</option>
        <option value="output-inspector">{t("Output inspector")}</option>
        <option value="text-editor">{t("Text editor")}</option>
        <option value="editor-preferences">{t("Editor preferences")}</option>
        <option value="terminal-to-editor">{t("Terminal to editor")}</option>
      </select></label>
      <label className="module-description-field">{t("Description")}<input aria-label={t("Module description")} placeholder={t("What this module does…")} value={description} onChange={event => setDescription(event.target.value)} /></label>
      <button className="primary-action" disabled={busy} type="submit">{t("Create module")}</button>
    </form>}
    {error && <p className="error" role="alert">{error}</p>}
    {temporary.length > 0 && <DynamicPluginsPane client={client} sessionId={sessionId} plugins={temporary} views={views} refresh={refresh} actions={actions} />}
    <DraftsPane client={client} sessionId={sessionId} drafts={drafts} refresh={refresh} />
    <div className="module-cards">
      {projects.map(module => {
        const active = ['active', 'waiting', 'starting', 'awaiting-approval'].includes(module.status ?? '')
        const inspect = () => {
          reviewOpener.current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null
          void run(async () => setReview(await window.rove.modules.inspect(module.name)))
        }
        return <article className="module-card" key={module.name} aria-label={t("{value} module {name}", { value: module.packageName ? t("Installed") : t("Saved"), name: moduleName(module) })}>
          <header className="library-module-actions">{actions}<span className="module-title"><ModuleIcon icon={module.icon} name={module.name} packageName={module.packageName} /><strong>{moduleName(module)}</strong></span><div className="module-row-actions"><span className={`module-status ${module.status ?? 'available'}`}>{statusLabel(t, module.status)}</span>
            {!active && <button disabled={busy} onClick={() => void run(async () => {
              await load(module.name)
              if (['@rove/editor', '@rove/kitty-mode', '@rove/quake', '@rove/party-popper', '@rove/memo', '@rove/media', '@rove/mail', '@rove/agent-reactions'].includes(module.packageName ?? '')) {
                const source = await window.rove.modules.inspect(module.name)
                await window.rove.modules.setStartup(module.name, true, source.digest)
              }
            })}>{t("Enable")}</button>}
              <ActionMenu label={t("Actions for {name}", { name: moduleName(module) })} actions={[
              { id: 'source', label: t("Review source"), disabled: busy, run: inspect },
              { id: 'reload', label: module.hasClientHalf ? t("Load saved version") : t("Reload"), disabled: busy || module.status === 'awaiting-approval' || module.status === 'starting', run: () => { void run(() => load(module.name)) } },
              { id: 'export', label: t("Export extension"), disabled: busy, run: () => {
                exportOpener.current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null
                void run(async () => setExporting(await window.rove.modules.inspect(module.name)))
              } },
              ...(onCopy ? [{ id: 'copy', label: t("Make editable copy…"), disabled: busy, run: () => { void run(async () => onCopy(await window.rove.modules.inspect(module.name))) } }] : []),
              ...(module.startup && module.startup !== 'manual' ? [{ id: 'manual', label: t("Use manual startup"), disabled: busy, run: () => { void run(() => window.rove.modules.setStartup(module.name, false)) } }] : []),
              ...(active ? [{ id: 'divider', type: 'separator' as const }, { id: 'disable', label: t("Disable"), disabled: busy, run: () => { void run(() => window.rove.modules.remove(module.name)) } }] : []),
            ]}>{t("Manage ")}<Icon name="more" /></ActionMenu>
          </div></header>
          {module.error && <div className="error" role="alert"><p>{friendlyErrorText(module.error, t)}</p><details><summary>{t("Error details")}</summary><pre>{module.error}</pre></details></div>}
          {module.recovery && <p role="status">{moduleRecoveryLabel(t, module.recovery)}</p>}
          {module.startup === 'changed' && <p className="module-review-notice" role="status">{t("Saved source changed. Automatic startup is paused. ")}<button disabled={busy} onClick={inspect}>{t("Review source")}</button></p>}
          {module.waitingFor?.length ? <p role="status">{t("This module is waiting for a service to become ready.")}</p> : null}
          {module.unsavedChanges && <p role="status">{t("Running changes are not saved. Use Source and save to keep this version.")}</p>}
          {module.savedChanges && <p role="status">{t("Saved files changed while this version was running. Load the saved version to apply them.")}</p>}
          <div className="module-details">
          {module.packageName && <small>{t("Installed module")} · {module.version}</small>}
          <p>{module.startup === 'automatic' ? t("Starts with this workspace when enabled.") : module.startup === 'changed' ? t("Automatic startup is paused until you review the changed source.") : t("Starts manually.")}</p>
          {module.pluginId && <DynamicPluginsPane embedded client={client} sessionId={sessionId} plugins={plugins.filter(plugin => plugin.pluginId === module.pluginId)} views={views} refresh={refresh} />}
          </div>
        </article>
      })}
    </div>
    {review && <dialog ref={reviewDialog} aria-label={t("Review module")} className="module-review source-review" onCancel={event => { event.preventDefault(); if (!busy) closeReview() }}>
      <header className="source-review-header"><h2 tabIndex={-1} autoFocus>{review.manifest.name}</h2><span>{t("Saved source")}</span></header>
      <div className="source-review-body">
        <p>{review.manifest.description}</p>
        <details className="source-review-help"><summary>{t("Location, runtime and startup")}</summary>
          <p className="source-location">{t("Saved module metadata")}</p>
          <p>{t("Extensions run in Rove’s managed environment. Declared services describe what an extension expects; they do not grant extra access to your computer.")}</p>
          <p>{t("Run and start with workspace reopens this saved version automatically. Edited source needs a new review. Disable stops the module and prevents startup; manual startup keeps the current run.")}</p>
        </details>
        <ModuleSource {...review} prefix="Saved" />
      </div>
      <footer className="source-review-footer">
        {error && <p className="error" role="alert">{error}</p>}
        <div className="module-actions"><button className="review-close" disabled={busy} onClick={closeReview}>{t("Close")}</button>
          <button className="primary-action" disabled={busy} onClick={() => void run(async () => { await load(review.key, review.digest); closeReview() })}>{t("Run module")}</button>
          <button disabled={busy} onClick={() => void run(async () => {
            await load(review.key, review.digest)
            await window.rove.modules.setStartup(review.key, true, review.digest)
            closeReview()
          })}>{t("Run and start with workspace")}</button>
          {busy && <button className="stop-button" disabled={stopping} onClick={() => void stop(review.key)}>{t("Stop module")}</button>}
        </div>
      </footer>
    </dialog>}
    {exporting && <ExportModule item={exporting} onClose={() => {
      setExporting(undefined)
      requestAnimationFrame(() => { if (exportOpener.current?.isConnected) exportOpener.current.focus() })
    }} />}
  </section>
}
