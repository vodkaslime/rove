import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { useI18n, withLocale } from '../../../../apps/desktop/renderer/src/i18n.js'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { friendlyErrorText } from '../../../../apps/desktop/renderer/src/friendly-error.js'

type Download = Awaited<ReturnType<Window['rove']['files']['downloadState']>>
interface State { download: Download; expanded: boolean; error?: string }
const busy = (download: Download) => download?.phase === 'choosing' || download?.phase === 'downloading'
const shortPath = (value: string) => value.split(/[\\/]/).filter(Boolean).at(-1) || value

/** Content actions extend the original preview menu; native progress outlives that menu and its tab. */
export function installFileDownloads(ctx: Context) {
  if (!window.rove.connections.remote) return
  const store = createSnapshotStore<State>({ download: null, expanded: false })
  let active = true, revision = 0
  const refresh = async (revealNew = false) => {
    const current = ++revision
    try {
      const download = await window.rove.files.downloadState()
      if (active && current === revision) {
        const previous = store.getSnapshot()
        // Native attempt identity covers every caller, including workspace modules.
        // Progress for an existing attempt respects dismissal; startup stays quiet.
        const started = revealNew && download && download.id !== previous.download?.id
        store.set({ ...previous, download, expanded: started ? true : previous.expanded, error: started ? undefined : previous.error })
      }
    } catch (error) { if (active && current === revision) store.set({ ...store.getSnapshot(), error: error instanceof Error ? error.message : String(error) }) }
  }
  const action = async (run: () => Promise<void>) => {
    store.set({ ...store.getSnapshot(), expanded: true, error: undefined })
    try { await run() }
    catch (error) { if (active) store.set({ ...store.getSnapshot(), error: error instanceof Error ? error.message : String(error) }) }
    finally { if (active) await refresh() }
  }
  ctx.effect(() => {
    const off = window.rove.files.onDownloadChanged(() => { void refresh(true) })
    void refresh()
    return () => { active = false; revision++; off() }
  })
  ctx.slots.inject('rove.header.actions', () => ctx.slots.register({ name: 'rove.header.actions', id: 'rove-file-downloads' },
    withLocale(ctx, function FileDownloads() {
  const { t, locale } = useI18n()
      const { download, expanded, error } = useSyncExternalStore(store.subscribe, store.getSnapshot)
      const [acting, setActing] = useState(false)
      const container = useRef<HTMLDivElement>(null)
      const trigger = useRef<HTMLButtonElement>(null)
      useEffect(() => {
        if (!expanded) return
        const dismiss = (event: PointerEvent) => {
          if (event.target instanceof Node && !container.current?.contains(event.target)) store.set({ ...store.getSnapshot(), expanded: false })
        }
        const escape = (event: KeyboardEvent) => {
          if (event.key !== 'Escape') return
          store.set({ ...store.getSnapshot(), expanded: false }); trigger.current?.focus()
        }
        document.addEventListener('pointerdown', dismiss)
        document.addEventListener('keydown', escape)
        return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', escape) }
      }, [expanded])
      if (!download && !error && !expanded) return null
      const toggle = () => store.set({ ...store.getSnapshot(), expanded: !expanded })
      const run = async (operation: () => Promise<void>) => { setActing(true); try { await action(operation) } finally { setActing(false) } }
      const label = download?.phase === 'saved' ? download.opened ? t("Saved and opened") : t("Saved to this computer")
        : download?.phase === 'cancelled' ? t("Download cancelled") : download?.phase === 'failed' ? t("Download failed")
        : download?.phase === 'downloading' ? t("Downloading…") : t("Preparing download…")
      return <div className="file-download-control" ref={container}>
        <button ref={trigger} aria-expanded={expanded} onClick={toggle}>{busy(download) ? t("Downloading…") : t("Downloads")}</button>
        {expanded && <section className="file-download-panel" aria-label={t("File download")}>
          <div className="file-download-heading"><strong>{t("File download")}</strong><button aria-label={t("Hide download details")} onClick={toggle}>×</button></div>
          {download && <div className="file-download-path"><strong>{t("File")}</strong><br />{shortPath(download.source)}<details><summary>{t("Connection details")}</summary><code>{download.source}</code></details></div>}
          <p role="status">{label}</p>
          {download?.phase === 'downloading' && <>
            <progress aria-label={t("Download progress")} max={download.total || undefined} value={download.total ? download.received : undefined} />
            <small>{download.total === undefined
              ? t('Bytes received: {received}', { received: download.received.toLocaleString(locale) })
              : t('Bytes received: {received} of {total}', { received: download.received.toLocaleString(locale), total: download.total.toLocaleString(locale) })}</small>
          </>}
          {download?.destination && <div className="file-download-path"><strong>{t("Saved file")}</strong><br />{shortPath(download.destination)}<details><summary>{t("File details")}</summary><code>{download.destination}</code></details></div>}
          {(error || download?.error) && <p role="alert">{friendlyErrorText(error || download?.error, t)}</p>}
          {busy(download) && <button disabled={acting} onClick={() => void run(() => window.rove.files.cancelDownload())}>{t("Cancel download")}</button>}
          {download?.phase === 'saved' && <button disabled={acting} onClick={() => void run(() => window.rove.files.openDownload())}>{t("Open downloaded file")}</button>}
          {download && (download.phase === 'failed' || download.phase === 'cancelled') && <button disabled={acting}
            onClick={() => void action(() => window.rove.files.save(download.sessionId, download.source, false))}>{t("Try download again…")}</button>}
        </section>}
      </div>
    })))
}
