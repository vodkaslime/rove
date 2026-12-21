import { z } from 'zod'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment/types'
import Schema from '@deepseek-ai/schemastery'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import type { MediaLibrary, MediaPreferences, PlaybackState } from './types.js'

export const seconds = z.number().finite().nonnegative().max(365 * 86400)
export const fileReference = z.object({ attachmentId: z.string().regex(/^sha256:[a-f0-9]{64}$/), name: z.string().min(1).max(255).refine(name => !/[\\/\x00-\x1f]/.test(name)), bytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) }).strict().transform(value => value as FileAttachmentRef)
export const sourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('file'), path: z.string().min(1).max(8192).refine(value => !value.includes('\0')) }).strict(),
  z.object({ kind: z.literal('url'), url: z.string().url().max(8192).refine(value => { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password }) }).strict(),
  z.object({ kind: z.literal('attachment'), file: fileReference }).strict(),
])
export const bookmarkSchema = z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(300), start: seconds, end: seconds.nullable() }).strict().refine(value => value.end === null || value.end > value.start)
export const subtitleSchema = z.object({ id: z.string().uuid(), name: z.string().min(1).max(300), cues: z.array(z.object({ start: seconds, end: seconds, text: z.string().max(20000) }).refine(cue => cue.end > cue.start)).max(20000) }).strict()
const item = z.object({ id: z.string().uuid(), name: z.string().min(1).max(500), kind: z.enum(['audio', 'video']), mediaType: z.string().max(128), source: sourceSchema,
  position: seconds, duration: seconds.nullable(), addedAt: z.string().datetime(), subtitles: z.array(subtitleSchema).max(16), bookmarks: z.array(bookmarkSchema).max(500) }).strict()
export const librarySchema = z.object({ revision: z.number().int().nonnegative(), items: z.array(item).max(2000), queue: z.array(z.string().uuid()).max(2000), selected: z.string().uuid().nullable() }).strict() as unknown as z.ZodType<MediaLibrary>
export const mediaDomain = defineDomain({ name: 'rove_media', version: 1, tables: { libraries: domainTable<string, MediaLibrary>(librarySchema) } })
export const preferenceSchema = Schema.object({
  volume: Schema.number().min(0).max(1).default(.8), muted: Schema.boolean().default(false), rate: Schema.number().min(.25).max(4).default(1),
  repeat: Schema.union(['off', 'one', 'all']).default('off'), shuffle: Schema.boolean().default(false),
  backgroundAudio: Schema.boolean().default(true), fit: Schema.union(['contain', 'cover']).default('contain'),
  skipSeconds: Schema.number().min(1).max(120).default(10), subtitleSize: Schema.number().min(12).max(48).default(20),
}) as Schema<MediaPreferences>
export const playbackSchema = z.object({ mediaId: z.string().uuid().nullable(), status: z.enum(['idle', 'loading', 'paused', 'playing', 'ended', 'error']),
  position: seconds, duration: seconds.nullable(), buffered: seconds, volume: z.number().min(0).max(1), muted: z.boolean(), rate: z.number().min(.25).max(4),
  loop: z.object({ start: seconds, end: seconds }).refine(value => value.end > value.start).nullable(), subtitleId: z.string().uuid().nullable(), subtitleOffset: z.number().min(-600).max(600), error: z.string().max(2000).optional(),
}).strict() as z.ZodType<PlaybackState>
export const commandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('select'), mediaId: z.string().uuid(), position: seconds.optional(), play: z.boolean().optional() }).strict(),
  ...(['play', 'pause', 'next', 'previous', 'clearLoop'] as const).map(type => z.object({ type: z.literal(type) }).strict()),
  z.object({ type: z.literal('seek'), position: seconds }).strict(),
  z.object({ type: z.literal('loop'), start: seconds, end: seconds }).strict().refine(value => value.end > value.start),
  z.object({ type: z.literal('subtitle'), id: z.string().uuid().nullable(), offset: z.number().min(-600).max(600).optional() }).strict(),
])
