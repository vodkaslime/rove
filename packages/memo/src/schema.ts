import { z } from 'zod'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import { memoColors } from './types.js'
import type { MemoAttachment, MemoFields } from './types.js'

export const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(value + 'T12:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}, 'Choose a valid calendar date.')
export const instant = z.string().datetime({ offset: true }).transform(value => new Date(value).toISOString())
export const timeZone = z.string().max(100).refine(value => {
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true } catch { return false }
}, 'Choose a valid time zone.')
export const attachmentSchema = z.object({
  file: z.object({ attachmentId: z.string().regex(/^sha256:[a-f0-9]{64}$/), name: z.string().min(1).max(255).refine(value => !/[\\/\x00-\x1f]/.test(value)), bytes: z.number().int().nonnegative().max(32 * 1024 * 1024) }).strict(),
  mediaType: z.string().max(128).regex(/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i),
}).strict() as unknown as z.ZodType<MemoAttachment>
export const sourceSchema = z.object({
  kind: z.enum(['terminal', 'editor', 'media']), root: z.string().min(1).max(8192), title: z.string().max(500), capturedAt: instant,
  excerpt: z.string().max(20000), terminalId: z.string().max(150).optional(), tabId: z.string().max(150).optional(),
  editorId: z.string().max(512).optional(), documentId: z.string().max(512).optional(), path: z.string().max(8192).optional(),
  mediaId: z.string().uuid().optional(), start: z.number().finite().nonnegative().optional(), end: z.number().finite().nonnegative().nullable().optional(),
}).strict().refine(source => source.kind !== 'media' || !!source.mediaId && source.start !== undefined && (source.end == null || source.end > source.start), 'A media source needs an observed media identity and a valid time range.')
const fieldObject = z.object({
  text: z.string().max(20000), format: z.enum(['plain', 'markdown']).default('plain'), title: z.string().max(300).default(''),
  color: z.enum(memoColors).default('default'), pinned: z.boolean().default(false),
  labels: z.array(z.string().trim().min(1).max(50)).max(20).default([]).transform(items => [...new Set(items)]),
  attachments: z.array(attachmentSchema).max(20).default([]), source: sourceSchema.nullable().default(null),
  date: calendarDate.nullable(), at: instant.nullable(), timeZone, remindAt: instant.nullable(),
  repeat: z.enum(['daily', 'weekly', 'monthly', 'yearly']).nullable().default(null), repeatAnchor: instant.nullable().default(null),
}).strict()
export const fieldsSchema = fieldObject.superRefine((value, context) => {
  if (!value.text.trim() && !value.title.trim() && !value.attachments.length) context.addIssue({ code: 'custom', message: 'Write something to remember.' })
  if (value.at) {
    const parts = new Intl.DateTimeFormat('en', { timeZone: value.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value.at))
    const part = (name: string) => parts.find(item => item.type === name)?.value
    if (value.date !== `${part('year')}-${part('month')}-${part('day')}`) context.addIssue({ code: 'custom', message: 'The time must belong to the selected date and time zone.' })
  }
  if (value.remindAt && !value.date) context.addIssue({ code: 'custom', message: 'Choose a date for the reminder.' })
  if (value.repeat && !value.remindAt) context.addIssue({ code: 'custom', message: 'Choose a reminder before repeating it.' })
  if (new Set(value.attachments.map(item => item.file.attachmentId + '/' + item.file.name)).size !== value.attachments.length) context.addIssue({ code: 'custom', message: 'This attachment is already on the memo.' })
})
export const memoSchema = fieldsSchema.safeExtend({
  id: z.string().uuid(), revision: z.number().int().positive(),
  createdAt: instant, updatedAt: instant, deletedAt: instant.nullable(), notifiedFor: instant.nullable(), archivedAt: instant.nullable().default(null),
})
// The single-document backend requires its original format version. Additive
// schema defaults migrate v1 memo records in memory without replacing the store.
export const memoDomain = defineDomain({ name: 'rove_memos', version: 1, tables: { memos: domainTable<string, z.infer<typeof memoSchema>>(memoSchema) } })
export const createSchema = z.object({ id: z.string().uuid(), fields: fieldsSchema }).strict()
export const editSchema = z.object({ id: z.string().uuid(), revision: z.number().int().positive(), fields: fieldsSchema }).strict()
// Zod applies inner defaults even through partial(). Only explicitly supplied
// keys belong to a patch; otherwise changing a label would clear its title/media.
const patchFields = z.unknown().transform((input, context): Partial<MemoFields> => {
  const result = fieldObject.partial().safeParse(input)
  if (!result.success) { for (const issue of result.error.issues) context.addIssue({ code: 'custom', path: issue.path, message: issue.message }); return z.NEVER }
  return Object.fromEntries(Object.keys(input as object).map(key => [key, result.data[key as keyof MemoFields]]))
})
export const patchSchema = z.object({ id: z.string().uuid(), revision: z.number().int().positive(), patch: patchFields }).strict()
export const refSchema = z.object({ id: z.string().uuid(), revision: z.number().int().positive() }).strict()
export const snoozeSchema = refSchema.extend({ until: instant })
