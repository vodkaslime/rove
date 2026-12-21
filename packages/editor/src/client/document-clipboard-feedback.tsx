import type { Translate } from '@rove/runtime/i18n'
import type { DocumentBufferSnapshot } from './document-buffer.js'
import css from './document.module.css'

type Props = { clipboard: DocumentBufferSnapshot['clipboard']; t: Translate }

export function DocumentClipboardProgress({ clipboard, t }: Props) {
  if (clipboard?.status !== 'preparing' && clipboard?.status !== 'copied') return null
  return <span className={css.clipboardStatus} role="status">{t(clipboard.status === 'preparing' ? 'Preparing clipboard…' : 'Copied to clipboard')}</span>
}

export function DocumentClipboardFailure({ clipboard, t, dismiss }: Props & { dismiss(): void }) {
  if (clipboard?.status !== 'failed' && clipboard?.status !== 'changed') return null
  return <p className={css.error} role="alert">
    {t(clipboard.status === 'changed' ? 'The document changed while copying. Nothing was cut.' : 'Clipboard preparation failed. Nothing was cut. Copy the selection again.')}
    {' '}<button onClick={dismiss}>{t('Dismiss')}</button>
  </p>
}
