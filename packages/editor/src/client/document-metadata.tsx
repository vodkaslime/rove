import { useEffect, useState, useSyncExternalStore } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { Json, NoteDocument } from '../shared/document.js'
import type { DocumentSession } from './documents.js'
import css from './document.module.css'
import { EditorIcon } from './editor-icons.js'
import type { EditorController } from './controller.js'
import { propertyPresentation } from '../shared/property-definitions.js'
import { DateChoiceValue, NewProperty, TextListValue } from './property-controls.js'

/** Metadata edits share the document buffer, recovery and guarded autosave queue. */
export function DocumentMetadata({ notes, source, document, disabled, t }: { notes: DocumentSession; source: EditorController; document: NoteDocument; disabled: boolean; t: Translate }) {
  const [tag, setTag] = useState(''), [error, setError] = useState(''), [adding, setAdding] = useState(false)
  const definitions = useSyncExternalStore(source.subscribe, source.getSnapshot).settings.value.propertyDefinitions ?? {}
  const history = notes.metadataHistory(document.id)
  const run = (action: () => void) => { try { action(); setError(''); return true } catch (error) { setError(error instanceof Error ? error.message : String(error)); return false } }
  const property = (key: string, value: Json) => run(() => notes.editMetadata(document.id, document, { tags: document.tags, properties: { ...document.properties, [key]: value } }, 'property:' + key))
  const remove = (key: string) => run(() => notes.editMetadata(document.id, document, { tags: document.tags, properties: Object.fromEntries(Object.entries(document.properties).filter(([name]) => name !== key)) }))
  const rename = (key: string, value: string) => run(() => {
    const name = value.trim()
    if (!name || name === key) return
    if (Object.hasOwn(document.properties, name)) throw new Error('A property with this name already exists.')
    notes.editMetadata(document.id, document, { tags: document.tags, properties: Object.fromEntries(Object.entries(document.properties).map(([previous, data]) => [previous === key ? name : previous, data])) })
  })
  return <details className={css.metadata} data-document-metadata>
    <summary><span>{t('Document properties')}</span>{document.reuse && <span className={css.metadataBadge}>{t(document.reuse === 'template' ? 'Template' : 'Fragment')}</span>}{document.tags.slice(0, 4).map(tag => <span key={tag} className={css.metadataBadge}>#{tag}</span>)}</summary>
    <div className={css.metadataBody}>
      <div className={css.tagList} aria-label={t('Document tags')}>
        {document.tags.map((tag, index) => <span key={tag + index} className={css.metadataBadge}>#{tag}<button disabled={disabled} aria-label={t('Remove tag {tag}', { tag })} onClick={() => run(() => notes.editMetadata(document.id, document, { tags: document.tags.filter((_, at) => at !== index), properties: document.properties }))}>×</button></span>)}
        {!disabled && <form onSubmit={event => { event.preventDefault(); run(() => {
          const value = tag.trim().replace(/^#/, '')
          if (!value) return
          if (!document.tags.some(tag => tag.toLocaleLowerCase() === value.toLocaleLowerCase())) notes.editMetadata(document.id, document, { tags: [...document.tags, value], properties: document.properties })
          setTag('')
        }) }}><input aria-label={t('New tag')} placeholder={t('Add a tag')} maxLength={128} value={tag} onChange={event => setTag(event.target.value)} />{tag.trim() && <button>{t('Add tag')}</button>}</form>}
      </div>
      {Object.entries(document.properties).map(([key, value]) => {
        const definition = Object.hasOwn(definitions, key) ? definitions[key] : undefined
        const presentation = propertyPresentation(value, definition)
        return <div className={css.propertyRow} key={key}>
        {disabled ? <span title={key}>{key}</span> : <input className={css.propertyName} aria-label={t('Rename property {name}', { name: key })} defaultValue={key} maxLength={128} onBlur={event => { rename(key, event.target.value); event.target.value = key }} onKeyDown={event => { if (event.nativeEvent.isComposing) return; if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { event.currentTarget.value = key; event.currentTarget.blur() } }} />}
        {presentation.type === 'date' || presentation.type === 'select' ? <DateChoiceValue name={key} value={value as string} definition={definition!} disabled={disabled} change={value => property(key, value)} t={t} />
          : presentation.type === 'list' ? <TextListValue name={key} value={value as string[]} disabled={disabled} change={value => property(key, value)} t={t} />
          : typeof value === 'string' ? <input aria-label={t('Property {name}', { name: key })} disabled={disabled} value={value} onChange={event => property(key, event.target.value)} />
          : typeof value === 'number' ? <NumberProperty name={key} value={value} disabled={disabled} t={t} change={value => property(key, value)} />
            : typeof value === 'boolean' ? <input type="checkbox" aria-label={t('Property {name}', { name: key })} disabled={disabled} checked={value} onChange={event => property(key, event.target.checked)} />
              : <details className={css.structuredProperty}><summary>{t('Structured value')}</summary><pre>{JSON.stringify(value, null, 2)}</pre><small>{t('Use document source to edit structured values.')}</small></details>}
        {!disabled && <button aria-label={t('Remove property {name}', { name: key })} onClick={() => remove(key)}>×</button>}
        {presentation.mismatch && <small>{t('Stored value differs from its defined type. It has been kept unchanged.')}</small>}
      </div>})}
      {!disabled && adding && <NewProperty key={document.id} editor={source} existing={Object.keys(document.properties)} t={t}
        add={(key, value) => run(() => notes.editMetadata(document.id, document, { tags: document.tags, properties: { ...document.properties, [key]: value } }))}
        cancel={() => { setAdding(false); setError('') }} />}
      {!disabled && <div className={css.metadataHistory}>
        {!adding && <button onClick={() => { setAdding(true); setError('') }}><EditorIcon name="plus" />{t('Add property')}</button>}
        <span className={css.metadataUndo}><button aria-label={t('Undo properties')} title={t('Undo properties')} disabled={!history.undo} onClick={() => run(() => notes.undoMetadata(document.id))}><EditorIcon name="undo" /></button><button aria-label={t('Redo properties')} title={t('Redo properties')} disabled={!history.redo} onClick={() => run(() => notes.undoMetadata(document.id, true))}><EditorIcon name="redo" /></button></span>
      </div>}
      {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    </div>
  </details>
}

function NumberProperty({ name, value, disabled, t, change }: { name: string; value: number; disabled: boolean; t: Translate; change(value: number): void }) {
  const [draft, setDraft] = useState(String(value)), [focused, setFocused] = useState(false)
  useEffect(() => { if (!focused) setDraft(String(value)) }, [value, focused])
  return <input type="number" step="any" aria-label={t('Property {name}', { name })} disabled={disabled} value={draft} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onChange={event => { setDraft(event.target.value); if (Number.isFinite(event.target.valueAsNumber)) change(event.target.valueAsNumber) }} />
}
