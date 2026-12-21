import type { Ref } from 'react'
import type { Translate } from '@rove/runtime/i18n'
import type { MarkdownLinkValue } from './markdown-link-edit.js'

/** Primary and private editors share the same link values and plain-text labels. */
export function MarkdownLinkFields({ value, change, t, disabled = false, address, autoFocus = false, embedded = false }: {
  value: MarkdownLinkValue; change(value: MarkdownLinkValue): void; t: Translate;
  disabled?: boolean; address?: Ref<HTMLInputElement>; autoFocus?: boolean; embedded?: boolean;
}) {
  const external = /^[a-z][a-z\d+.-]*:/i.test(value.href.trim())
  return <>
    <label>{t('Link text')}<input value={value.label} maxLength={65536} disabled={disabled} onChange={event => change({ ...value, label: event.target.value })} /></label>
    <label>{t('Link destination')}<input ref={address} autoFocus={autoFocus} value={value.href} maxLength={4096} disabled={disabled} spellCheck={false}
      placeholder={t(embedded ? 'Local document or passage' : 'Web address or local file path')} onChange={event => change({ ...value, href: event.target.value,
        wiki: /^[a-z][a-z\d+.-]*:/i.test(event.target.value.trim()) ? false : value.wiki })} /></label>
    <label>{t('Link format')}<select aria-label={t('Link format')} value={value.wiki && !external ? 'wiki' : 'markdown'} disabled={disabled}
      onChange={event => change({ ...value, wiki: event.target.value === 'wiki' })}>
      <option value="markdown">{t('Markdown link')}</option><option value="wiki" disabled={external}>{t('Wiki link')}</option>
    </select></label>
  </>
}
