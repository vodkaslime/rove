import { randomUUID } from 'node:crypto'
import { mkdtemp, open, rename, rm } from 'node:fs/promises'
import { dirname, isAbsolute, join } from 'node:path'
import { TYPERT_REMOTE } from '@deepseek-ai/dsh-api-workspace-files/remote'
import type { WorkspaceFileBytes, WorkspaceFileStat } from '@deepseek-ai/dsh-api-workspace-files/types'
import { serverResponseSchema } from '@deepseek-ai/dsh-client-connection'
import { invokeHost } from './native-host-request.js'
import type { NativeClientAddress } from './client-address.js'

/** Native consumer of the original generated file descriptors and page-owned RPC carrier. */
export function remoteFileReader(host: { fetch(request: Request): Promise<Response> }, client: NativeClientAddress, sessionId: string, signal: AbortSignal) {
  const carrier = { fetch: (request: Request) => host.fetch(new Request(request, { signal })) }
  async function call(method: 'stat' | 'readBytes', values: unknown[]) {
    signal.throwIfAborted()
    const descriptor = TYPERT_REMOTE.descriptors.find(item => item.namespace === 'workspaceFiles' && item.method === method)!
    const args = Object.fromEntries(descriptor.parameters.map((parameter, index) => {
      if (parameter.codec.mode !== 'strict') throw new Error('The file API requires its generated strict codec.')
      return [parameter.wire, parameter.codec.schema.parse(values[index])]
    }))
    const id = randomUUID()
    const response = serverResponseSchema.parse(await invokeHost(carrier, client, 'rove:remote:request', id, `/api/workspaceFiles/${method}`, {
      type: 'client-request', rpcId: id, method: `workspaceFiles/${method}`, payload: { args },
    }))
    signal.throwIfAborted()
    if (response.rpcId !== id) throw new Error('The Host returned a different file request.')
    if (!response.result.ok) throw new Error(response.result.error.message)
    if (descriptor.result.mode !== 'strict') throw new Error('The file API requires its generated strict codec.')
    return descriptor.result.schema.parse(response.result.value)
  }
  return {
    stat: (path: string) => call('stat', [sessionId, path]) as Promise<WorkspaceFileStat>,
    read: (path: string, offset: number) => call('readBytes', [sessionId, path, { offset }]) as Promise<WorkspaceFileBytes>,
  }
}

export type WorkspaceFileReader = ReturnType<typeof remoteFileReader>

/** Keep the previous destination until all provider-sized windows and a final freshness check succeed. */
export async function downloadWorkspaceFile(reader: WorkspaceFileReader, source: WorkspaceFileStat, destination: string, signal: AbortSignal,
  progress: (received: number) => void) {
  if (!isAbsolute(destination)) throw new Error('Choose an absolute download destination.')
  if (source.bytes !== undefined && (!Number.isSafeInteger(source.bytes) || source.bytes < 0)) throw new Error('The Host returned an invalid file size.')
  signal.throwIfAborted()
  const stage = await mkdtemp(join(dirname(destination), '.rove-download-'))
  const path = join(stage, 'download')
  const unchanged = (value: WorkspaceFileStat) => {
    if (value.absolutePath !== source.absolutePath || value.version !== source.version || value.bytes !== source.bytes) {
      throw new Error('The remote file changed during download. Download it again. The previous destination was preserved.')
    }
  }
  try {
    const file = await open(path, 'wx')
    let received = 0
    try {
      while (true) {
        signal.throwIfAborted()
        const chunk = await reader.read(source.absolutePath, received)
        signal.throwIfAborted()
        unchanged(chunk)
        const bytes = Buffer.from(chunk.data, 'base64')
        if (bytes.toString('base64') !== chunk.data || chunk.offset !== received || (!bytes.length && !chunk.eof)) {
          throw new Error('The Host returned an incomplete file window. The previous destination was preserved.')
        }
        received += bytes.length
        if (!Number.isSafeInteger(received) || (source.bytes !== undefined && received > source.bytes)) throw new Error('The downloaded file exceeded its declared size.')
        await file.writeFile(bytes)
        progress(received)
        if (chunk.eof) break
      }
      if (source.bytes !== undefined && received !== source.bytes) throw new Error('The download was incomplete. The previous destination was preserved.')
    } finally { await file.close() }
    unchanged(await reader.stat(source.absolutePath))
    signal.throwIfAborted()
    await rename(path, destination)
  } finally { await rm(stage, { recursive: true, force: true }) }
}
