import { useI18n } from './i18n.js'
import { useEffect, useRef, useState } from 'react'
import type { ModuleDraftInfo, ModuleSourceSnapshot } from '@rove/runtime'
import { friendlyErrorText } from './friendly-error.js'
import { ModuleSource } from './ModuleSource.js'

/** Source transfer only; the existing draft review owns saving and activation. */
export function ImportModule({ source, workspaceRoot, names, onClose, onPrepared }: {
  source: ModuleSourceSnapshot; workspaceRoot: string; names: string[]; onClose(): void; onPrepared(draft: ModuleDraftInfo): void
}) {
  const { t, locale } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(source.manifest.name)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const collision = names.includes(name)
  useEffect(() => { const element = dialog.current!; element.showModal(); return () => element.close() }, [])
  return <dialog ref={dialog} className="module-review source-review module-import" aria-label={t("Import module source")} onCancel={event => { event.preventDefault(); if (!busy) onClose() }}>
    <header className="source-review-header"><h2>{t("Import module")}</h2><span>{source.manifest.name} · {source.manifest.version}</span></header>
    <form id="module-import-form" className="source-review-body" onSubmit={event => {
      event.preventDefault()
      if (busy || collision) return
      setBusy(true); setError('')
      void window.rove.modules.importSource({ manifest: source.manifest, source: source.source, clientSource: source.clientSource }, name, workspaceRoot)
        .then(onPrepared, error => setError(friendlyErrorText(error, t))).finally(() => setBusy(false))
    }}>
      <label className="source-review-name">{t("Module name")}<input autoFocus required pattern="[a-z0-9](?:[a-z0-9]|-){1,48}" maxLength={49} value={name} disabled={busy} onChange={event => { setName(event.target.value); setError('') }} /></label>
      <p className="module-import-destination">{window.rove.connections.remote ? t("Remote folder") : t("Folder")}: {workspaceRoot.split(/[\\/]/).filter(Boolean).at(-1) ?? workspaceRoot}<details><summary>{t("Folder details")}</summary><code>{workspaceRoot}</code></details></p>
      {collision && <p role="status">{t("A module already uses that name. Choose another name to keep both.")}</p>}
      {name !== source.manifest.name && <p>{t("The copy gets a new name; its saved settings and links stay with the copied source.")}</p>}
      <details className="source-review-help"><summary>{t("What is copied")}</summary><p>{t("Only the saved module description and its background and interface code. Settings, credentials, extra files and running state stay with the original.")}</p></details>
      <details className="module-import-source"><summary>{t("Source to import")}</summary>
        <ModuleSource {...source} />
      </details>
    </form>
    <footer className="source-review-footer">
      {error && <p role="alert" className="error">{error}</p>}
      <div className="module-actions"><small>{t("Creates a draft. Nothing runs.")}</small><button type="button" disabled={busy} onClick={onClose}>{t("Cancel")}</button><button type="submit" form="module-import-form" disabled={busy || collision}>{busy ? t("Preparing…") : t("Create review draft")}</button></div>
    </footer>
  </dialog>
}
