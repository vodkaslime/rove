import { randomUUID } from 'node:crypto'

export function base64UrlEncode(value: Uint8Array | string): string {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value
  return Buffer.from(bytes).toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '')
}
export function base64UrlDecode(value: string): Uint8Array {
  const normalized = value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - value.length % 4) % 4)
  return new Uint8Array(Buffer.from(normalized, 'base64'))
}
export async function fetchJson<T>(url: string, init: RequestInit & { signal?: AbortSignal } = {}, timeoutMs = 30000): Promise<T> {
  const timeout = AbortSignal.timeout(timeoutMs)
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout
  const response = await fetch(url, { ...init, signal, headers: { accept: 'application/json', ...init.headers } })
  const text = await response.text()
  let body: unknown
  try { body = text ? JSON.parse(text) : undefined } catch { body = text }
  if (!response.ok) {
    const message = typeof body === 'object' && body && 'error' in body
      ? `${JSON.stringify((body as { error: unknown }).error)}${'error_description' in body && typeof (body as { error_description?: unknown }).error_description === 'string' ? `: ${(body as { error_description: string }).error_description}` : ''}`
      : String(body || response.statusText)
    const error = new Error(`Mail provider request failed (${response.status}): ${message.slice(0, 1000)}`) as Error & { status?: number }
    error.status = response.status
    throw error
  }
  return body as T
}

/** Turn Google's opaque scope failure into an actionable reconnect message. */
export function explainGmailScopeError(error: unknown): Error | unknown {
  const status = typeof error === 'object' && error && 'status' in error ? (error as { status?: unknown }).status : undefined
  const message = error instanceof Error ? error.message : String(error)
  if (status === 403 && /ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient(?: authentication)? scope|insufficient permission/i.test(message)) {
    return new Error('Gmail authorization is missing mail access. Open Mail account settings, sign in with Google again, and approve Gmail access.')
  }
  return error
}

/** Avoid turning a temporary Gmail quota response into a confusing auth error. */
export function explainGmailError(error: unknown): Error | unknown {
  const scoped = explainGmailScopeError(error)
  if (scoped !== error) return scoped
  const status = typeof error === 'object' && error && 'status' in error ? (error as { status?: unknown }).status : undefined
  const message = error instanceof Error ? error.message : String(error)
  if ((status === 403 || status === 429) && /quota exceeded|rate[_ ]limit(?:ed)?|usageLimits|totalQueryCostPerMinutePerUser/i.test(message)) {
    return new Error('Gmail is temporarily rate-limiting Rove. Wait about a minute before refreshing; repeated searches are paused to protect the mailbox quota.')
  }
  return error
}

export function addressList(value: unknown): { name?: string; address: string }[] {
  if (!Array.isArray(value)) return []
  return value.flatMap(item => {
    const address = typeof item === 'object' && item && 'emailAddress' in item && typeof (item as any).emailAddress?.address === 'string' ? (item as any).emailAddress : item
    if (!address || typeof address !== 'object' || typeof (address as any).address !== 'string') return []
    return [{ address: (address as any).address, ...typeof (address as any).name === 'string' && (address as any).name ? { name: (address as any).name } : {} }]
  })
}
export function textPreview(value: string, limit = 240) { return value.replace(/\s+/g, ' ').trim().slice(0, limit) }

/** Build a conservative MIME message for provider APIs and IMAP copies. */
export function rawMimeMessage(from: string | undefined, draft: { to: { name?: string; address: string }[]; cc: { name?: string; address: string }[]; bcc: { name?: string; address: string }[]; subject: string; bodyText: string; bodyHtml?: string; inReplyTo?: string; attachments: { filename: string; mimeType: string; contentBase64?: string }[] }) {
  const format = (items: { name?: string; address: string }[]) => items.map(item => item.name ? `"${item.name.replaceAll('"', '')}" <${item.address}>` : item.address).join(', ')
  const headers = [
    ...(from ? [`From: ${from}`] : []), `To: ${format(draft.to)}`,
    ...(draft.cc.length ? [`Cc: ${format(draft.cc)}`] : []),
    ...(draft.bcc.length ? [`Bcc: ${format(draft.bcc)}`] : []),
    `Subject: ${draft.subject}`,
    ...(draft.inReplyTo ? [`In-Reply-To: ${draft.inReplyTo}`, `References: ${draft.inReplyTo}`] : []),
    'MIME-Version: 1.0',
  ]
  const files = draft.attachments.filter(item => item.contentBase64)
  if (!files.length && !draft.bodyHtml) return `${headers.join('\r\n')}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n${draft.bodyText}`
  const boundary = `=_rove_${randomUUID()}`
  headers.push(`Content-Type: multipart/mixed; boundary="${boundary}"`)
  const text = draft.bodyHtml ? `Content-Type: multipart/alternative; boundary="${boundary}_alt"\r\n\r\n--${boundary}_alt\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n${draft.bodyText}\r\n--${boundary}_alt\r\nContent-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n${draft.bodyHtml}\r\n--${boundary}_alt--` : `Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n${draft.bodyText}`
  const attachments = files.map(item => `--${boundary}\r\nContent-Type: ${item.mimeType}; name="${item.filename.replaceAll('"', '')}"\r\nContent-Disposition: attachment; filename="${item.filename.replaceAll('"', '')}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${item.contentBase64!.replace(/(.{76})/g, '$1\r\n')}\r\n`).join('')
  return `${headers.join('\r\n')}\r\n\r\n--${boundary}\r\n${text}\r\n${attachments}--${boundary}--\r\n`
}

