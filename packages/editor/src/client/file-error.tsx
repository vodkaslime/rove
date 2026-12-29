import type { MessageKey, Translate } from '@rove/runtime/i18n'
import { saveFailureMessage } from '../shared/save-errors.js'
import css from './file-error.module.css'

export function FileError({ detail, t }: { detail: string; t: Translate }) {
  const message = saveFailureMessage(detail)
  return <div className={css.message}>
    {t((message ?? 'The file operation could not be completed. Try again.') as MessageKey, {} as never)}
    <details><summary>{t('Error details')}</summary><pre>{detail}</pre></details>
  </div>
}
