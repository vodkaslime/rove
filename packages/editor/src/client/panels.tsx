import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Translate } from '@rove/runtime/i18n'
import type { EditorController, EditorInfo, EditorSnapshot, Request } from './controller.js'
import type { EditorService } from './service.js'
import css from './editor.module.css'
import { EditorPreferences } from './preferences.js'
import { EditorPanel } from './editor-panel.js'
import type { DocumentRead } from '../shared/document-edits.js'
import type { DocumentBlock, Json } from '../shared/document.js'
import { terminalBinding, terminalOutputSummary, terminalSnapshot, validateTerminalOutput, type TerminalOutputCapture } from '../shared/document-terminal.js'
export { EditorPanel }

const detail = (error: unknown) => error instanceof Error ? error.message : String(error)
type Scope = Pick<EditorInfo, 'workspaceId' | 'root'>
type Props = { t: Translate }

function useEditors(service: EditorService, scope?: Scope) {
  const editors = useSyncExternalStore(service.subscribe, service.getSnapshot)
  return editors.filter(editor => editor.workspaceId === scope?.workspaceId && editor.root === scope.root)
}
export function PreferencesPanel({ service, scope, t }: Props & { service: EditorService; scope: Scope }) {
  const editors = useEditors(service, scope)
  const [id, setId] = useState('')
  const [document, setDocument] = useState(false)
  const selected = editors.find(editor => editor.id === id)
  return <section className={css.panel} aria-label={t('Editor preferences')}>
    <header><strong>{t('Editor preferences')}</strong></header>
    <p className={css.help}>{t('Changes apply only to the selected editor module. Preferences remain when this module is disabled.')}</p>
    <label>{t('Editor module')}<select aria-label={t('Editor module')} value={id} onChange={event => setId(event.target.value)}>
      <option value="">{t('Choose…')}</option>{editors.map(editor => <option key={editor.id} value={editor.id}>{editor.name}</option>)}
    </select></label>
    {!editors.length && <p>{t('Create or enable a Text editor module first.')}</p>}
    {!!id && !selected && <p role="alert">{t('The selected editor is unavailable. Enable it and reload.')}</p>}
    {selected && <><label>{t('Editor surface')}<select value={document ? 'documents' : 'source'} onChange={event => setDocument(event.target.value === 'documents')}><option value="source">{t('Source files')}</option><option value="documents">{t('Documents')}</option></select></label>
      <EditorPreferences key={selected.instanceId + ':' + document} editor={service.get(id)} t={t} document={document} /></>}
  </section>
}

