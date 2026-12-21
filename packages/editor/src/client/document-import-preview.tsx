import { useEffect, useMemo } from 'react'
import type { Translate } from '@rove/runtime/i18n'
import type { ImportPreview } from './document-transfer.js'
import { DocumentPreview } from './document-preview.js'
import { DocumentAppearance, DocumentMedia, DocumentTranslation } from './document-context.js'
import { ImportResources } from './document-import-resources.js'
import type { DocumentBlock } from '../shared/document.js'
import css from './document.module.css'

export function DocumentImportPreview({ preview, t, language, theme }: { preview: ImportPreview; t: Translate; language: string; theme: 'light' | 'dark' }) {
  const resources = useMemo(() => new ImportResources(preview.attachments), [preview])
  const media = useMemo(() => ({ notes: resources.files }), [resources])
  const document = useMemo(() => {
    const visit = (blocks: DocumentBlock[]): DocumentBlock[] => blocks.map(block => {
      const children = block.children ? { children: visit(block.children) } : {}
      if (block.type === 'image' && typeof block.props?.url === 'string' && /^https?:\/\//i.test(block.props.url) && !preview.attachments.has(block.props.url)) {
        const label = [block.props.alt || block.props.name, block.props.caption].filter(value => typeof value === 'string' && value).join(' · ')
        return { id: block.id, type: 'paragraph', content: [{ type: 'text', text: t('Remote image') + (label ? ': ' + label : ''), styles: { italic: true } }], ...children }
      }
      return { ...block, ...children }
    })
    // The intake itself stays untouched. This read-only placeholder avoids a
    // broken browser image while the user decides whether to download it.
    return { ...preview.document, blocks: visit(preview.document.blocks) }
  }, [preview, t])
  useEffect(() => () => resources.dispose(), [resources])
  return <section className={css.transferPreview} aria-label={t('Import preview')}>
    <div className={css.transferReading} tabIndex={0} aria-label={t('Read imported content')}>
      <DocumentTranslation.Provider value={t}><DocumentAppearance.Provider value={{ theme, editable: false }}><DocumentMedia.Provider value={media}>
        <DocumentPreview document={document} resources={resources.files} t={t} language={language} theme={theme} />
      </DocumentMedia.Provider></DocumentAppearance.Provider></DocumentTranslation.Provider>
    </div>
    <small>{preview.attachments.size === 1 ? t('1 attachment included') : t('{count} attachments included', { count: preview.attachments.size })}</small>
    {preview.exact && <p>{t('Original block data will be preserved.')}</p>}
    <p className={css.help}>{t('Preview only. No document or attachments are saved until you import. Remote media is not loaded here.')}</p>
  </section>
}
