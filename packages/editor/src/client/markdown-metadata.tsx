import { useEffect, useState } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { EditorController, EditorSnapshot } from './controller.js'
import type { MarkdownProperty, MetadataEdit } from '../shared/markdown-metadata.js'
import type { Json } from '../shared/document.js'
import css from './editor.module.css'
import { propertyPresentation, type PropertyDefinition } from '../shared/property-definitions.js'
import { DateChoiceValue, NewProperty } from './property-controls.js'

type Change = (edit: MetadataEdit, typing?: string) => boolean
function NumberValue({ field, change, t }: { field: MarkdownProperty; change: Change; t: Translate }) {
  const [text, setText] = useState(String(field.value))
  useEffect(() => { setText(String(field.value)) }, [field.value])
  return <input type="number" step="any" aria-label={t('Property {name}', { name: field.key })} value={text} onChange={event => {
    const next = event.target.value; setText(next)
    if (next.trim() && Number.isFinite(Number(next))) change({ type: 'set', key: field.key, value: Number(next) }, field.key)
  }} onBlur={() => setText(String(field.value))} />
}
function Property({ field, definition, change, t, source }: { field: MarkdownProperty; definition?: PropertyDefinition; change: Change; t: Translate; source(): void }) {
  const [renaming, setRenaming] = useState(false), [name, setName] = useState(field.key), [item, setItem] = useState('')
  const set = (value: Json, typing = '') => change({ type: 'set', key: field.key, value }, typing)
  const label = t('Property {name}', { name: field.key })
  const presentation = propertyPresentation(field.value, definition)
  return <section className={css.metadataProperty} data-markdown-property={field.key}>
    <div className={css.metadataName}>
      {renaming ? <form onSubmit={event => { event.preventDefault(); if (change({ type: 'rename', key: field.key, name: name.trim() })) setRenaming(false) }}>
        <input autoFocus aria-label={t('Rename property {name}', { name: field.key })} value={name} maxLength={128} onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.nativeEvent.isComposing) return; if (event.key === 'Escape') { event.stopPropagation(); setRenaming(false) } }} />
        <button>{t('Rename')}</button><button type="button" onClick={() => setRenaming(false)}>{t('Cancel')}</button>
      </form> : <><button className={css.propertyName} disabled={field.kind === 'source'} aria-label={t('Rename property {name}', { name: field.key })} title={t('Rename property {name}', { name: field.key })} onClick={() => setRenaming(true)}>{field.key}</button>
        {field.kind !== 'source' && <button className={css.icon} aria-label={t('Remove property {name}', { name: field.key })} onClick={() => change({ type: 'remove', key: field.key })}>×</button>}</>}
    </div>
    {field.kind === 'text' && (presentation.type === 'date' || presentation.type === 'select'
      ? <DateChoiceValue name={field.key} value={String(field.value)} definition={definition!} change={value => set(value)} t={t} />
      : <textarea rows={String(field.value).includes('\n') ? 3 : 1} aria-label={label} value={String(field.value)} onChange={event => set(event.target.value, field.key)} />)}
    {field.kind === 'number' && <NumberValue field={field} change={change} t={t} />}
    {field.kind === 'boolean' && <label className={css.metadataCheck}><input type="checkbox" aria-label={label} checked={field.value === true} onChange={event => set(event.target.checked)} />{t('Checkbox')}</label>}
    {field.kind === 'null' && <button onClick={() => set('')}>{t('Set a text value')}</button>}
    {field.kind === 'list' && <div className={css.metadataList}>
      {(field.value as string[]).map((value, index) => <div key={index}>
        <input aria-label={t('Item {index} in {name}', { index: index + 1, name: field.key })} value={value} onChange={event => change({ type: 'list-set', key: field.key, index, value: event.target.value }, field.key + ':' + index)} />
        <button className={css.icon} aria-label={t('Remove item {index} from {name}', { index: index + 1, name: field.key })} onClick={() => change({ type: 'list-remove', key: field.key, index })}>×</button>
      </div>)}
      <form onSubmit={event => { event.preventDefault(); if (item.trim() && change({ type: 'list-add', key: field.key, value: item.trim() })) setItem('') }}>
        <input aria-label={t('New item in {name}', { name: field.key })} placeholder={t('Add list item')} value={item} onChange={event => setItem(event.target.value)} />
        <button disabled={!item.trim()} aria-label={t('Add item to {name}', { name: field.key })}>+</button>
      </form>
    </div>}
    {field.kind === 'source' && <><pre className={css.output}>{field.source}</pre><p className={css.help}>{t('This property uses advanced YAML. Edit it in source to preserve its structure.')}</p><button onClick={source}>{t('Edit YAML source')}</button></>}
    {presentation.mismatch && <p className={css.help}>{t('Stored value differs from its defined type. It has been kept unchanged.')}</p>}
  </section>
}

/** Controls edit the original CodeMirror buffer; no second metadata draft/store exists. */
export function MarkdownProperties({ editor, state, t, source }: { editor: EditorController; state: EditorSnapshot; t: Translate; source(): void }) {
  const metadata = editor.metadata(), [error, setError] = useState(''), [adding, setAdding] = useState(false)
  const definitions = state.settings.value.propertyDefinitions ?? {}
  const change: Change = (edit, typing) => {
    try { editor.editMetadata(state, edit, typing); setError(''); return true } catch (error) { setError(error instanceof Error ? error.message : String(error)); return false }
  }
  return <fieldset disabled={state.reading} className={css.metadata} data-markdown-metadata onKeyDown={event => {
    if (event.nativeEvent.isComposing || event.altKey) return
    if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase()) && !(event.target instanceof Element && event.target.closest('form'))) {
      event.preventDefault(); event.stopPropagation(); if (event.shiftKey || event.key.toLowerCase() === 'y') editor.redo(); else editor.undo()
    }
  }}>
    <p className={css.help}>{t('Properties are stored in this file’s YAML frontmatter.')}</p>
    <div className={css.actions}><button disabled={!state.canUndo} onClick={() => editor.undo()}>{t('Undo')}</button><button disabled={!state.canRedo} onClick={() => editor.redo()}>{t('Redo')}</button><button onClick={source}>{t('Edit YAML source')}</button></div>
    {metadata.warning && <p role="alert">{t(metadata.warning as MessageKey, {} as never)}</p>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    {metadata.fields.map(field => <Property key={field.key} field={field} definition={Object.hasOwn(definitions, field.key) ? definitions[field.key] : undefined} change={change} t={t} source={source} />)}
    {!metadata.warning && !metadata.fields.length && <p className={css.help}>{t('Add tags or properties without changing the document body.')}</p>}
    {!metadata.warning && (adding ? <NewProperty key={state.documentId} editor={editor} existing={metadata.fields.map(field => field.key)} t={t}
      add={(key, value) => change({ type: 'add', key, value })} cancel={() => setAdding(false)} /> : <div className={css.actions}>
      {!metadata.fields.some(field => field.key === 'tags') && <button onClick={() => change({ type: 'add', key: 'tags', value: [] })}>{t('Add tags')}</button>}
      <button onClick={() => setAdding(true)}>{t('Add property')}</button>
    </div>)}
  </fieldset>
}
