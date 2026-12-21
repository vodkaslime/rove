import { statusLabel } from '../../../../apps/desktop/renderer/src/status-label.js'
import { useI18n } from '../../../../apps/desktop/renderer/src/i18n.js'
import type { TerminalContext } from '@rove/runtime'

/** The same immutable capture is previewed in the composer and replayed in history. */
export function TerminalContextCard({ capture, onRemove }: { capture: TerminalContext; onRemove?(): void }) {
  const { t, locale } = useI18n()
  const kind = capture.kind === 'selection' ? t("Selection") : capture.kind === 'command' ? t("Command") : t("Screen")
  const status = statusLabel(t, capture.terminal.phase)
  const capturedAt = new Date(capture.capturedAt).toLocaleTimeString(locale)
  return <article className="terminal-context-card" aria-label={t("Terminal context from {name}", { name: capture.terminal.name })}>
    {onRemove && <button className="terminal-context-remove" type="button" aria-label={t("Remove terminal context from {name}", { name: capture.terminal.name })} onClick={onRemove}>{t("Remove")}</button>}
    <details>
      <summary className="terminal-context-summary">
        <span className="terminal-context-label"><strong>{capture.terminal.name} · {kind}</strong><small>{status} · {capturedAt}{capture.buffer === 'alternate' ? t(" · Full-screen app") : ''}</small></span>
        <span className="terminal-context-preview">{t("Preview captured text")}{capture.truncated ? t(" · Truncated") : ''}</span>
      </summary>
      <div className="terminal-context-body">
        {capture.command && <p className="terminal-context-location">{statusLabel(t, capture.command.status)}{capture.command.succeeded !== undefined ? capture.command.succeeded ? t(" · Succeeded") : t(" · Failed") : capture.command.exitCode === undefined ? '' : t(" · Exit {exitCode}", { exitCode: capture.command.exitCode })}{capture.command.cwd ? ` · ${capture.command.cwd}` : ''}</p>}
        <p className="terminal-context-location">{t("Started in {path}", { path: capture.terminal.initialCwd })}</p>
        {capture.terminal.observedDirectory && <p className="terminal-context-location">{t("Local process directory: {path} · observed at {time}", { path: capture.terminal.observedDirectory.path, time: new Date(capture.terminal.observedDirectory.capturedAt).toLocaleTimeString(locale) })}</p>}
        {capture.terminal.reportedDirectory && <p className="terminal-context-location">{t("Shell-reported directory: {host}:{path}", { host: capture.terminal.reportedDirectory.host || t("Local"), path: capture.terminal.reportedDirectory.path })}</p>}
        <pre>{capture.text}</pre>
        {capture.truncated && <p>{t("Earlier output or part of the selection was omitted from this capture.")}</p>}
      </div>
    </details>
  </article>
}