interface Command { id: string; command: string; status: string }
interface Sources extends Scope { terminals: { id: string; name: string }[]; filters: { key: string; name: string }[] }
interface Capture { text: string; truncated: boolean; capture: { capturedAt: string; text: string; command: Command } }
export function CapturePanel({ service, request, t, sourceType }: Props & { service: EditorService; request: Request; sourceType?: string }) {
  const [sources, setSources] = useState<Sources>(), [commands, setCommands] = useState<Command[]>([])
  const [terminal, setTerminal] = useState(''), [command, setCommand] = useState(''), [filter, setFilter] = useState(''), [id, setId] = useState('')
  const [surface, setSurface] = useState<'source' | 'document'>('source'), [documentId, setDocumentId] = useState(''), [connected, setConnected] = useState(false)
  const [preview, setPreview] = useState<{ output: Capture; target: EditorSnapshot; native?: DocumentRead; capture?: TerminalOutputCapture }>(), [busy, setBusy] = useState(false), [error, setError] = useState(''), [inserted, setInserted] = useState(false)
  const editors = useEditors(service, sources), generation = useRef(0)
  const pending = useRef<{ editorId: string; proposalId: string } | undefined>(undefined)
  const documents = sources ? service.listDocuments(sources.workspaceId).filter(document => document.editorId === id) : []
  useSyncExternalStore(service.documentBlocks.subscribe, service.documentBlocks.getSnapshot)
  const provider = sources && sourceType ? service.documentBlocks.get(sources.workspaceId, sourceType) : undefined
  const run = async (operation: () => Promise<() => void>) => {
    const ticket = ++generation.current; setBusy(true); setError(''); setPreview(undefined); setInserted(false)
    try { const commit = await operation(); if (ticket === generation.current) commit() }
    catch (error) { if (ticket === generation.current) setError(detail(error)) }
    finally { if (ticket === generation.current) setBusy(false) }
  }
  const reload = () => run(async () => {
    const next = await request<Sources>('list')
    const items = next.terminals.some(row => row.id === terminal) ? await request<Command[]>('commands', { terminalId: terminal }) : []
    return () => { setSources(next); setCommands(items); if (!next.terminals.some(row => row.id === terminal)) setTerminal('')
      if (!items.some(row => row.id === command)) setCommand(''); if (!next.filters.some(row => row.key === filter)) setFilter('') }
  })
  useEffect(() => { void reload(); return () => { generation.current++; if (pending.current) {
    try { service.rejectDocumentEdit(pending.current.editorId, pending.current.proposalId) } catch { /* Original editor disposal may have cleared the proposal. */ }
  } } }, [])
  const reset = () => { setPreview(undefined); setInserted(false); setError('') }
  return <section className={css.panel} aria-label={t('Terminal to editor')}>
    <header><strong>{t('Terminal to editor')}</strong><button disabled={busy} onClick={() => void reload()}>{t('Reload sources')}</button></header>
    <p className={css.help}>{t(surface === 'source' ? 'Preview command output, then replace the selected text in an editor. The editor’s autosave preference controls when the file is written.' : 'Insert a saved snapshot or connect a native document to an existing command. No command is executed.')}</p>
    <label>{t('Terminal source')}<select aria-label={t('Terminal source')} disabled={busy} value={terminal} onChange={event => {
      const value = event.target.value; void run(async () => { const rows = value ? await request<Command[]>('commands', { terminalId: value }) : []; return () => { setTerminal(value); setCommands(rows); setCommand('') } })
    }}><option value="">{t('Choose…')}</option>{sources?.terminals.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
    <label>{t('Command')}<select aria-label={t('Command')} disabled={busy || !terminal} value={command} onChange={event => { setCommand(event.target.value); reset() }}>
      <option value="">{t('Choose…')}</option>{commands.slice().reverse().map(row => <option key={row.id} value={row.id}>{row.command}</option>)}</select></label>
    <label>{t('Output filter')}<select aria-label={t('Output filter')} disabled={busy} value={filter} onChange={event => { setFilter(event.target.value); reset() }}>
      <option value="">{t('Original output')}</option>{sources?.filters.map(row => <option key={row.key} value={row.key}>{row.name}</option>)}</select></label>
    <label>{t('Editor module')}<select aria-label={t('Editor module')} disabled={busy} value={id} onChange={event => { setId(event.target.value); setDocumentId(''); reset() }}>
      <option value="">{t('Choose…')}</option>{editors.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
    <label>{t('Editor surface')}<select aria-label={t('Editor surface')} disabled={busy} value={surface} onChange={event => { setSurface(event.target.value as 'source' | 'document'); reset() }}><option value="source">{t('Source files')}</option><option value="document">{t('Documents')}</option></select></label>
    {surface === 'document' && <>
      <label>{t('Destination document')}<select aria-label={t('Destination document')} disabled={busy} value={documentId} onChange={event => { setDocumentId(event.target.value); reset() }}><option value="">{t('Choose…')}</option>{documents.map(document => <option key={document.documentId} value={document.documentId}>{document.title || t('Untitled')}</option>)}</select></label>
      {!documents.length && <p>{t('Open a document in the selected editor first.')}</p>}
      <label>{t('Output behavior')}<select aria-label={t('Output behavior')} disabled={busy} value={connected ? 'connected' : 'snapshot'} onChange={event => { setConnected(event.target.value === 'connected'); reset() }}><option value="snapshot">{t('Editable snapshot')}</option><option value="connected" disabled={!provider}>{t('Connected output')}</option></select></label>
    </>}
    {!editors.length && <p>{t('Create or enable a Text editor module first.')}</p>}
    <button disabled={busy || !terminal || !command || !id || surface === 'document' && (!documentId || connected && !provider)} onClick={() => void run(async () => {
      const target = service.get(id).getSnapshot()
      const native = surface === 'document' ? service.readDocument(id, documentId) : undefined
      const output = await request<Capture>('read', { terminalId: terminal, commandId: command, filterKey: filter })
      const capture = native ? validateTerminalOutput(output, sources!.root, { terminalId: terminal, commandId: command, filterKey: filter }) : undefined
      return () => setPreview({ output, target, native, capture })
    })}>{t('Preview insertion')}</button>
    {preview && <>
      <p className={css.help}>{preview.target.name} · {preview.native?.path || preview.target.path || t('Untitled')}{!preview.native && <> · {t('Selection {from}–{to}', { from: preview.target.from, to: preview.target.to })}</>}</p>
      <p className={css.help}>{preview.output.capture.command.command} · {preview.output.capture.capturedAt}</p>
      {preview.output.truncated && <p>{t('This capture is truncated. Only the previewed text will be inserted.')}</p>}
      <pre className={css.output} data-editor-insertion-preview>{preview.output.text}</pre>
      <details><summary>{t('Original output')}</summary><pre className={css.output}>{preview.output.capture.text}</pre></details>
      <button disabled={busy} onClick={() => {
        if (preview.native && preview.capture) {
          const captured = preview.capture, native = preview.native
          void run(async () => {
            if (connected && (!provider || !service.documentBlocks.has(provider))) throw new Error('This document block provider is no longer available.')
            const block: DocumentBlock = connected ? { id: crypto.randomUUID(), type: sourceType!, props: { terminalOutput: {
              version: 1, workspaceId: sources!.workspaceId, root: sources!.root, following: true, binding: terminalBinding(captured), saved: captured,
            } as unknown as Json }, content: [{ type: 'text', text: terminalOutputSummary(captured), styles: {} }] } : terminalSnapshot(captured)
            const proposal = service.proposeDocumentEdit(id, { ...native, summary: t(connected ? 'Connect terminal output' : 'Insert terminal snapshot'), operations: [{ kind: 'insert', blocks: [block] }] })
            pending.current = { editorId: id, proposalId: proposal.id }
            try { await service.acceptDocumentEdit(id, proposal.id) }
            catch (error) { try { service.rejectDocumentEdit(id, proposal.id) } catch { /* Preserve the original insertion error after module disposal. */ } throw error }
            finally { pending.current = undefined }
            return () => { setPreview(undefined); setInserted(true) }
          })
        } else {
          try { service.applyEdit(id, { ...preview.target, text: preview.output.text }); setPreview(undefined); setInserted(true); setError('') }
          catch (error) { setError(detail(error)) }
        }
      }}>{t('Insert into editor')}</button>
    </>}
    {inserted && <p role="status">{t('Inserted into the editor. You can undo the change.')}</p>}
    {error && <p role="alert">{t('The insertion did not finish. Reload or preview again.')} {error}</p>}
  </section>
}
