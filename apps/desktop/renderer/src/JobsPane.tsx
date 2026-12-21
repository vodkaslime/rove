import { statusLabel } from './status-label.js'
import { useI18n } from './i18n.js'
import { useState } from 'react'
import type { PublicJobSnapshot } from '@rove/runtime'

/** Original Harness job snapshots; this view never reads the consuming output cursor. */
export function JobsPane({ jobs, sessionId }: { jobs: PublicJobSnapshot[]; sessionId: string }) {
  const { t, locale } = useI18n()
  const [error, setError] = useState('')
  const [stopping, setStopping] = useState<ReadonlySet<string>>(new Set())
  if (!jobs.length) return null
  const active = jobs.filter(job => job.status === 'running' || job.status === 'stopping')
  const ordered = [...jobs].sort((a, b) => Number(b.status === 'running' || b.status === 'stopping') - Number(a.status === 'running' || a.status === 'stopping') || b.startedAt - a.startedAt)
  const stop = async (id: string) => {
    setError('')
    setStopping(ids => new Set([...ids, id]))
    try { await window.rove.jobs.stop(id, sessionId) }
    catch (error) { setError(error instanceof Error ? error.message : String(error)) }
    finally { setStopping(ids => { const next = new Set(ids); next.delete(id); return next }) }
  }
  return <details className="jobs-pane" open>
    <summary>{t("Background tasks ")}<span>{active.length} {t(" active · ")}{jobs.length} {t(" total")}</span></summary>
    <div className="job-list">
      {ordered.map(job => <div className="job-row" key={job.id} data-job-id={job.id}>
        <div className="job-description"><strong title={job.label}>{job.label}</strong>
          <small>{job.id} · <span className="job-status">{statusLabel(t, job.status)}</span>{job.detail ? ` · ${job.detail}` : ''}</small></div>
        {(job.status === 'running' || job.status === 'stopping') && <button className="stop-button" disabled={job.status === 'stopping' || stopping.has(job.id)} onClick={() => void stop(job.id)} aria-label={t("Stop {id}", { id: job.id })}>{job.status === 'stopping' || stopping.has(job.id) ? t("Stopping…") : t("Stop")}</button>}
      </div>)}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
  </details>
}
