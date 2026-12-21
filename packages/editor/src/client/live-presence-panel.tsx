import { useId, useSyncExternalStore } from 'react'
import type { Translate } from '@rove/runtime/i18n'
import type { LivePeer } from '../shared/live-presence.js'
import { liveNameStore } from './live-presence-profile.js'
import { livePeerColor } from './live-presence-view.js'
import css from './live-presence.module.css'

export function LivePresencePanel({ t, session }: { t: Translate; session?: { clientID: string; peers: readonly LivePeer[]; error: string } }) {
  const store = liveNameStore(), name = useSyncExternalStore(store.subscribe, store.getSnapshot), id = useId()
  return <div className={css.people}>
    <label htmlFor={id}>{t('Live editing name')}</label>
    <input id={id} value={typeof name === 'string' ? name : ''} maxLength={80} autoComplete="nickname" onChange={event => store.set(event.target.value.replace(/[\x00-\x1f\x7f]/g, ''))} />
    <p className={css.help}>{t('A display name shared with people in this live document.')}</p>
    {session && !session.error && <><strong>{t('People in this document')}</strong><ul aria-label={t('People in this document')}>
      {session.peers.map(peer => <li key={peer.clientID} data-live-person={peer.clientID}>
        <span className={css.dot} style={{ backgroundColor: livePeerColor(peer) }} aria-hidden />
        <span className={css.person}><span>{peer.name || t('Participant {value}', { value: peer.number })}{peer.clientID === session.clientID && <small> · {t('You')}</small>}</span>
          <small>#{peer.number} · {t(peer.role === 'read' ? 'Reading' : 'Editing')}</small></span>
      </li>)}
    </ul></>}
  </div>
}
