import { useMemo, useState } from 'react'
import type { BlockTransferPreview } from '../shared/document-block-transfer.js'
import { nativeTransferContext, markdownTransferContext } from '../shared/document-transfer-context.js'
import { columnGroupType, columnType } from '../shared/document-columns.js'
import { NativeReusablePreview, MarkdownReusablePreview, SavedPreview, type ReusablePreviewOptions } from './reusable-preview.js'
import type { EditorController } from './controller.js'
import css from './document-block-transfer.module.css'

/** Presentation is derived from the reviewed write set. Changing views never
 * prepares another transfer, touches document state or changes keyboard focus. */
export function TransferDestinationPreview({ value, editor, ...options }: ReusablePreviewOptions & { value: BlockTransferPreview; editor: EditorController }) {
  const { t } = options
  const [full, setFull] = useState(false)
  const content = useMemo(() => {
    try {
      if (value.markdown && value.markdownInsertion) {
        const context = markdownTransferContext(value.markdown.text, value.markdownInsertion)
        const record = { ...value.markdown, title: '', kind: 'fragment' as const }
        return { kind: 'markdown' as const, record, before: context.before ? { ...record, text: context.before } : undefined,
          inserted: { ...record, text: context.inserted }, after: context.after ? { ...record, text: context.after } : undefined }
      }
      const record = value.documents.find(record => record.path === value.destination)
      if (!record) throw new Error('Missing destination preview.')
      return { kind: 'document' as const, record, ...nativeTransferContext(record.document.blocks, value.blockIds) }
    } catch { return undefined }
  }, [value])
  const complete = () => value.markdown ? <MarkdownReusablePreview {...options} editor={editor} record={{ ...value.markdown, title: '', kind: 'fragment' }} />
    : <>{value.documents.filter(record => record.path === value.destination).map(record => <NativeReusablePreview key={record.path} {...options} record={record} />)}</>
  const trail = content?.kind === 'document' ? content.ancestors.filter(row => row.type !== columnGroupType).map(row => row.type === columnType
    ? t('Column {number}', { number: row.index + 1 }) : row.label || t('Block {number}', { number: row.index + 1 })).join(' / ') : ''
  const part = (side: 'before' | 'inserted' | 'after') => {
    if (!content) return null
    const preview = content.kind === 'markdown' ? content[side] && <MarkdownReusablePreview {...options} editor={editor} record={content[side]} showSource={false} />
      : content[side].length > 0 && <SavedPreview {...options} blocks={content[side]} id={content.record.document.id} />
    if (!preview) return null
    return <section className={side === 'inserted' ? css.insertedContent : css.adjacentContent} aria-label={t(partLabel(side))}>
      <p className={css.contextLabel}>{t(partLabel(side))}</p><div className={css.contextContent}>{preview}</div>
    </section>
  }
  return <section className={css.destinationPreview} aria-label={t('Destination preview')}>
    <div className={css.previewHeading}><strong>{t(full || !content ? 'Complete destination' : 'Insertion preview')}</strong>
      {content && <button type="button" aria-pressed={full} onClick={() => setFull(value => !value)}>{t(full ? 'Show insertion' : 'Show full document')}</button>}
    </div>
    {!content && <p role="status" className={css.help}>{t('The insertion preview is unavailable. View the complete destination document.')}</p>}
    {full || !content ? <div className={css.fullPreview}>{complete()}</div> : <>
      {trail && <p className={css.contextTrail}>{t('Inside: {passage}', { passage: trail })}</p>}
      {part('before')}{part('inserted')}{part('after')}
    </>}
  </section>
}

function partLabel(side: 'before' | 'inserted' | 'after') {
  return side === 'before' ? 'Preceding content' : side === 'after' ? 'Following content' : 'Inserted content'
}
