import type { MessageKey, Translate } from '@rove/runtime/i18n'
import { saveFailureMessage } from '../shared/save-errors.js'
import css from './file-error.module.css'

export function FileError({ detail, t }: { detail: string; t: Translate }) {
  const message = saveFailureMessage(detail)
  return <div className={css.message}>
    {t((message ?? detail) as MessageKey, {} as never)}
    {message && <details><summary>{t('Error details')}</summary><pre>{detail}</pre></details>}
  </div>
}
