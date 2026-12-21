import { useMemo } from 'react'
import type { Translate } from '@rove/runtime/i18n'
import type { NoteDocument } from '../shared/document.js'
import { documentStatistics } from '../shared/document-statistics.js'
import css from './document.module.css'

export function DocumentStatistics({ document, t, language, close }: { document: NoteDocument; t: Translate; language: string; close(): void }) {
  const stats = useMemo(() => documentStatistics(document.blocks, language), [document.blocks, language])
  return <aside className={css.settings} aria-label={t('Document statistics')}>
    <header><strong>{t('Document statistics')}</strong><button aria-label={t('Close document panel')} onClick={close}>×</button></header>
    <StatisticsValues stats={stats} language={language} t={t} />
    <p className={css.help}>{t('Counts include body text, table cells and captions. Titles, file names and metadata are excluded.')}</p>
    <p className={css.help}>{t('Reading time is an estimate at 200 words per minute. Word boundaries follow the selected language.')}</p>
  </aside>
}

export function StatisticsValues({ stats, language, t }: { stats: ReturnType<typeof documentStatistics>; language: string; t: Translate }) {
  const number = new Intl.NumberFormat(language)
  return <dl className={css.statistics}>
      <div><dt>{t('Words')}</dt><dd>{number.format(stats.words)}</dd></div>
      <div><dt>{t('Characters')}</dt><dd>{number.format(stats.characters)}</dd></div>
      <div><dt>{t('Characters without spaces')}</dt><dd>{number.format(stats.withoutSpaces)}</dd></div>
      <div><dt>{t('Content blocks')}</dt><dd>{number.format(stats.blocks)}</dd></div>
      <div><dt>{t('Attachments')}</dt><dd>{number.format(stats.attachments)}</dd></div>
      <div><dt>{t('Estimated reading time')}</dt><dd>{t('{count} min', { count: stats.readingMinutes })}</dd></div>
    </dl>
}
