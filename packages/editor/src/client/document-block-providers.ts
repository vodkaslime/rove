import type { ComponentType } from 'react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { documentJson } from '../shared/document-edits.js'
import type { DocumentBlock, Json } from '../shared/document.js'

export interface DocumentBlockContext {
  workspaceId: string; editorId: string; documentId: string; language: string; theme: 'dark' | 'light';
}
export interface DocumentBlockData { props?: Record<string, Json>; text: string }
export interface DocumentBlockChange extends DocumentBlockData { removeProps?: string[] }
export interface DocumentBlockRenderProps extends DocumentBlockContext {
  block: DocumentBlock; editable: boolean; mode: 'edit' | 'read' | 'review';
  /** A callback belongs to this rendered payload and surface. False means no edit was applied. */
  update(change: DocumentBlockChange): boolean;
}
export interface DocumentBlockProvider {
  workspaceId: string; type: string; label: string; description?: string;
  create(context: DocumentBlockContext): DocumentBlockData;
  render: ComponentType<DocumentBlockRenderProps>;
}
export interface DocumentBlockProviderInfo { workspaceId: string; type: string; label: string; description: string }
export interface RegisteredDocumentBlock extends DocumentBlockProviderInfo {
  readonly registration: number;
  readonly create: DocumentBlockProvider['create'];
  readonly render: DocumentBlockProvider['render'];
}

/** Module state is ordinary document data. A readable fallback is mandatory. */
export function patchModuleBlock(block: DocumentBlock, change: DocumentBlockChange): DocumentBlock {
  documentJson(block as unknown); documentJson(change as unknown)
  if (!change || typeof change !== 'object' || Array.isArray(change) || Object.keys(change).some(key => !['props', 'text', 'removeProps'].includes(key))
    || typeof change.text !== 'string' || !change.text.trim() || change.text.length > 65536
    || change.props !== undefined && (!change.props || typeof change.props !== 'object' || Array.isArray(change.props))
    || change.removeProps !== undefined && (!Array.isArray(change.removeProps) || change.removeProps.some(key => typeof key !== 'string')))
    throw new Error('Module blocks need JSON properties and a readable text summary.')
  const result: DocumentBlock = { ...structuredClone(block), props: Object.fromEntries(Object.entries({ ...block.props, ...change.props }).filter(([key]) => !change.removeProps?.includes(key))),
    content: [{ type: 'text', text: change.text, styles: {} }] }
  documentJson(result as unknown)
  return structuredClone(result)
}

/** A Client capability registry, owned and disposed through the existing Cordis module lifecycle. */
export class DocumentBlockProviders {
  private readonly entries = new Set<RegisteredDocumentBlock>()
  private readonly state = createSnapshotStore<readonly Readonly<DocumentBlockProviderInfo>[]>(Object.freeze([]))
  private sequence = 0
  private closed = false
  subscribe = (listener: () => void) => this.state.subscribe(listener)
  getSnapshot = () => this.state.getSnapshot()
  list(workspaceId: string) { return this.getSnapshot().filter(entry => entry.workspaceId === workspaceId).map(entry => ({ ...entry })) }
  get(workspaceId: string, type: string) { return [...this.entries].find(entry => entry.workspaceId === workspaceId && entry.type === type) }
  has(entry: RegisteredDocumentBlock) { return !this.closed && this.entries.has(entry) }
  private emit() { this.state.set(Object.freeze([...this.entries].map(({ workspaceId, type, label, description }) => Object.freeze({ workspaceId, type, label, description })))) }
  register(provider: DocumentBlockProvider): () => void {
    if (this.closed) throw new Error('The editor has stopped.')
    if (!provider || typeof provider.workspaceId !== 'string' || !provider.workspaceId.trim() || provider.workspaceId.length > 512
      || typeof provider.type !== 'string' || provider.type === 'rove.reference' || provider.type.length > 100 || !/^[a-z][a-z0-9-]*(?:[./][a-z][a-z0-9-]*)+$/.test(provider.type)
      || typeof provider.label !== 'string' || !provider.label.trim() || provider.label.length > 120
      || provider.description !== undefined && (typeof provider.description !== 'string' || provider.description.length > 500)
      || typeof provider.create !== 'function' || typeof provider.render !== 'function') throw new Error('Invalid document block provider.')
    if (this.get(provider.workspaceId, provider.type)) throw new Error('This document block type is already registered in this workspace.')
    if (this.entries.size >= 512 || this.list(provider.workspaceId).length >= 128) throw new Error('Too many document block providers are active.')
    const entry = Object.freeze({ workspaceId: provider.workspaceId, type: provider.type, label: provider.label, description: provider.description ?? '',
      create: provider.create, render: provider.render, registration: ++this.sequence })
    this.entries.add(entry); this.emit()
    return () => { if (this.entries.delete(entry)) this.emit() }
  }
  create(entry: RegisteredDocumentBlock, context: DocumentBlockContext): DocumentBlock {
    if (!this.has(entry) || entry.workspaceId !== context.workspaceId) throw new Error('This document block provider is no longer available.')
    const data = entry.create({ ...context })
    documentJson(data)
    if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).some(key => !['props', 'text'].includes(key))) throw new Error('Module blocks need JSON properties and a readable text summary.')
    const block = patchModuleBlock({ id: crypto.randomUUID(), type: entry.type }, data)
    if (!this.has(entry)) throw new Error('This document block provider is no longer available.')
    return block
  }
  dispose() { this.closed = true; this.entries.clear(); this.emit() }
}
