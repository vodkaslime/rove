import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { Json } from '../shared/document.js'
import { initialPropertyValue, type PropertyDefinition, type PropertyDefinitions, type PropertyType } from '../shared/property-definitions.js'
import type { EditorController } from './controller.js'
import css from './property-controls.module.css'

function PropertyTypes({ t }: { t: Translate }) {
  return <><option value="text">{t('Text')}</option><option value="number">{t('Number')}</option><option value="boolean">{t('Checkbox')}</option><option value="date">{t('Calendar date')}</option><option value="list">{t('Text list')}</option><option value="select">{t('Choice')}</option></>
}

export function DateChoiceValue({ name, value, definition, disabled = false, change, t }: { name: string; value: string; definition: PropertyDefinition; disabled?: boolean; change(value: string): void; t: Translate }) {
  const label = t('Property {name}', { name })
  if (definition.type === 'date') return <input type="date" min="0001-01-01" max="9999-12-31" aria-label={label} disabled={disabled} value={value} onChange={event => { if (event.target.validity.valid) change(event.target.value) }} />
  const options = definition.options ?? []
  return <select aria-label={label} disabled={disabled} value={value} onChange={event => change(event.target.value)}>
    <option value="">{t('No value')}</option>
    {value && !options.includes(value) && <option value={value}>{value}</option>}
    {options.map(option => <option key={option} value={option}>{option}</option>)}
  </select>
}

export function TextListValue({ name, value, disabled, change, t }: { name: string; value: string[]; disabled: boolean; change(value: string[]): void; t: Translate }) {
  const [item, setItem] = useState('')
  return <div className={css.list}>
    {value.map((text, index) => <div key={index}>
      <input aria-label={t('Item {index} in {name}', { index: index + 1, name })} disabled={disabled} value={text} onChange={event => change(value.map((text, at) => at === index ? event.target.value : text))} />
      <button disabled={disabled} aria-label={t('Remove item {index} from {name}', { index: index + 1, name })} onClick={() => change(value.filter((_, at) => at !== index))}>×</button>
    </div>)}
    {!disabled && <form onSubmit={event => { event.preventDefault(); if (item.trim()) { change([...value, item.trim()]); setItem('') } }}>
      <input aria-label={t('New item in {name}', { name })} placeholder={t('Add list item')} value={item} onChange={event => setItem(event.target.value)} />
      <button disabled={!item.trim()} aria-label={t('Add item to {name}', { name })}>+</button>
    </form>}
  </div>
}

/** The shared type is a Settings preference; values still use original document edits. */
export function NewProperty({ editor, existing, add, cancel, t }: { editor: EditorController; existing: string[]; add(name: string, value: Json): boolean; cancel(): void; t: Translate }) {
  const settings = useSyncExternalStore(editor.subscribe, editor.getSnapshot).settings
  const definitions = settings.value.propertyDefinitions ?? {}, choicesId = useId()
  const [revision] = useState(settings.revision)
  const [name, setName] = useState(''), [type, setType] = useState<PropertyType>('text'), [options, setOptions] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const live = useRef(true), pending = useRef(false)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  const submit = async () => {
    if (pending.current) return
    pending.current = true; setBusy(true); setError('')
    try {
      const key = name.trim()
      if (existing.includes(key)) throw new Error('A property with this name already exists.')
      await editor.defineProperty(key, { type, ...(type === 'select' ? { options: options.split('\n').map(value => value.trim()).filter(Boolean) } : {}) }, revision)
      if (live.current && add(key, initialPropertyValue(type))) cancel()
    } catch (error) { if (live.current) setError(error instanceof Error ? error.message : String(error)) }
    finally { pending.current = false; if (live.current) setBusy(false) }
  }
  return <form className={css.add} onSubmit={event => { event.preventDefault(); void submit() }}>
    <fieldset disabled={busy}>
      <input autoFocus required maxLength={128} aria-label={t('New property name')} placeholder={t('Property name')} list={choicesId} value={name} onChange={event => {
        const value = event.target.value; setName(value)
        if (Object.hasOwn(definitions, value)) { const definition = definitions[value]!; setType(definition.type); setOptions(definition.options?.join('\n') ?? '') }
      }} />
      <datalist id={choicesId}>{Object.keys(definitions).filter(name => !existing.includes(name)).map(name => <option key={name} value={name} />)}</datalist>
      <select aria-label={t('Property type')} value={type} onChange={event => setType(event.target.value as PropertyType)}><PropertyTypes t={t} /></select>
      {type === 'select' && <label>{t('Choice values')}<textarea required rows={3} aria-label={t('Choice values')} value={options} onChange={event => setOptions(event.target.value)} placeholder={t('One choice per line')} /></label>}
      <p>{t('Types are reused by name in this editor. Existing note values stay unchanged.')}</p>
      <div className={css.actions}><button disabled={!name.trim()}>{t('Add property')}</button><button type="button" onClick={cancel}>{t('Cancel')}</button></div>
    </fieldset>
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
  </form>
}

/** The enclosing preferences form owns revision checking, Apply and Discard. */
export function PropertyDefinitionsEditor({ value, change, t }: { value: PropertyDefinitions; change(value: PropertyDefinitions): void; t: Translate }) {
  const [name, setName] = useState(''), [error, setError] = useState('')
  const rename = (key: string, name: string) => {
    name = name.trim()
    if (!name || name === key) return
    if (Object.hasOwn(value, name)) { setError('A property with this name already exists.'); return }
    change(Object.fromEntries(Object.entries(value).map(([keyName, definition]) => [keyName === key ? name : keyName, definition]))); setError('')
  }
  return <div className={css.definitions}>
    <p>{t('Types are reused by name in this editor. Existing note values stay unchanged.')}</p>
    {Object.entries(value).map(([key, definition]) => <div className={css.definition} key={key}>
      <div className={css.row}>
        <input aria-label={t('Rename property definition {name}', { name: key })} defaultValue={key} maxLength={128} onBlur={event => { rename(key, event.target.value); event.target.value = key }} onKeyDown={event => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() }
          if (event.key === 'Escape') { event.preventDefault(); event.currentTarget.value = key; event.currentTarget.blur() }
        }} />
        <select aria-label={t('Type for property {name}', { name: key })} value={definition.type} onChange={event => change({ ...value, [key]: { type: event.target.value as PropertyType, ...(event.target.value === 'select' ? { options: definition.options ?? [] } : {}) } })}><PropertyTypes t={t} /></select>
        <button type="button" aria-label={t('Remove property definition {name}', { name: key })} onClick={() => change(Object.fromEntries(Object.entries(value).filter(([name]) => name !== key)))}>×</button>
      </div>
      {definition.type === 'select' && <label>{t('Choice values')}<textarea rows={3} aria-label={t('Choices for property {name}', { name: key })} value={definition.options?.join('\n') ?? ''} onChange={event => change({ ...value, [key]: { ...definition, options: event.target.value.split('\n') } })} /></label>}
    </div>)}
    <div className={css.row}>
      <input aria-label={t('New property definition')} placeholder={t('Property name')} value={name} maxLength={128} onChange={event => setName(event.target.value)} />
      <button type="button" disabled={!name.trim()} onClick={() => {
        const key = name.trim()
        if (Object.hasOwn(value, key)) { setError('A property with this name already exists.'); return }
        change({ ...value, [key]: { type: 'text' } }); setName(''); setError('')
      }}>{t('Add definition')}</button>
    </div>
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
  </div>
}
