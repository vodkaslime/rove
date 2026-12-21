import { MemoPopover } from './popover.js'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Translate, MessageKey } from '@rove/runtime/i18n'
import type { MemoAttachment, MemoFields } from '../types.js'
import { memoColors } from '../types.js'
import { calendarAt, localInstant, localTimeAt } from '../calendar.js'
import type { MemoController } from './controller.js'

export function Icon({ kind }: { kind: 'plus' | 'date' | 'bell' | 'close' | 'trash' | 'search' | 'pin' | 'more' | 'archive' | 'image' | 'link' | 'file' | 'restore' | 'download' }) {
  const paths = { plus: 'M8 3v10M3 8h10', date: 'M3 3.5h10v10H3zM5 2v3M11 2v3M3 6.5h10', bell: 'M3 11h10l-1.5-2V6a3.5 3.5 0 0 0-7 0v3L3 11M6.5 13h3', close: 'm4 4 8 8M12 4l-8 8', trash: 'M3 4h10M6 2h4M4 4l.5 10h7L12 4M6.5 6.5v5M9.5 6.5v5', search: 'M10.5 10.5 14 14M11.5 7a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0', pin: 'm6 2 6 4-2 2 .5 3-3.5-1-3 2 .5-4 2-2zM6 10l-3 4', more: 'M3 8h.01M8 8h.01M13 8h.01', archive: 'M2 3h12v3H2zM3 6v7h10V6M6 8h4', image: 'M2 2h12v12H2zM2 11l4-4 3 3 2-2 3 3M10 5h.01', link: 'm6 10 4-4M6 6 4 6a3 3 0 0 0 0 6h2M10 10h2a3 3 0 0 0 0-6h-2', file: 'M4 2h5l3 3v9H4zM9 2v4h3M6 9h4M6 11h3', restore: 'M3 4v4h4M3 8a5 5 0 1 1 1 4', download: 'M8 2v8m-3-3 3 3 3-3M3 11v3h10v-3' }
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={kind === 'more' ? 2.5 : 1.3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[kind]} /></svg>
}
export function IconButton({ label, kind, ...props }: { label: string; kind: Parameters<typeof Icon>[0]['kind'] } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className="memo-icon" title={label} aria-label={label} {...props}><Icon kind={kind} /></button>
}
export function dateLabel(date: string, t: Translate) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, today = calendarAt(new Date().toISOString(), zone)
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1)
  if (date === today) return t('Today')
  if (date === calendarAt(tomorrow.toISOString(), zone)) return t('Tomorrow')
  return new Intl.DateTimeFormat(document.documentElement.lang || undefined, { month: 'short', day: 'numeric', ...(date.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) }).format(new Date(date + 'T12:00:00'))
}
export function reminderLabel(value: MemoFields, t: Translate) {
  if (value.remindAt) return dateLabel(calendarAt(value.remindAt, value.timeZone), t) + ' · ' + localTimeAt(value.remindAt, value.timeZone)
  return value.date ? dateLabel(value.date, t) + (value.at ? ' · ' + localTimeAt(value.at, value.timeZone) : '') : t('Remind me')
}
export function ReminderPicker({ value, onChange, t }: { value: MemoFields; onChange(patch: Partial<MemoFields>): void; t: Translate }) {
  const details = useRef<HTMLDetailsElement>(null), [custom, setCustom] = useState(false), [error, setError] = useState(false)
  const [date, setDate] = useState(value.date ?? ''), [time, setTime] = useState(value.remindAt ? localTimeAt(value.remindAt, value.timeZone) : value.at ? localTimeAt(value.at, value.timeZone) : '09:00')
  const [zone, setZone] = useState(value.timeZone), [repeat, setRepeat] = useState(value.repeat), [remind, setRemind] = useState(!!value.remindAt)
  const close = () => { if (details.current) details.current.open = false; setError(false) }
  const pick = (days: number, hours?: number) => {
    const now = new Date(); if (hours) now.setHours(now.getHours() + hours); else { now.setDate(now.getDate() + days); now.setHours(9, 0, 0, 0) }
    const at = now.toISOString(), localZone = Intl.DateTimeFormat().resolvedOptions().timeZone
    onChange({ date: calendarAt(at, localZone), at: null, remindAt: at, timeZone: localZone, repeat: null, repeatAnchor: null }); close()
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission()
  }
  return <MemoPopover detailsRef={details} className="memo-reminder-picker" title={t('Date and reminder')}
    summary={<><Icon kind="bell" /><span>{reminderLabel(value, t)}</span>{value.repeat && <span aria-label={t('Repeats')}>↻</span>}</>}
    onOpen={() => { setDate(value.date ?? ''); setTime(value.remindAt ? localTimeAt(value.remindAt, value.timeZone) : value.at ? localTimeAt(value.at, value.timeZone) : '09:00'); setZone(value.timeZone); setRepeat(value.repeat); setRemind(!!value.remindAt) }}>
      {!custom ? <><strong>{t('Remind me')}</strong><button type="button" onClick={() => pick(0, 1)}>{t('In one hour')}</button><button type="button" onClick={() => pick(1)}>{t('Tomorrow morning')}</button><button type="button" onClick={() => pick(7)}>{t('Next week')}</button><button type="button" onClick={() => setCustom(true)}>{t('Choose date and time…')}</button></> : <>
        <label>{t('Date')}<input type="date" aria-label={t('Memo date')} value={date} onChange={event => setDate(event.target.value)} /></label>
        <label>{t('Time')}<input type="time" aria-label={t('Memo time')} value={time} onChange={event => setTime(event.target.value)} /></label>
        <label>{t('Time zone')}<input value={zone} aria-label={t('Memo time zone')} onChange={event => setZone(event.target.value)} /></label>
        <label className="memo-check"><input type="checkbox" checked={remind} onChange={event => { setRemind(event.target.checked); if (!event.target.checked) setRepeat(null) }} />{t('Remind me')}</label>
        <label>{t('Repeat')}<select aria-label={t('Repeat')} disabled={!remind} value={repeat ?? ''} onChange={event => setRepeat(event.target.value as MemoFields['repeat'] || null)}>{[['', 'Does not repeat'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['yearly', 'Yearly']].map(([value, key]) => <option key={value} value={value}>{t(key as MessageKey, {} as never)}</option>)}</select></label>
        <button type="button" className="memo-primary" onClick={() => {
          try { const at = localInstant(date, time, zone); onChange({ date, at: time ? at : null, timeZone: zone, remindAt: remind ? at : null, repeat: remind ? repeat : null, repeatAnchor: remind && repeat ? at : null }); close() }
          catch { setError(true) }
        }}>{t('Apply')}</button><button type="button" onClick={() => setCustom(false)}>{t('Back')}</button>
      </>}
      {(value.date || value.remindAt) && <button type="button" onClick={() => { onChange({ date: null, at: null, remindAt: null, repeat: null, repeatAnchor: null }); close() }}>{t('Remove date')}</button>}
      {error && <p role="alert">{t('Choose a valid date, time and time zone. This time may not exist because of daylight saving.')}</p>}
      <small>{t('Reminders appear while Rove and Memos are running.')}</small>
  </MemoPopover>
}
const colors = { default: 'Default', sand: 'Sand', rose: 'Rose', sage: 'Sage', sky: 'Sky', lilac: 'Lilac' } as const satisfies Record<MemoFields['color'], MessageKey>
export function ColorPicker({ value, change, t }: { value: MemoFields['color']; change(value: MemoFields['color']): void; t: Translate }) {
  return <div className="memo-colors" role="group" aria-label={t('Memo color')}>{memoColors.map(color => <button type="button" key={color} data-color={color} aria-label={t(colors[color])} title={t(colors[color])} aria-pressed={value === color} onClick={() => change(color)}>{value === color ? '✓' : ''}</button>)}</div>
}
export function Labels({ values, change, t }: { values: string[]; change(values: string[]): void; t: Translate }) {
  const [text, setText] = useState('')
  const add = () => { const label = text.trim().replace(/^#/, '').slice(0, 50); if (label && !values.includes(label) && values.length < 20) change([...values, label]); setText('') }
  return <div className="memo-label-editor">{values.map(label => <button type="button" className="memo-chip" key={label} aria-label={t('Remove label {label}', { label })} onClick={() => change(values.filter(item => item !== label))}>#{label}<Icon kind="close" /></button>)}<input aria-label={t('Add label')} placeholder={t('Add label')} value={text} onChange={event => setText(event.target.value)} onBlur={add} onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); add() } }} /></div>
}
export function ErrorNotice({ memo, id, t }: { memo: MemoController; id: string; t: Translate }) {
  const state = useSyncExternalStore(memo.state.subscribe, memo.state.getSnapshot), failure = state.failures[id]
  if (!failure) return null
  const conflict = ['conflict', 'deleted', 'missing'].includes(failure.code), form = state.form?.id === id
  return <div className="memo-error" role="alert"><p>{conflict ? t('Changed elsewhere. Your writing is kept.') : failure.code === 'empty' ? t(state.form?.revision === 0 ? 'Write something to remember.' : 'Write something to remember, or delete this memo.') : form ? t('Memo not saved. Retry or cancel.') : t('Could not complete this action. Retry or check the details.')}</p>
    {conflict && form && <div><button disabled={state.busy.includes(id)} onClick={() => memo.useLatest()}>{t('Use latest')}</button><button disabled={state.busy.includes(id)} onClick={() => void memo.keepCopy()}>{t('Keep mine as a new memo')}</button></div>}
    <details><summary>{t('Details')}</summary><p>{failure.message}</p></details>
  </div>
}

function Asset({ item, memo, remove, t }: { item: MemoAttachment; memo: MemoController; remove?(): void; t: Translate }) {
  const [url, setUrl] = useState(''), [failed, setFailed] = useState(false), [preview, setPreview] = useState(false)
  const image = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif'].includes(item.mediaType)
  useEffect(() => {
    if (!image) return
    let active = true; const resource = memo.resource(item)
    void resource.url.then(value => { if (active) setUrl(value) }, () => { if (active) setFailed(true) })
    return () => { active = false; resource.release() }
  }, [memo, item.file.attachmentId, item.file.name, image])
  return <div className={image ? 'memo-image' : 'memo-file'}>
    <button type="button" className="memo-asset-open" title={item.file.name} aria-label={t('Open attachment {name}', { name: item.file.name })} onClick={() => { if (image && url && !failed) setPreview(true); else void memo.download(item).catch(error => memo.fail('transfer', error)) }}>
      {image && url && !failed ? <img src={url} alt={item.file.name} loading="lazy" onError={() => setFailed(true)} /> : <><Icon kind="file" /><span>{item.file.name}</span><small>{t('{size} KB', { size: Math.ceil(item.file.bytes / 1024) })}</small></>}
    </button>{remove && <IconButton label={t('Remove attachment {name}', { name: item.file.name })} kind="close" onClick={remove} />}{failed && <small>{t('Attachment unavailable.')}</small>}
    {preview && <ImagePreview url={url} item={item} memo={memo} t={t} close={() => setPreview(false)} />}
  </div>
}
function ImagePreview({ url, item, memo, t, close }: { url: string; item: MemoAttachment; memo: MemoController; t: Translate; close(): void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { const previous = document.activeElement as HTMLElement | null, node = dialog.current; node?.showModal(); return () => { node?.close(); if (previous?.isConnected) previous.focus({ preventScroll: true }) } }, [])
  return <dialog ref={dialog} className="memo-image-preview" aria-label={t('Attachment preview')} onCancel={event => { event.preventDefault(); event.stopPropagation(); close() }} onKeyDown={event => event.stopPropagation()} onClick={event => { if (event.target === event.currentTarget) close() }}>
    <header><span>{item.file.name}</span><IconButton label={t('Download attachment')} kind="download" onClick={() => void memo.download(item).catch(error => memo.fail('transfer', error))} /><IconButton label={t('Close preview')} kind="close" onClick={close} /></header><img src={url} alt={item.file.name} />
  </dialog>
}
export function Attachments({ items, memo, t, remove }: { items: MemoAttachment[]; memo: MemoController; t: Translate; remove?(index: number): void }) {
  return items.length ? <div className="memo-attachments">{items.map((item, index) => <Asset key={item.file.attachmentId + '/' + item.file.name} {...{ item, memo, t }} remove={remove ? () => remove(index) : undefined} />)}</div> : null
}
export function Uploads({ memo, t }: { memo: MemoController; t: Translate }) {
  const state = useSyncExternalStore(memo.state.subscribe, memo.state.getSnapshot)
  return <>{state.uploads.map(item => <div className="memo-upload" key={item.id}>{item.url && <img src={item.url} alt={item.name} />}<span>{item.name}<small role="status">{item.status === 'uploading' ? t('Adding attachment…') : item.status === 'failed' ? t('Attachment upload failed. Submit again to retry.') : t('Attached to this form')}</small></span>{item.status === 'failed' && <details><summary>{t('Details')}</summary>{item.error}</details>}<IconButton label={t('Remove attachment {name}', { name: item.name })} kind="close" onClick={() => memo.removeUpload(item.id)} /></div>)}</>
}
