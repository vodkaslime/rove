import { useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import { terminalBinding, terminalOutputData, terminalOutputSummary, terminalSnapshot, sameTerminalOutput, type TerminalOutputCapture, type TerminalOutputData } from '../shared/document-terminal.js'
import type { Json } from '../shared/document.js'
import type { DocumentBlockRenderProps } from './document-block-providers.js'
import type { EditorService } from './service.js'
import { DocumentTerminalSource, type TerminalOutputCommand, type TerminalOutputSources, type TerminalOutputState } from './document-terminal-source.js'
import css from './document-terminal.module.css'
import { DocumentTranslation } from './document-context.js'

const detail = (error: unknown) => error instanceof Error ? error.message : String(error)
const idle: TerminalOutputState = { loading: false, error: '' }
const idleSnapshot = () => idle, idleSubscribe = () => () => {}
const propsFor = (data: TerminalOutputData) => ({ terminalOutput: data as unknown as Json })

export function TerminalSourcePicker({ source, t, selected, close }: { source: DocumentTerminalSource; t: Translate; selected(value: TerminalOutputCapture): boolean; close(): void }) {
  const dialog = useRef<HTMLDialogElement>(null), live = useRef(true), generation = useRef(0)
  const [sources, setSources] = useState<TerminalOutputSources>(), [commands, setCommands] = useState<TerminalOutputCommand[]>([])
  const [terminal, setTerminal] = useState(''), [command, setCommand] = useState(''), [filter, setFilter] = useState('')
  const [preview, setPreview] = useState<TerminalOutputCapture>(), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const run = async (work: () => Promise<() => void>) => {
    const ticket = ++generation.current; setBusy(true); setError('')
    try { const commit = await work(); if (live.current && ticket === generation.current) commit() }
    catch (error) { if (live.current && ticket === generation.current) setError(detail(error)) }
    finally { if (live.current && ticket === generation.current) setBusy(false) }
  }
  const reload = () => run(async () => { const value = await source.list(); return () => { setSources(value); setTerminal(''); setCommand(''); setCommands([]); setFilter(''); setPreview(undefined) } })
  useEffect(() => { live.current = true; dialog.current?.showModal(); void reload(); return () => { live.current = false; generation.current++ } }, [source])
  return <dialog className={css.dialog} ref={dialog} aria-label={t('Connect terminal output')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t('Connect terminal output')}</strong><button disabled={busy} aria-label={t('Close terminal connection')} onClick={close}>×</button></header>
    <div className={css.body}>
      <p>{t('Choose an existing command. This connection only reads output; it never runs a command.')}</p>
      <label>{t('Terminal source')}<select aria-label={t('Terminal source')} disabled={busy} value={terminal} onChange={event => { const id = event.target.value; setPreview(undefined); void run(async () => {
        const rows = id ? await source.commands(id) : []; return () => { setTerminal(id); setCommands(rows); setCommand('') }
      }) }}><option value="">{t('Choose…')}</option>{sources?.terminals.map(row => <option value={row.id} key={row.id}>{row.name}</option>)}</select></label>
      <label>{t('Command')}<select aria-label={t('Command')} disabled={busy || !terminal} value={command} onChange={event => { setCommand(event.target.value); setPreview(undefined) }}><option value="">{t('Choose…')}</option>{commands.slice().reverse().map(row => <option key={row.id} value={row.id}>{row.command}</option>)}</select></label>
      {terminal && !commands.length && <p>{t('No retained commands are available in this terminal. Run a command in an integrated shell, then reload sources.')}</p>}
      <label>{t('Output filter')}<select aria-label={t('Output filter')} disabled={busy} value={filter} onChange={event => { setFilter(event.target.value); setPreview(undefined) }}><option value="">{t('Original output')}</option>{sources?.filters.map(row => <option key={row.key} value={row.key}>{row.name}</option>)}</select></label>
      <div className={css.actions}><button disabled={busy} onClick={() => void reload()}>{t('Reload sources')}</button><button disabled={busy || !terminal || !command} onClick={() => void run(async () => {
        const value = await source.read({ terminalId: terminal, commandId: command, filterKey: filter }); return () => setPreview(value)
      })}>{t('Preview output')}</button></div>
      {preview && <><pre>{preview.text}</pre>{preview.truncated && <p>{t('This capture is truncated. Only the previewed text will be inserted.')}</p>}</>}
      {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    </div>
    <footer><button disabled={busy} onClick={close}>{t('Cancel')}</button><button disabled={busy || !preview} onClick={() => { if (preview && selected(preview)) close() }}>{t('Connect output')}</button></footer>
  </dialog>
}

export function TerminalDocumentBlock({ source, service, ...props }: DocumentBlockRenderProps & { source: DocumentTerminalSource; service: EditorService }) {
  const t = useContext(DocumentTranslation), [choosing, setChoosing] = useState(false), [error, setError] = useState(''), [converting, setConverting] = useState(false)
  const paused = useRef<{ key: string; value: TerminalOutputCapture; saved?: TerminalOutputCapture }>(undefined)
  const host = useRef<HTMLElement>(null), [visible, setVisible] = useState(false)
  useEffect(() => {
    let intersects = false
    const update = () => setVisible(intersects && document.visibilityState !== 'hidden')
    const observer = new IntersectionObserver(entries => { intersects = entries.some(entry => entry.isIntersecting); update() }, { rootMargin: '200px' })
    if (host.current) observer.observe(host.current)
    document.addEventListener('visibilitychange', update)
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', update) }
  }, [])
  const data = terminalOutputData(props.block.props?.terminalOutput)
  if (data.workspaceId !== props.workspaceId || data.root !== source.scope.root) throw new Error('The terminal output belongs to a different source.')
  const binding = data.binding, key = JSON.stringify(binding ?? null)
  const observation = useMemo(() => visible && data.following && binding && props.mode !== 'review' && source.isActive() ? source.observe(binding) : undefined, [source, key, data.following, props.mode, visible])
  const state = useSyncExternalStore(observation?.subscribe ?? idleSubscribe, observation?.getSnapshot ?? idleSnapshot)
  useEffect(() => {
    if (data.following && state.value) paused.current = { key, value: state.value, saved: data.saved }
  }, [key, data.following, state.value, data.saved])
  const frozen = !data.following && paused.current && paused.current.key === key && sameTerminalOutput(paused.current.saved, data.saved) ? paused.current.value : undefined
  const output = props.mode === 'review' ? data.saved : state.value ?? frozen ?? data.saved
  const latest = useRef(props); latest.current = props
  const mounted = useRef(true)
  const pending = useRef<string | undefined>(undefined)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; if (pending.current) {
    try { service.rejectDocumentEdit(props.editorId, pending.current) } catch { /* The original editor may already have disposed its proposals. */ }
  } } }, [])
  const save = (next: TerminalOutputData) => props.update({ props: propsFor(next), text: next.saved ? terminalOutputSummary(next.saved) : t('Choose a terminal command to connect its output.') })
  const status = !data.saved ? 'Choose a terminal command to connect its output.' : !data.following ? 'Terminal output paused'
    : props.mode === 'review' ? 'Saved terminal snapshot' : state.error ? 'Terminal source unavailable' : state.value ? 'Connected terminal output' : 'Connecting to terminal output…'
  const convert = async () => {
    if (!output || !props.editable) return
    const original = props.block, captured = JSON.stringify(original)
    setConverting(true); setError('')
    let proposalId: string | undefined
    try {
      if (JSON.stringify(latest.current.block) !== captured || !latest.current.editable || !source.isActive()) throw new Error('This content block changed or is no longer editable.')
      const target = service.readDocument(props.editorId, props.documentId), snapshot = terminalSnapshot(output)
      const proposal = service.proposeDocumentEdit(props.editorId, { ...target, summary: t('Convert terminal output to editable text'), operations: [
        { kind: 'update', id: original.id, type: snapshot.type, props: snapshot.props, removeProps: Object.keys(original.props ?? {}).filter(key => !Object.hasOwn(snapshot.props!, key)), content: snapshot.content },
      ] })
      proposalId = proposal.id
      pending.current = proposal.id
      await service.acceptDocumentEdit(props.editorId, proposal.id)
    } catch (error) { if (mounted.current) setError(detail(error)) }
    finally { pending.current = undefined; if (proposalId && source.isActive()) { try { service.rejectDocumentEdit(props.editorId, proposalId) } catch { /* The editor may have stopped during the proposal. */ } } if (mounted.current) setConverting(false) }
  }
  return <section ref={host} className={css.block} aria-label={t('Terminal output block')}>
    <header><strong>{t('Terminal output')}</strong><span role="status">{t(status)}</span></header>
    {output && <>
      <p className={css.metadata}>{output.capture.terminal.name} · {t(output.capture.command.status === 'running' ? 'Running' : output.capture.command.status === 'completed' ? 'Completed' : 'Interrupted')}
        {output.capture.command.exitCode !== undefined && <> · {t('Exit code {code}', { code: output.capture.command.exitCode })}</>}
        {output.capture.command.succeeded !== undefined && <> · {t(output.capture.command.succeeded ? 'Shell reported success' : 'Shell reported failure')}</>}
      </p>
      <pre data-terminal-document-output>{output.text}</pre>
      {output.truncated && <p className={css.metadata}>{t('This capture is truncated. Only the previewed text will be inserted.')}</p>}
      {!sameTerminalOutput(output, data.saved) && <p className={css.metadata}>{t('New output has not been saved to this document.')}</p>}
      <details className={css.details}><summary>{t('Capture details')}</summary>
        <p className={css.metadata}>{t('Captured at {time} · {status}', { time: output.capture.capturedAt, status: t(output.capture.command.status === 'running' ? 'Running' : output.capture.command.status === 'completed' ? 'Completed' : 'Interrupted') })}</p>
        <p className={css.metadata}>{t('History and exports use the saved copy. Live updates do not change the file.')}</p>
        {output.filter && <p className={css.metadata}>{t('Output filter')} · {output.filter.name}</p>}
        <details><summary>{t('Original output')}</summary><pre>{output.capture.text}</pre></details>
      </details>
    </>}
    {state.error && <p className={css.metadata}>{t('The saved copy remains available. Reconnect to choose another source.')}</p>}
    {props.editable && <div className={css.actions}>
      {!data.saved && <button disabled={converting} onClick={() => setChoosing(true)}>{t('Connect terminal output')}</button>}
      {data.saved && <>
        <button disabled={converting} aria-label={t(data.following ? 'Pause terminal output' : 'Resume terminal output')} onClick={() => {
          if (data.following && output) paused.current = { key, value: output, saved: data.saved }
          save({ ...data, following: !data.following })
        }}>{t(data.following ? 'Pause output' : 'Resume output')}</button>
        {output && !sameTerminalOutput(output, data.saved) && <button disabled={converting} onClick={() => save({ ...data, saved: output, binding: terminalBinding(output) })}>{t('Save latest output')}</button>}
        <details className={css.menu}><summary aria-label={t('Terminal output actions')}>···</summary><div>
          <button disabled={converting} onClick={event => { event.currentTarget.closest('details')!.open = false; setChoosing(true) }}>{t('Reconnect terminal output')}</button>
          <button disabled={converting} onClick={() => void convert()}>{t('Convert to editable text')}</button>
        </div></details>
      </>}
    </div>}
    {state.error && observation && <button onClick={() => void observation.refresh()}>{t('Retry')}</button>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    {choosing && props.editable && <TerminalSourcePicker source={source} t={t} close={() => setChoosing(false)} selected={value => save({ ...data, following: true, binding: terminalBinding(value), saved: value })} />}
  </section>
}

export function registerTerminalOutput(service: EditorService, source: DocumentTerminalSource, label: string, t: Translate) {
  const stop = service.registerDocumentBlock({ workspaceId: source.scope.workspaceId, type: source.scope.type, label,
    create: () => ({ props: propsFor({ version: 1, workspaceId: source.scope.workspaceId, root: source.scope.root, following: false }), text: t('Choose a terminal command to connect its output.') }),
    render: props => <TerminalDocumentBlock {...props} source={source} service={service} />,
  })
  return () => { source.dispose(); stop() }
}
