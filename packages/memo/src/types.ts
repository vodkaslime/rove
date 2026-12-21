import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment/types'

export const memoColors = ['default', 'sand', 'rose', 'sage', 'sky', 'lilac'] as const
export type MemoColor = typeof memoColors[number]
export type MemoRepeat = 'daily' | 'weekly' | 'monthly' | 'yearly' | null
export type MemoAttachment = { file: { attachmentId: FileAttachmentRef['attachmentId']; name: string; bytes: number }; mediaType: string }
export type MemoSource = {
  kind: 'terminal' | 'editor' | 'media'
  root: string
  title: string
  capturedAt: string
  excerpt: string
  terminalId?: string
  tabId?: string
  editorId?: string
  documentId?: string
  path?: string
  mediaId?: string
  start?: number
  end?: number | null
}
export interface MemoFields {
  text: string
  format: 'plain' | 'markdown'
  title: string
  color: MemoColor
  pinned: boolean
  labels: string[]
  attachments: MemoAttachment[]
  source: MemoSource | null
  date: string | null
  at: string | null
  timeZone: string
  remindAt: string | null
  repeat: MemoRepeat
  repeatAnchor: string | null
}
/** Persisted personal data. Calendar dates are never converted to UTC midnight. */
export interface Memo extends MemoFields {
  id: string
  archivedAt: string | null
  notifiedFor: string | null
  revision: number
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}
export interface MemoSnapshot { generation: string; revision: number; items: Memo[]; now: string }
export interface MemoInfo { lease: string; root: string; viewId: string; timeZone: string; snapshot: MemoSnapshot; sessionId?: string; workspaceId?: string }
export interface MemoFailure { ok: false; code: string; message: string; current?: Memo }
export type MemoReply<T> = { ok: true; value: T } | MemoFailure
export type MemoRequest = <T>(method: string, args?: unknown) => Promise<T>
export const newFields = (timeZone: string): MemoFields => ({ text: '', format: 'markdown', title: '', color: 'default', pinned: false, labels: [], attachments: [], source: null, date: null, at: null, remindAt: null, repeat: null, repeatAnchor: null, timeZone })
export const memoFields = (memo: MemoFields): MemoFields => Object.fromEntries(Object.keys(newFields(memo.timeZone)).map(key => [key, memo[key as keyof MemoFields]])) as unknown as MemoFields
export const hasContent = (fields: MemoFields) => !!(fields.text.trim() || fields.title.trim() || fields.attachments.length)
export const memoTitle = (memo: Pick<MemoFields, 'title' | 'text' | 'attachments'>) => memo.title || memo.text.split('\n').find(line => line.trim())?.replace(/^#+\s*/, '').slice(0, 120) || memo.attachments[0]?.file.name || ''
export const memoSearchText = (memo: MemoFields) => [memo.title, memo.text, ...memo.labels, ...memo.attachments.map(item => item.file.name), memo.source?.title ?? ''].join('\n')
