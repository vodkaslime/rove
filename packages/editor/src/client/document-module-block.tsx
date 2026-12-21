import { Component, useContext, useLayoutEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { BlockNoteEditor } from '@blocknote/core'
import type { MessageKey } from '@rove/runtime/i18n'
import { documentFallbackText, type DocumentBlock } from '../shared/document.js'
import { editDocument } from '../shared/document-edits.js'
import { DocumentAppearance, DocumentSurface, DocumentTranslation } from './document-context.js'
import { patchModuleBlock, type DocumentBlockChange, type RegisteredDocumentBlock } from './document-block-providers.js'
import type { DocumentSession } from './documents.js'
import css from './document.module.css'
import { updatePreservedBlock } from './document-block-step.js'
import { EmbeddedDocument } from './document-embed.js'
import { referenceBlockType } from '../shared/document-embed.js'

type BlockEditor = BlockNoteEditor<any, any, any>
function Fallback({ block, failed, retry }: { block: DocumentBlock; failed?: boolean; retry?: () => void }) {
  const t = useContext(DocumentTranslation)
  return <aside className={css.moduleFallback} data-preserved-block contentEditable={false}>
    <small>{t(failed ? 'Module content could not be displayed.' : 'Unavailable content block')} · {block.type}</small>
    <p>{documentFallbackText(block) || t('The original block data is preserved.')}</p>
    {retry && <button type="button" onClick={retry}>{t('Retry module content')}</button>}
    <details><summary>{t('View block data')}</summary><pre>{JSON.stringify(block, null, 2)}</pre></details>
  </aside>
}
class BlockBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? this.props.fallback : this.props.children }
}

function LiveBlock({ notes, editor, provider, block, payload }: { notes: DocumentSession; editor: BlockEditor; provider: RegisteredDocumentBlock; block: DocumentBlock; payload: string }) {
  const surface = useContext(DocumentSurface)!, appearance = useContext(DocumentAppearance), t = useContext(DocumentTranslation)
  useSyncExternalStore(notes.subscribe, notes.getSnapshot)
  const [error, setError] = useState('')
  // Each payload and mount owns its callbacks, including deferred provider work.
  const lifetime = useMemo(() => ({ active: false }), [provider, payload, surface.documentId, surface.epoch, surface.slot, surface.mode])
  useLayoutEffect(() => { lifetime.active = true; return () => { lifetime.active = false } }, [lifetime])
  const editable = surface.mode === 'edit' && appearance.editable && notes.canEditModuleBlock(surface.documentId, surface.epoch, surface.slot)
  const update = (change: DocumentBlockChange): boolean => {
    try {
      const current = editor.getBlock(block.id)
      if (!lifetime.active || !editable || !editor.isEditable || !editor.domElement?.isConnected || !notes.blockProviders.has(provider)
        || !notes.canEditModuleBlock(surface.documentId, surface.epoch, surface.slot) || current?.type !== 'rovePreserved' || current.props.payload !== payload)
        throw new Error('This content block changed or is no longer editable.')
      const next = patchModuleBlock(block, change), state = notes.document(surface.documentId)!
      const candidate = editDocument(state.current.document, [{ kind: 'update', id: block.id, props: next.props, removeProps: change.removeProps ?? [], content: next.content }])
      notes.validateIncoming({ ...state.current, document: candidate })
      const encoded = JSON.stringify(next)
      updatePreservedBlock(editor, block.id, payload, encoded)
      setError(''); return true
    } catch (error) {
      if (lifetime.active) setError(error instanceof Error ? error.message : String(error))
      return false
    }
  }
  const Renderer = provider.render
  return <div className={css.moduleBlock} contentEditable={false} data-module-block={block.type}>
    <Renderer block={structuredClone(block)} workspaceId={notes.info.workspaceId} editorId={notes.info.workspaceId + ':' + (notes.info.identity ?? notes.info.name)}
      documentId={surface.documentId} language={surface.language} theme={appearance.theme} editable={editable} mode={surface.mode} update={update} />
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
  </div>
}

function ProvidedBlock({ notes, editor, block, payload }: { notes: DocumentSession; editor: BlockEditor; block: DocumentBlock; payload: string }) {
  useSyncExternalStore(notes.blockProviders.subscribe, notes.blockProviders.getSnapshot)
  const surface = useContext(DocumentSurface), [attempt, setAttempt] = useState(0)
  const provider = notes.blockProviders.get(notes.info.workspaceId, block.type)
  if (!surface || !provider) return <Fallback block={block} />
  return <BlockBoundary key={provider.registration + ':' + attempt} fallback={<Fallback block={block} failed retry={() => setAttempt(value => value + 1)} />}>
    <LiveBlock notes={notes} editor={editor} provider={provider} block={block} payload={payload} />
  </BlockBoundary>
}

export function PreservedDocumentBlock({ notes, editor, id, payload }: { notes?: DocumentSession; editor: BlockEditor; id: string; payload: string }) {
  const t = useContext(DocumentTranslation)
  let block: DocumentBlock
  try { block = { ...JSON.parse(payload), id } } catch { return <span>{t('Unavailable content block')}</span> }
  if (notes && block.type === referenceBlockType) return <BlockBoundary key={payload} fallback={<Fallback block={block} failed />}><EmbeddedDocument block={block} payload={payload} editor={editor} notes={notes} /></BlockBoundary>
  return notes ? <ProvidedBlock notes={notes} editor={editor} block={block} payload={payload} /> : <Fallback block={block} />
}
