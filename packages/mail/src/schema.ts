import { z } from 'zod'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import type { MailAccount, MailCapabilities, MailCursor } from './types.js'

const tls = z.enum(['implicit', 'starttls'])
const capabilities: z.ZodType<MailCapabilities> = z.object({
  serverSearch: z.boolean(), folders: z.boolean(), labels: z.boolean(), drafts: z.boolean(),
  sentCopy: z.boolean(), threadIds: z.boolean(), pushUpdates: z.boolean(), attachmentRanges: z.boolean(),
}).strict()
const genericEndpoint = z.object({ protocol: z.literal('imap'), host: z.string().min(1).max(512), port: z.number().int().min(1).max(65535), tls, username: z.string().min(1).max(512), passwordRef: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/) }).strict()
const smtpEndpoint = genericEndpoint.extend({ protocol: z.literal('smtp') })
export const accountSchema: z.ZodType<MailAccount> = z.object({
  id: z.string().uuid(), provider: z.enum(['imap-smtp', 'gmail', 'microsoft']), displayName: z.string().max(200), email: z.string().email().max(512), enabled: z.boolean(),
  inbound: genericEndpoint.optional(), outbound: smtpEndpoint.optional(),
  oauth: z.object({ clientId: z.string().min(1).max(512), clientSecretRef: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/).optional(), tokenKey: z.string().regex(/^rove-mail\/[a-z0-9-]+$/), tenant: z.string().max(200).optional() }).strict().optional(),
  capabilities, createdAt: z.string().datetime(), updatedAt: z.string().datetime(), lastConnectedAt: z.string().datetime().optional(), lastError: z.string().max(2000).optional(),
}).strict()
export const cursorSchema: z.ZodType<MailCursor> = z.object({ accountId: z.string().uuid(), folder: z.string().min(1).max(500), cursor: z.string().max(5000).optional(), updatedAt: z.string().datetime() }).strict()
export const mailDomain = defineDomain({ name: 'rove_mail', version: 1, tables: { accounts: domainTable<string, MailAccount>(accountSchema), cursors: domainTable<string, MailCursor>(cursorSchema) } })

export const accountInputSchema = z.object({
  id: z.string().uuid().optional(), provider: z.enum(['imap-smtp', 'gmail', 'microsoft']), displayName: z.string().max(200).default(''), email: z.string().email().max(512),
  inbound: z.object({ host: z.string().min(1).max(512), port: z.number().int().min(1).max(65535).default(993), tls, username: z.string().min(1).max(512), password: z.string().min(1).max(4096).optional() }).strict().optional(),
  outbound: z.object({ host: z.string().min(1).max(512), port: z.number().int().min(1).max(65535).default(465), tls, username: z.string().min(1).max(512), password: z.string().min(1).max(4096).optional() }).strict().optional(),
  oauth: z.object({ clientId: z.string().max(512).optional(), clientSecret: z.string().max(4096).optional(), accessToken: z.string().max(10000).optional(), refreshToken: z.string().max(10000).optional(), expiresAt: z.number().int().positive().optional(), tenant: z.string().max(200).optional() }).strict().optional(),
}).strict().superRefine((value, ctx) => {
  if (value.provider === 'imap-smtp' && (!value.inbound || !value.outbound)) ctx.addIssue({ code: 'custom', message: 'IMAP/SMTP accounts need both inbound and outbound settings.' })
})
export const accountPatchSchema = z.object({ id: z.string().uuid(), displayName: z.string().max(200).optional(), enabled: z.boolean().optional() }).strict()
export const searchSchema = z.object({ accountId: z.string().uuid(), query: z.string().max(1000).default(''), folder: z.string().max(500).optional(), cursor: z.string().max(5000).optional(), limit: z.number().int().min(1).max(100).default(40) }).strict()
export const threadSchema = z.object({ accountId: z.string().uuid(), threadId: z.string().min(1).max(2000) }).strict()
const draftAttachment = z.object({ id: z.string().max(2000), filename: z.string().min(1).max(512), mimeType: z.string().min(1).max(200), size: z.number().int().min(0).max(32 * 1024 * 1024), providerRef: z.string().max(2000), contentBase64: z.string().max(45 * 1024 * 1024).optional() }).strict()
export const draftSchema = z.object({ accountId: z.string().uuid(), id: z.string().max(2000).optional(), threadId: z.string().max(2000).optional(), inReplyTo: z.string().max(2000).optional(), to: z.array(z.object({ name: z.string().max(300).optional(), address: z.string().email().max(512) }).strict()).max(100), cc: z.array(z.object({ name: z.string().max(300).optional(), address: z.string().email().max(512) }).strict()).max(100).default([]), bcc: z.array(z.object({ name: z.string().max(300).optional(), address: z.string().email().max(512) }).strict()).max(100).default([]), subject: z.string().max(998), bodyText: z.string().max(2_000_000), bodyHtml: z.string().max(4_000_000).optional(), attachments: z.array(draftAttachment).max(20).default([]) }).strict()
