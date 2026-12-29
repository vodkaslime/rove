import { statusLabel } from './status-label.js'
import { useI18n } from './i18n.js'
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { DynamicPackage, DynamicPlugin, ModuleView } from '@rove/runtime'
import type { ClientRuntime } from './client-types.js'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { ModuleSource } from './ModuleSource.js'
import { friendlyErrorText } from './friendly-error.js'

export function DynamicPluginsPane({ client, sessionId, plugins, views, refresh, embedded = false, actions }: { client: ClientRuntime; sessionId: string; plugins: DynamicPlugin[]; views: ModuleView[]; refresh(): void; embedded?: boolean; actions?: ReactNode }) {
  const { t, locale } = useI18n()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<string>()
  const [selected, setSelected] = useState<Record<string, string>>({})
  const [source, setSource] = useState<DynamicPackage>()
  const [saveName, setSaveName] = useState('')
  const loaded = useSyncExternalStore(fn => client.runner.subscribe(fn), () => client.runner.getSnapshot())
  const dialog = useRef<HTMLDialogElement>(null)
  const sourceOpener = useRef<HTMLButtonElement>(null)
  const saveInput = useRef<HTMLInputElement>(null)
  const saveFormId = useId()
  useEffect(() => {
    if (source && !busy && !dialog.current?.open) {
      dialog.current?.showModal()
      saveInput.current?.focus()
    }
  }, [source, busy])
  const closeSource = () => {
    dialog.current?.close(); setSource(undefined)
    requestAnimationFrame(() => { if (sourceOpener.current?.isConnected) sourceOpener.current.focus() })
  }
  const act = async (id: string, work: () => Promise<unknown>) => {
    setBusy(id); setError('')
    try { await work() } catch (error) { setError(friendlyErrorText(error, t)) }
    finally { setBusy(undefined); refresh() }
  }
  return <section className="dynamic-plugins" aria-label={embedded ? t("Module runtime") : t("Temporary extensions")}>
    {error && <p className="error" role="alert">{error}</p>}
    <div className={embedded ? 'plugin-runtime-controls' : 'module-cards'}>{plugins.map(plugin => {
      const version = selected[plugin.pluginId] ?? plugin.nextPackageId ?? plugin.currentPackageId ?? plugin.packageId
      const view = plugin.activeRun && views.find(view => plugin.viewKeys?.includes(view.module)
        ?? (view.module === plugin.pluginId || plugin.packages.some(pkg => pkg.name === view.module)))
      return <article className={embedded ? 'plugin-runtime' : 'module-card'} key={plugin.pluginId} aria-label={t("Extension {name}", { name: plugin.name })}>
        <div className={embedded ? 'module-actions' : 'library-module-actions'}>
          {!embedded && actions}
          {!plugin.projectName && (plugin.activeRun
            ? <button disabled={Boolean(busy)} onClick={() => void act(plugin.pluginId, () => window.rove.plugins.stop(plugin.pluginId))}>{t("Disable")}</button>
            : <button disabled={Boolean(busy) || plugin.latestRun?.status === 'awaiting-approval'} onClick={() => void act(plugin.pluginId, async () => {
              const source = await window.rove.plugins.inspect(plugin.pluginId, version)
              await client.runner.startUserRun({ agentId: plugin.sessionId as SessionId, pluginId: source.pluginId, packageId: source.packageId,
                mode: source.currentPackageId && source.currentPackageId !== source.packageId ? 'update' : 'run', hasClientHalf: source.code.client !== undefined })
              await window.rove.plugins.activated(source.pluginId)
            })}>{t("Enable")}</button>)}
          <button disabled={Boolean(busy)} onClick={event => { sourceOpener.current = event.currentTarget; void act(plugin.pluginId, async () => {
            setSource(await window.rove.plugins.inspect(plugin.pluginId, version))
            setSaveName(plugin.projectName && !plugin.projectName.startsWith('package:') ? plugin.projectName : plugin.name.toLowerCase().replace(/^package:/, '').replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '').slice(0, 49))
          }) }}>{t("Source and save")}</button>
        </div>
        {plugin.sessionId !== sessionId && <button className="config-button" onClick={() => void act(plugin.pluginId, () => client.sessionList.openAuthor(plugin.sessionId, plugin.parentSessionId))}>{t("Open owning conversation")}</button>}
        {plugin.latestRun?.error && <p role="alert">{t("The extension could not be started. Open Extensions to review it.")}</p>}
        {plugin.latestRun?.host.waitingFor.length ? <p>{t("This extension is waiting for a service to become ready.")}</p> : null}
        <details className="module-details"><summary>{t("Versions and runtime")}</summary>
        <small>{plugin.currentPackageId ? t("Version selected") : t("No version selected")}</small>
        {loaded.some(item => item.pluginId === plugin.pluginId) && <small>{t("Interface loaded on this page")}</small>}
        {!embedded && view && <><p>{view.text}</p><dl>{Object.entries(view.values).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></>}
        <label className="plugin-version">{t("Version ")}<select aria-label={t("Version of {name}", { name: plugin.name })} value={version} onChange={event => setSelected({ ...selected, [plugin.pluginId]: event.target.value })}>
          {plugin.packages.map(pkg => <option value={pkg.packageId} key={pkg.packageId}>{pkg.name}{pkg.packageId === plugin.currentPackageId ? t(" (current)") : ''}</option>)}
        </select></label>
        </details>
      </article>
    })}</div>
    {source && <dialog ref={dialog} className="module-review source-review" aria-label={t("Extension source")} onCancel={event => { event.preventDefault(); if (!busy) closeSource() }}>
      <header className="source-review-header"><h2>{source.name}</h2><span>{t("Save a version")}</span></header>
      <form id={saveFormId} className="source-review-body" onSubmit={event => { event.preventDefault(); if (!busy) void act(source.pluginId, async () => { await window.rove.plugins.save(source.pluginId, source.packageId, saveName); closeSource() }) }}>
        <label className="source-review-name">{t("Module name")}<input ref={saveInput} value={saveName} disabled={Boolean(busy)} onChange={event => setSaveName(event.target.value)} pattern="[a-z0-9](?:[a-z0-9]|-){1,48}" maxLength={49} required autoComplete="off" spellCheck={false} /></label>
        <p>{t("Create a draft for review. The running version stays unchanged.")}</p>
        <details className="source-review-help"><summary>{t("Version details")}</summary>
          <p className="source-location">{t("Selected version will be saved as a review draft.")}</p>
          <p>{t("Saving copies this exact version. Installation can reuse an ordinary conversation's live extension when it is not already owned by another module. Source from a subagent starts a separate workspace run with fresh state.")}</p>
        </details>
        <ModuleSource source={source.code.host} clientSource={source.code.client} />
      </form>
      <footer className="source-review-footer">
        {error && <p role="alert" className="error">{error}</p>}
        <div className="module-actions"><button className="review-close" disabled={Boolean(busy)} type="button" onClick={closeSource}>{t("Close")}</button><button className="primary-action" disabled={Boolean(busy)} type="submit" form={saveFormId}>{busy ? t("Saving…") : t("Save draft")}</button></div>
      </footer>
    </dialog>}
  </section>
}
