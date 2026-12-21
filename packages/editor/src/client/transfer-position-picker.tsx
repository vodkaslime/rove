import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Translate } from '@rove/runtime/i18n'
import type { SavedDocument } from '../shared/document-discovery.js'
import type { BlockTransferRequest } from '../shared/document-block-transfer.js'
import { invalidTransferPosition, markdownTransferDestinations, nativeTransferPassages } from '../shared/document-transfer-position.js'
import { findDocumentBlock } from '../shared/document-attachments.js'
import { columnType } from '../shared/document-columns.js'
import { FileError } from './file-error.js'
import css from './document-block-transfer.module.css'

export interface TransferPosition { mode: 'start' | 'end' | 'before' | 'after' | 'inside'; passage?: string }
type Insertion = Pick<BlockTransferRequest, 'parent' | 'after' | 'destinationOffset' | 'destinationList'>
function passages(record: SavedDocument) {
  return record.kind === 'document' ? nativeTransferPassages(record.document.blocks).map(row => ({ ...row, key: row.id }))
    : markdownTransferDestinations(record.source).map(row => ({ key: row.key, label: row.label, depth: row.depth,
      before: { destinationOffset: row.from, ...(row.list === undefined ? {} : { destinationList: row.list }) },
      after: { destinationOffset: row.to, ...(row.list === undefined ? {} : { destinationList: row.list }) } }))
}
export function transferPositionRequest(record: SavedDocument, position: TransferPosition): Insertion | undefined {
  if (position.mode === 'start') return { after: null }
  if (position.mode === 'end') return {}
  if (position.mode === 'inside') {
    if (record.kind !== 'document' || !position.passage || findDocumentBlock(record.document.blocks, position.passage)?.type !== columnType) throw new Error(invalidTransferPosition)
    return { parent: position.passage }
  }
  if (!position.passage) return
  const row = passages(record).find(row => row.key === position.passage)
  if (!row) throw new Error(invalidTransferPosition)
  return row[position.mode]
}

export function TransferPositionPicker({ record, value, busy, t, change }: {
  record?: SavedDocument; value: TransferPosition; busy: boolean; t: Translate; change(value: TransferPosition): void;
}) {
  const [query, setQuery] = useState(''), [offset, setOffset] = useState(0)
  const restoreControl = useRef<HTMLElement | undefined>(undefined)
  useLayoutEffect(() => {
    if (busy) return
    const control = restoreControl.current; restoreControl.current = undefined
    // Temporarily disabled controls lose native focus while a preview loads.
    // Restore only that interaction, without taking focus from another control.
    if (control?.isConnected && (document.activeElement === document.body || document.activeElement === control.closest('dialog'))) control.focus({ preventScroll: true })
  }, [busy, value])
  const choose = (control: HTMLElement, next: TransferPosition) => { restoreControl.current = control; change(next) }
  const content = useMemo(() => {
    try { return { rows: record ? passages(record) : [] } }
    catch (error) { return { rows: [], error: error instanceof Error ? error.message : String(error) } }
  }, [record])
  useEffect(() => { setQuery(''); setOffset(0) }, [record?.path, record?.version])
  const custom = value.mode === 'before' || value.mode === 'after'
  const named = useMemo(() => content.rows.map((row, index) => ({ ...row, label: row.label || t('Block {number}', { number: index + 1 }) })), [content, t])
  const rows = useMemo(() => { const match = query.trim().toLocaleLowerCase(); return named.filter(row => row.label.toLocaleLowerCase().includes(match)) }, [named, query])
  const selected = named.find(row => row.key === value.passage)
  return <>
    <label className={css.placement}>{t('Insert at')}<select aria-label={t('Insert at')} value={value.mode} disabled={busy} onChange={event => choose(event.currentTarget, { mode: event.target.value as TransferPosition['mode'], passage: value.passage })}>
      <option value="end">{t('End of document')}</option><option value="start">{t('Start of document')}</option>
      <option value="before">{t('Before a block')}</option><option value="after">{t('After a block')}</option>
      {value.mode === 'inside' && <option value="inside">{t('End of column')}</option>}
    </select></label>
    {custom && record && <section className={css.positionPicker} aria-label={t('Destination passages')}>
      <input type="search" aria-label={t('Search destination content')} placeholder={t('Search destination content')} value={query} disabled={busy} onChange={event => { setQuery(event.target.value); setOffset(0) }} />
      <nav className={css.passages} aria-label={t('Choose a passage')} onKeyDown={event => {
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || !(event.target instanceof HTMLButtonElement)) return
        const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')], index = buttons.indexOf(event.target)
        if (index < 0) return
        event.preventDefault()
        buttons[event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : Math.max(0, Math.min(buttons.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))]?.focus()
      }}>
        {rows.slice(offset, offset + 20).map(row => <button key={row.key} type="button" disabled={busy} aria-current={row.key === value.passage ? 'true' : undefined}
          style={{ paddingInlineStart: 9 + Math.min(row.depth, 5) * 12 }} title={row.label} onClick={event => choose(event.currentTarget, { ...value, passage: row.key })}><span>{row.label}</span></button>)}
      </nav>
      {!rows.length && !content.error && <p className={css.help}>{t('No matching passages.')}</p>}
      {content.error && <div role="alert" className={css.error}><FileError detail={content.error} t={t} /></div>}
      {(offset > 0 || offset + 20 < rows.length) && <div className={css.pagination}>
        {offset > 0 && <button disabled={busy} onClick={() => setOffset(Math.max(0, offset - 20))}>{t('Previous results')}</button>}
        {offset + 20 < rows.length && <button disabled={busy} onClick={() => setOffset(offset + 20)}>{t('Next results')}</button>}
      </div>}
      <p className={css.positionSummary} role="status">{selected ? t(value.mode === 'before' ? 'Before: {passage}' : 'After: {passage}', { passage: selected.label }) : t('Choose a passage to preview the insertion.')}</p>
    </section>}
  </>
}
