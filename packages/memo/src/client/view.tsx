import { MemoPopover } from './popover.js'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Translate } from '@rove/runtime/i18n'
import type { Memo, MemoFields } from '../types.js'
import { hasContent, memoTitle, memoSearchText } from '../types.js'
import { calendarAt } from '../calendar.js'
import type { MemoController } from './controller.js'
import type { MemoEditorCapability } from './index.js'
import { Attachments, ColorPicker, dateLabel, ErrorNotice, Icon, IconButton, Labels, ReminderPicker, reminderLabel, Uploads } from './components.js'

type BaseProps = { memo: MemoController; t: Translate; workspaceRoot?: string }
type Props = BaseProps & { language: string; theme: 'dark' | 'light'; rich: MemoEditorCapability }
function Composer({ memo, t, language, theme, rich }: Props) {
  const state = useSyncExternalStore(memo.state.subscribe, memo.state.getSnapshot)
  const form = state.form, input = useRef<HTMLInputElement>(null), [details, setDetails] = useState(false)
  if (!form) return null
  const { fields } = form, creating = form.revision === 0, busy = state.busy.includes(form.id)
  const change = (patch: Partial<MemoFields>) => memo.patch(patch)
  const addFiles = (files: FileList | File[]) => memo.attach([...files])
  return <section className="memo-composer" data-color={fields.color} aria-label={t(creating ? 'New memo' : 'Edit memo')}
    onPasteCapture={event => { if (event.clipboardData.files.length) { event.preventDefault(); event.stopPropagation(); addFiles(event.clipboardData.files) } }}
    onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault() }}
    onDrop={event => { if (event.dataTransfer.files.length) { event.preventDefault(); event.stopPropagation(); addFiles(event.dataTransfer.files) } }}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing) return
      if (event.key === 'Escape' && !(event.target as HTMLElement).closest('details[open]')) { event.preventDefault(); event.stopPropagation(); memo.cancel() }
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); event.stopPropagation(); void memo.submit() }
    }}>
    <fieldset className="memo-form-fields" disabled={busy} inert={busy}>
      <div className="memo-compose-title"><input aria-label={t('Memo title')} placeholder={t('Title')} value={fields.title} maxLength={300} onChange={event => change({ title: event.target.value })} /><IconButton label={t(fields.pinned ? 'Unpin memo' : 'Pin memo')} kind="pin" aria-pressed={fields.pinned} onClick={() => change({ pinned: !fields.pinned })} /><IconButton label={t('Close memo')} kind="close" onClick={() => memo.cancel()} /></div>
      <rich.MemoRichText key={form.id} value={fields.text} format={fields.format} {...{ t, language, theme }} label={t(creating ? 'New memo text' : 'Edit memo text')} placeholder={t('Something to remember…')} autoFocus onChange={text => change({ text, format: 'markdown' })} />
      <Attachments items={fields.attachments} {...{ memo, t }} remove={index => change({ attachments: fields.attachments.filter((_, position) => position !== index) })} />
      <Uploads {...{ memo, t }} />
      {fields.source && <div className="memo-source-label"><Icon kind="link" /><span>{fields.source.title}</span></div>}
      {details && <div className="memo-compose-details"><Labels t={t} values={fields.labels} change={labels => change({ labels })} /><ColorPicker t={t} value={fields.color} change={color => change({ color })} /></div>}
      <div className="memo-compose-actions"><IconButton label={t('Add attachment')} kind="image" onClick={() => input.current?.click()} /><ReminderPicker value={fields} onChange={change} t={t} /><IconButton label={t('Color and labels')} kind="more" aria-expanded={details} onClick={() => setDetails(!details)} /></div>
      <input ref={input} className="memo-file-input" type="file" multiple aria-label={t('Choose memo attachments')} onChange={event => { if (event.target.files) addFiles(event.target.files); event.target.value = '' }} />
    </fieldset>
    <ErrorNotice {...{ memo, t }} id={form.id} />
    <div className="memo-composer-footer"><span className="memo-save-state" role="status">{busy ? t(creating ? 'Creating memo…' : 'Saving…') : ''}</span><button type="button" disabled={busy} onClick={() => memo.cancel()}>{t('Cancel')}</button><button type="button" className="memo-submit" disabled={busy || !hasContent(fields) && !state.uploads.length} onClick={() => void memo.submit()}>{t(creating ? 'Create memo' : 'Save')}</button></div>
  </section>
}
function EditorOverlay(props: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const returnTo = useRef(document.activeElement as HTMLElement | null)
  useEffect(() => { const previous = returnTo.current, node = dialog.current; node?.showModal(); return () => { node?.close(); if (previous?.isConnected && previous.checkVisibility()) previous.focus({ preventScroll: true }) } }, [])
  return <dialog ref={dialog} className="memo-editor-dialog" aria-label={props.t(props.memo.state.getSnapshot().form?.revision === 0 ? 'New memo' : 'Edit memo')} onCancel={event => { event.preventDefault(); props.memo.cancel() }}><Composer {...props} /></dialog>
}
function Card({ item, memo, t, rich, onLabel }: Props & { item: Memo; onLabel(label: string): void }) {
  const state = useSyncExternalStore(memo.state.subscribe, memo.state.getSnapshot), [sourceOpen, setSourceOpen] = useState(false), [sourceError, setSourceError] = useState('')
  const selected = state.selected === item.id, title = memoTitle(item), busy = state.busy.includes(item.id)
  const due = !!item.remindAt && Date.parse(item.remindAt) <= Date.now()
  const body = useRef<HTMLDivElement>(null), [clipped, setClipped] = useState(false)
  useEffect(() => { const node = body.current; if (!node) return; const check = () => setClipped(node.scrollHeight > node.clientHeight + 2); const observer = new ResizeObserver(check); observer.observe(node); check(); return () => observer.disconnect() }, [item.text])
  const patch = (patch: Partial<MemoFields>) => void memo.act('patch', item, { patch })
  return <article className="memo-card" data-memo-id={item.id} data-color={item.color} data-selected={selected || undefined} tabIndex={0} aria-label={t('Memo: {title}', { title: title.slice(0, 80) })}
    onDoubleClick={event => { if (!(event.target as HTMLElement).closest('button,a,input,summary,details') && !item.deletedAt) memo.edit(item) }}
    onKeyDown={event => { if (event.target === event.currentTarget && event.key === 'Enter' && !item.deletedAt) { event.preventDefault(); memo.edit(item) } }}>
    <div className="memo-card-actions">
      {!item.deletedAt && <IconButton label={t(item.pinned ? 'Unpin memo' : 'Pin memo')} kind="pin" aria-pressed={item.pinned} disabled={busy} onClick={() => patch({ pinned: !item.pinned })} />}
      <MemoPopover className="memo-card-menu" label={t('Memo actions')} summary={<Icon kind="more" />}>
        {!item.deletedAt && <><button onClick={() => memo.edit(item)}>{t('Edit memo')}</button><button onClick={() => void memo.act(item.archivedAt ? 'unarchive' : 'archive', item)}>{t(item.archivedAt ? 'Unarchive' : 'Archive')}</button><ColorPicker t={t} value={item.color} change={color => patch({ color })} /><button onClick={() => void memo.export([item.id])}>{t('Export memo')}</button><button onClick={() => void memo.act('delete', item)}>{t('Delete memo')}</button></>}
        {item.deletedAt && <button onClick={() => void memo.act('restore', item)}>{t('Restore')}</button>}
      </MemoPopover>
    </div>
    {item.title && <h2>{item.title}</h2>}
    {item.text && <div ref={body} className="memo-card-body"><rich.MemoRichContent text={item.text} format={item.format} onChange={item.deletedAt ? undefined : text => patch({ text, format: 'markdown' })} /></div>}
    {clipped && !item.deletedAt && <button className="memo-read-more" onClick={() => memo.edit(item)}>{t('Read more')}</button>}
    <Attachments items={item.attachments} {...{ memo, t }} />
    {(item.labels.length > 0 || item.date || item.source) && <div className="memo-card-meta">
      {item.date && <span className="memo-chip memo-date-chip" data-due={due}><Icon kind={item.remindAt ? 'bell' : 'date'} />{reminderLabel(item, t)}{item.repeat && <span aria-label={t('Repeats')}>↻</span>}</span>}
      {item.labels.map(label => <button className="memo-chip" key={label} onClick={() => onLabel(label)}>#{label}</button>)}
      {item.source && <button className="memo-chip memo-source-chip" onClick={() => setSourceOpen(!sourceOpen)}><Icon kind="link" /><span>{item.source.title}</span></button>}
    </div>}
    {sourceOpen && item.source && <div className="memo-source"><p>{item.source.path || item.source.root}</p><blockquote>{item.source.excerpt}</blockquote><button onClick={() => void memo.openSource?.(item.source!).catch(error => setSourceError(String(error.message ?? error)))}>{t('Open source')}</button>{sourceError && <p role="status">{sourceError}</p>}</div>}
    <div className="memo-card-footer"><span>{dateLabel(calendarAt(item.createdAt, memo.info.timeZone), t)}</span>{item.deletedAt ? <button disabled={busy} onClick={() => void memo.act('restore', item)}>{t('Restore')}</button> : <button aria-label={t('Edit memo: {text}', { text: title.slice(0, 80) })} onClick={() => memo.edit(item)}>{t('Edit')}</button>}</div>
    <ErrorNotice {...{ memo, t }} id={item.id} />
  </article>
}
/** One board, with contextual editing and filters over the same personal library. */
export function MemoView(props: Props) {
  const { memo, t, workspaceRoot } = props
  const state = useSyncExternalStore(memo.state.subscribe, memo.state.getSnapshot)
  const root = useRef<HTMLDivElement>(null), importer = useRef<HTMLInputElement>(null), [query, setQuery] = useState(''), [scope, setScope] = useState('notes'), [label, setLabel] = useState(''), [limit, setLimit] = useState(60)
  const [visible, setVisible] = useState(false)
  const pendingReveal = useRef<typeof state.reveal>(undefined)
  useEffect(() => root.current ? memo.bindView?.(root.current) : undefined, [memo])
  useEffect(() => {
    const node = root.current; if (!node) return
    // Hidden module views must not leave a modal editor over the workbench.
    const observer = new IntersectionObserver(entries => setVisible(entries.some(entry => entry.isIntersecting) && !node.closest('[inert]')))
    observer.observe(node); return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!state.reveal || pendingReveal.current === state.reveal) return
    const item = state.snapshot.items.find(item => item.id === state.reveal!.id)
    const targetScope = item?.deletedAt ? 'trash' : item?.archivedAt ? 'archive' : 'notes'
    if (query || label || scope !== targetScope || limit < state.snapshot.items.length) { setQuery(''); setLabel(''); setScope(targetScope); setLimit(Math.max(60, state.snapshot.items.length)); return }
    const target = root.current?.querySelector<HTMLElement>(`[data-memo-id="${state.reveal.id}"]`)
    target?.scrollIntoView({ block: 'nearest' }); target?.focus({ preventScroll: true }); pendingReveal.current = state.reveal
  }, [state.reveal, query, label, scope, limit, state.snapshot.items])
  useEffect(() => { if (!visible) memo.cancel(); return () => memo.cancel() }, [visible, memo])
  if (workspaceRoot && workspaceRoot !== memo.info.root) return null
  const all = state.snapshot.items.filter(item => scope === 'trash' ? !!item.deletedAt : !item.deletedAt && (scope === 'archive' ? !!item.archivedAt : !item.archivedAt))
  const items = all.filter(item => (!label || item.labels.includes(label)) && memoSearchText(item).toLocaleLowerCase().includes(query.toLocaleLowerCase()))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))
  const labels = [...new Set(all.flatMap(item => item.labels))].sort((a, b) => a.localeCompare(b))
  const groups = [{ key: 'pinned', label: t('Pinned'), items: items.filter(item => item.pinned) }, { key: 'notes', label: t('Notes'), items: items.filter(item => !item.pinned) }]
  return <div className="rove-memos" ref={root} data-memo-view={memo.info.viewId}>
    <header className="memo-heading"><div className="memo-heading-name"><h1>{t('Memos')}</h1><span>{all.length || ''}</span></div><div className="memo-heading-tools"><div className="memo-search"><Icon kind="search" /><input type="search" aria-label={t('Search memos')} placeholder={t('Search memos')} value={query} onChange={event => { setQuery(event.target.value); setLimit(60) }} /></div><button className="memo-new" aria-label={t('New memo')} title={t('New memo')} aria-haspopup="dialog" onClick={() => { setScope('notes'); setQuery(''); setLabel(''); memo.openComposer() }}><Icon kind="plus" /><span>{t('New memo')}</span></button><MemoPopover className="memo-library-menu" label={t('Memo library actions')} summary={<Icon kind="more" />}><button disabled={state.exporting} onClick={() => void memo.export()}>{t(state.exporting ? 'Exporting…' : 'Export backup')}</button><button disabled={state.importing} onClick={() => importer.current?.click()}>{t(state.importing ? 'Importing…' : 'Import backup')}</button><small>{t('Imports preserve existing notes and keep reminders off.')}</small></MemoPopover></div></header>
    <div className="memo-scroll"><div className="memo-board-content">
      <div className="memo-filter-bar"><select aria-label={t('Memo filter')} value={scope} onChange={event => { setScope(event.target.value); setLabel(''); setLimit(60) }}><option value="notes">{t('Notes')}</option><option value="archive">{t('Archive')}</option><option value="trash">{t('Recently deleted')}</option></select>{labels.length > 12 && <select aria-label={t('Filter by label')} value={label} onChange={event => { setLabel(event.target.value); setLimit(60) }}><option value="">{t('All labels')}</option>{labels.map(item => <option key={item} value={item}>{item}</option>)}</select>}{labels.slice(0, 12).map(item => <button className="memo-chip" key={item} aria-pressed={label === item} onClick={() => { setLabel(label === item ? '' : item); setLimit(60) }}>#{item}</button>)}{label && <button className="memo-clear-filter" onClick={() => setLabel('')}>{t('Clear filter')}</button>}</div>
      {state.error && <div className="memo-error" role="alert"><p>{t('Memos could not refresh. Your writing is kept.')}</p><button onClick={() => void memo.refresh()}>{t('Retry')}</button></div>}
      <ErrorNotice {...{ memo, t }} id="transfer" /><ErrorNotice {...{ memo, t }} id="legacy" />
      {state.notice && <div className="memo-notice" role="status"><span>{t(state.notice === 'archived' ? 'Memo archived.' : state.notice === 'deleted' ? 'Memo moved to Recently deleted.' : state.notice === 'restored' ? 'Memo restored.' : state.notice === 'copied' ? 'Your writing was kept as a new memo.' : 'Backup imported. Existing notes were preserved.')}</span>{state.undo && <button onClick={() => void memo.undo()}>{t('Undo')}</button>}<IconButton label={t('Dismiss')} kind="close" onClick={() => memo.dismissNotice()} /></div>}
      {!items.length && <div className="memo-empty"><Icon kind="file" /><p>{query || label ? t('No matching memos.') : scope === 'archive' ? t('Archived memos will appear here.') : scope === 'trash' ? t('Deleted memos will appear here.') : t('A thought, a screenshot, something for later.')}</p><span>{query || label ? t('Try another search.') : scope === 'notes' ? t('Write a little. Keep it close.') : t('Your notes stay recoverable.')}</span></div>}
      {groups.map(group => group.items.length > 0 && <section className="memo-group" key={group.key}>{groups[0]!.items.length > 0 && <h2>{group.label}</h2>}<div className="memo-list">{group.items.filter(item => items.indexOf(item) < limit).map(item => <Card {...props} key={item.id} item={item} onLabel={label => { setLabel(label); setLimit(60) }} />)}</div></section>)}
      {items.length > limit && <button className="memo-more" onClick={() => setLimit(limit + 60)}>{t('Show more')}</button>}
    </div></div>
    <input ref={importer} className="memo-file-input" type="file" accept=".zip,application/zip" aria-label={t('Choose memo backup')} onChange={event => { const file = event.target.files?.[0]; if (file) void memo.import(file); event.target.value = '' }} />
    {visible && state.form && <EditorOverlay {...props} key={state.form.id} />}
  </div>
}
export function MemoReminders({ memo, t, workspaceRoot }: BaseProps) {
  const state = useSyncExternalStore(memo.state.subscribe, memo.state.getSnapshot)
  const due = state.snapshot.items.filter(item => !item.deletedAt && !item.archivedAt && item.remindAt && Date.parse(item.remindAt) <= Date.now()).sort((a, b) => a.remindAt!.localeCompare(b.remindAt!))
  if (workspaceRoot && workspaceRoot !== memo.info.root || !due.length) return null
  const first = due[0]!
  return <aside className="memo-reminder-toast" aria-label={t('Memo reminder')}><div role="status"><Icon kind="bell" /><strong>{t('Memo reminder')}{due.length > 1 ? ` · ${due.length}` : ''}</strong></div><p>{first.title || first.text}</p><div><button onClick={() => void memo.reveal(first.id)}>{t('Open memo')}</button><button disabled={state.busy.includes(first.id)} onClick={() => void memo.act('snooze', first, { until: new Date(Date.now() + 3600000).toISOString() })}>{t('In one hour')}</button><button disabled={state.busy.includes(first.id)} onClick={() => void memo.act('dismiss', first)}>{t('Dismiss reminder')}</button></div><ErrorNotice {...{ memo, t }} id={first.id} /></aside>
}
