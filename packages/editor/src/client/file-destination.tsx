import { useEffect, useRef, useState } from 'react'
import type { Translate } from '@rove/runtime/i18n'
import type { EditorController } from './controller.js'
import { EditorIcon } from './editor-icons.js'
import { FileError } from './file-error.js'
import css from './file-destination.module.css'

/** Browse through the editor's filesystem owner, including remote workspaces. */
export function FileDestination({ editor, t, close }: { editor: EditorController; t: Translate; close(): void }) {
  const [initial] = useState(() => {
    const state = editor.getSnapshot(), path = state.path.replaceAll('\\', '/'), root = state.root.replaceAll('\\', '/').replace(/\/$/, '')
    const relative = path.startsWith(root + '/') ? path.slice(root.length + 1) : path
    const parts = relative.split('/').filter(Boolean)
    return { ...state, relative, filename: parts.pop() || t('Untitled') + (state.language === 'markdown' ? '.md' : '.txt'), directory: parts.join('/') || '.' }
  })
  const [directory, setDirectory] = useState(initial.directory), [name, setName] = useState(initial.filename)
  const [filter, setFilter] = useState(''), [refresh, setRefresh] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [listing, setListing] = useState<{ path: string; value?: Awaited<ReturnType<EditorController['browse']>>; error?: string }>()
  const dialog = useRef<HTMLDialogElement>(null), filename = useRef<HTMLInputElement>(null), location = useRef<HTMLElement>(null)
  const contents = listing?.path === directory ? listing : undefined
  const loading = !contents
  const parts = directory === '.' ? [] : directory.split('/')
  const entries = contents?.value?.entries.filter(entry => entry.name.toLocaleLowerCase().includes(filter.toLocaleLowerCase()))
    .sort((a, b) => Number(b.type === 'directory') - Number(a.type === 'directory') || a.name.localeCompare(b.name)) ?? []
  const navigate = (path: string) => { setDirectory(path); setFilter(''); setError('') }
  useEffect(() => {
    dialog.current?.showModal(); filename.current?.focus()
    const dot = initial.filename.lastIndexOf('.')
    filename.current?.setSelectionRange(0, dot > 0 ? dot : initial.filename.length)
  }, [])
  useEffect(() => {
    let active = true
    setListing(undefined)
    void editor.browse(directory).then(value => { if (active) setListing({ path: directory, value }) })
      .catch(error => { if (active) setListing({ path: directory, error: error instanceof Error ? error.message : String(error) }) })
    return () => { active = false }
  }, [editor, directory, refresh])
  useEffect(() => {
    // Folder buttons disappear on navigation. Keep keyboard focus in the picker.
    if (document.activeElement === document.body || document.activeElement === dialog.current) location.current?.querySelector<HTMLButtonElement>('[aria-current]')?.focus()
  }, [directory])
  const save = async () => {
    if (busy || loading || !contents?.value) return
    setError('')
    const leaf = name.trim(), path = directory === '.' ? leaf : directory + '/' + leaf
    if (!leaf || leaf === '.' || leaf === '..' || /[/\\\x00-\x1f\x7f]/.test(leaf)) { setError('Enter a single file or folder name.'); filename.current?.focus(); return }
    if (path !== initial.relative && contents.value.entries.some(entry => entry.name === leaf)) { setError('A file or folder already exists at that location.'); filename.current?.focus(); return }
    setBusy(true)
    try {
      if (editor.getSnapshot().documentId !== initial.documentId) throw new Error('The document changed. Preview the edit again.')
      const destination = path === initial.relative ? initial.path : path
      await editor.save(destination)
      const result = editor.getSnapshot()
      if (result.error) throw new Error(result.error)
      if (result.path === destination) close()
    } catch (error) { setError(error instanceof Error ? error.message : String(error)) }
    finally { setBusy(false) }
  }
  return <dialog ref={dialog} className={css.dialog} aria-label={t('Save as…')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t('Save as…')}</strong><button type="button" className={css.icon} disabled={busy} aria-label={t('Close editor panel')} onClick={close}>×</button></header>
    <form onSubmit={event => { event.preventDefault(); void save() }}>
      <label className={css.filename}>{t('File name')}<input ref={filename} required autoComplete="off" spellCheck={false} disabled={busy} value={name} onChange={event => { setName(event.target.value); setError('') }} /></label>
      <div className={css.browser}>
        <div className={css.navigation}>
          <button type="button" className={css.icon} title={t('Parent folder')} aria-label={t('Parent folder')} disabled={busy || directory === '.'} onClick={() => navigate(parts.slice(0, -1).join('/') || '.')}><EditorIcon name="back" /></button>
          <nav ref={location} aria-label={t('Save location')}>
            <button type="button" disabled={busy} aria-current={directory === '.' ? 'location' : undefined} title={initial.root} onClick={() => navigate('.')}>{t('Workspace root')}</button>
            {parts.map((part, index) => <span key={index}><span aria-hidden="true">/</span><button type="button" disabled={busy} aria-current={index === parts.length - 1 ? 'location' : undefined} onClick={() => navigate(parts.slice(0, index + 1).join('/'))}>{part}</button></span>)}
          </nav>
        </div>
        <input className={css.filter} type="search" aria-label={t('Filter files')} placeholder={t('Filter files')} value={filter} disabled={busy} onChange={event => setFilter(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }} />
        <div className={css.contents} aria-busy={loading}>
          {loading ? <p role="status">{t('Loading…')}</p> : contents.error ? <div role="alert"><FileError detail={contents.error} t={t} /><button type="button" onClick={() => setRefresh(value => value + 1)}>{t('Retry')}</button></div> : <>
            <ul aria-label={t('Files')}>{entries.map(entry => <li key={entry.name}><button type="button" disabled={busy || !['file', 'directory'].includes(entry.type)} onClick={() => {
              if (entry.type === 'directory') navigate(directory === '.' ? entry.name : directory + '/' + entry.name)
              else { setName(entry.name); setError(''); filename.current?.focus(); filename.current?.select() }
            }}>
              {entry.type === 'directory' ? <EditorIcon name="files" /> : <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d="M5 3h9l5 5v13H5z M14 3v5h5" /></svg>}
              <span>{entry.name}</span>{entry.type === 'directory' && <span aria-hidden="true">›</span>}
            </button></li>)}</ul>
            {!entries.length && <p role="status">{t(filter ? 'No matching files.' : 'This folder is empty.')}</p>}
            {contents.value?.truncated && <p role="status">{t('Showing the first 500 entries.')}</p>}
          </>}
        </div>
      </div>
      {error && <div role="alert"><FileError detail={error} t={t} /></div>}
      <footer><button type="button" disabled={busy} onClick={close}>{t('Cancel')}</button><button type="submit" className={css.save} disabled={busy || !name.trim() || loading || !contents?.value}>{t(busy ? 'Saving…' : 'Save')}</button></footer>
    </form>
  </dialog>
}
