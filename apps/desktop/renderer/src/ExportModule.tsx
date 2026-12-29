import { useI18n } from './i18n.js'
import { useEffect, useId, useRef, useState } from 'react'
import { friendlyErrorText } from './friendly-error.js'

type InspectedModule = Awaited<ReturnType<typeof window.rove.modules.inspect>>

/** Export saved source through the native save dialog; publication stays explicit. */
export function ExportModule({ item, onClose }: { item: InspectedModule; onClose(): void }) {
  const { t, locale } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const result = useRef<HTMLDivElement>(null)
  const formId = useId()
  const [name, setName] = useState(item.key.startsWith('package:') ? item.key.slice('package:'.length) : `rove-plugin-${item.manifest.name}`)
  const [version, setVersion] = useState(item.package?.version ?? item.manifest.version)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [path, setPath] = useState('')
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  useEffect(() => { if (path) result.current?.scrollIntoView({ block: 'nearest' }) }, [path])
  return <dialog ref={dialog} className="module-review source-review module-export" aria-label={t("Export extension")} onCancel={event => { event.preventDefault(); if (!busy) onClose() }}>
    <header className="source-review-header"><h2>{t("Export ")}{item.manifest.name}</h2></header>
    <form id={formId} className="source-review-body" onSubmit={event => {
      event.preventDefault()
      if (busy) return
      setBusy(true); setError(''); setPath('')
      void window.rove.modules.export(item.key, item.digest, { name, version }).then(result => {
        if (result) setPath(result.path)
      }, error => setError(friendlyErrorText(error, t))).finally(() => setBusy(false))
    }}>
      <div className="module-export-fields">
        <label className="source-review-name">{t("Package name")}<input autoFocus required maxLength={214} value={name} disabled={busy} onChange={event => setName(event.target.value)} /></label>
        <label className="source-review-name">{t("Package version")}<input required value={version} disabled={busy} onChange={event => setVersion(event.target.value)} /></label>
      </div>
      <p>{t("Exports saved source. Save any running changes first.")}</p>
      <details className="source-review-help"><summary>{t("Sharing details")}</summary>
        <p>{t("Includes the saved background and interface code and the module metadata. Workspace data, stored credentials and extra files stay here. Paths written into source stay unchanged.")}</p>
        <p>{t("In a managed Rove installation, choose Modules → Library actions (…) → Install packages… → Install from file… to use the archive. You can share it directly without publishing to npm.")}</p>
      </details>
      {path && <div ref={result} role="status" className="module-export-result"><p>{t("Exported to ")}<span>{path.split(/[\\/]/).filter(Boolean).at(-1) ?? path}</span></p><details><summary>{t("File details")}</summary><code>{path}</code></details></div>}
    </form>
    <footer className="source-review-footer">
      {error && <p role="alert" className="error">{error}</p>}
      <div className="module-actions"><button className="review-close" type="button" disabled={busy} onClick={onClose}>{t("Close")}</button><button className="primary-action" type="submit" form={formId} disabled={busy}>{busy ? t("Exporting…") : t("Export package…")}</button></div>
    </footer>
  </dialog>
}
