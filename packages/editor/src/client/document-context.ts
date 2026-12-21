import { createContext } from 'react'
import type { Translate } from '@rove/runtime/i18n'
import type { DocumentSession } from './documents.js'
import type { NativeImageTarget } from './document-image-target.js'

export const DocumentTranslation = createContext<Translate>((key, ..._args) => key)
export const DocumentAppearance = createContext<{ theme: 'light' | 'dark'; editable: boolean }>({ theme: 'dark', editable: true })
export const EditorPresentation = createContext<{ language: string; theme: 'light' | 'dark' }>({ language: 'en', theme: 'dark' })
export type DocumentFileResources = Pick<DocumentSession, 'resolveFileUrl' | 'acquireFileUrl' | 'acquireFileBlob' | 'fileRevision' | 'refreshFile' | 'onFileChange'>
// A dismissed insert menu must release its keyboard handler before another opens.
export const documentSuggestionOptions = { useTransitionStylesProps: { duration: 0 }, useTransitionStatusProps: { duration: 0 } }
export const DocumentMedia = createContext<{ notes: DocumentFileResources; preview?(path: string): void } | undefined>(undefined)
export const DocumentImageActions = createContext<((target: NativeImageTarget, original: boolean) => void) | undefined>(undefined)
export const DocumentSurface = createContext<{ documentId: string; epoch: number; slot: number; language: string; mode: 'edit' | 'read' | 'review' } | undefined>(undefined)
