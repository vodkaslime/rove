import { useEffect, useRef, useState } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { selectionActionTarget } from './selection-access.js'
import { EditorExtensionDialog } from './editor-extension-dialog.js'
import css from './document.module.css'

/** A companion mounts the same editor-owned review for one explicit user action. */
export function SelectionActionReview({ resolve, t, language, theme, previewAttachment, close }: {
  resolve(): ReturnType<typeof selectionActionTarget>; t: Translate; language: string; theme: 'dark' | 'light';
  previewAttachment(path: string): void; close(): void;
}) {
  const [captured] = useState(() => { try { return { value: resolve() } } catch (error) { return { error: error instanceof Error ? error.message : String(error) } } })
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!captured.error) return
    const element = dialog.current, invoker = document.activeElement
    element?.showModal()
    return () => {
      element?.close()
      if (invoker instanceof HTMLElement && invoker.isConnected) invoker.focus({ preventScroll: true })
    }
  }, [])
  if (captured.value) return <EditorExtensionDialog notes={captured.value.editor.documents} source={captured.value.editor}
    targets={{ action: captured.value.target }} initial={captured.value.provider} t={t} language={language} theme={theme} previewAttachment={previewAttachment} close={close} />
  return <dialog ref={dialog} className={css.locationDialog} aria-label={t('Selection extensions')} onCancel={close}>
    <header><strong>{t('Selection extensions')}</strong><button aria-label={t('Close document panel')} onClick={close}>×</button></header>
    <p role="alert">{t(captured.error as MessageKey, {} as never)}</p><footer><button onClick={close}>{t('Close')}</button></footer>
  </dialog>
}
