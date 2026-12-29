import { useI18n } from './i18n.js'
import { useCallback, useState, useSyncExternalStore } from 'react'
import type { SessionBinding } from '@deepseek-ai/dsh-api-session-controller/client'
import type { AppProps } from './client-types.js'
import { SessionsPane } from './SessionsPane.js'
import { ActionMenu, Icon } from './WorkbenchControls.js'
import { friendlyErrorText } from './friendly-error.js'

/** Child history and controls use the original catalog-addressed Session face. */
export function SubagentPane({ client, renderSlot, binding, onRefresh }: Pick<AppProps, 'client' | 'renderSlot'> & { binding: SessionBinding; onRefresh(): void }) {
  const { t, locale } = useI18n()
  const subscribeSession = useCallback((listener: () => void) => binding.session.subscribe(listener), [binding])
  const snapshotSession = useCallback(() => binding.session.getSnapshot(), [binding])
  const session = useSyncExternalStore(subscribeSession, snapshotSession)
  const list = useSyncExternalStore(client.sessionList.store.subscribe, client.sessionList.store.getSnapshot)
  const interactions = client.ctx.uiSession.pendingInteractions
  const pending = useSyncExternalStore(interactions.subscribe, interactions.getSnapshot).get(binding.sessionId)
  const title = list.byId[binding.sessionId]?.displayTitle ?? t("Subagent")
  const [error, setError] = useState('')
  const [openingParent, setOpeningParent] = useState(false)
  const [showSessions, setShowSessions] = useState(false)
  return <aside className="chat-pane subagent-pane" aria-label={t("Subagent conversation")}>
    <div className="pane-header agent-heading"><h1 title={title}><Icon name="chat" /> {t(" Subagent")}</h1>
      <div className="header-actions">
      <button className="workbench-button" aria-label={t("Conversations")} title={t("Conversation history")} disabled={openingParent} onClick={() => setShowSessions(true)}><Icon name="history" /></button>
      <button className="config-button" disabled={openingParent} onClick={() => {
        setOpeningParent(true); setError('')
        void client.sessionList.showParent().catch(error => setError(friendlyErrorText(error, t))).finally(() => setOpeningParent(false))
      }}>{t("Back to parent")}</button>
      {session.running && pending && session.subagent?.address.mode === 'continuable' && <ActionMenu label={t("Agent options")} actions={[
        { id: 'stop', label: t("Stop generating"), icon: 'stop', run: () => {
          setError('')
          void binding.session.cancel().then(result => { if (!result.ok) setError(friendlyErrorText(new Error(result.error.message), t)) }, error => setError(friendlyErrorText(error, t)))
        } },
      ]} />}
      </div>
    </div>
    {showSessions && <SessionsPane client={client} currentId={binding.sessionId} onSelected={onRefresh} onClose={() => setShowSessions(false)} />}
    <p className="agent-status" role="status">{session.running ? t("Subagent running") : session.openState === 'loading' ? t("Loading subagent history…") : t("Subagent history")}</p>
    {session.openError && <p className="error" role="alert">{friendlyErrorText(session.openError, t)}</p>}
    {session.lastAgentError && <p className="error" role="alert">{t("The Agent could not finish this conversation. Try again.")}</p>}
    {session.promptError && <p className="error" role="alert">{friendlyErrorText(session.promptError.error, t)}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    <section className="conversation-history original-conversation" aria-label={t("Task history")}>{renderSlot('main', {}, { entryKey: 'conversation' })}</section>
  </aside>
}
