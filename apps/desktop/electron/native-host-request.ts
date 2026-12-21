import type { NativeClientAddress } from './client-address.js'

/** Send the existing native application message through its selected Host carrier. */
export async function invokeHost(host: { fetch(request: Request): Promise<Response> }, client: NativeClientAddress | undefined, channel: string, ...args: unknown[]) {
  const response = await host.fetch(new Request('http://rove/invoke', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel, args, client }) }))
  const value = await response.json() as { result?: unknown; error?: string }
  if (!response.ok) throw new Error(value.error ?? `Host request failed: ${response.status}`)
  return value.result
}
