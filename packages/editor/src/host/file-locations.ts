import { createHash } from 'node:crypto'
import { stat } from 'node:fs/promises'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type { DocumentFiles } from './document-files.js'

/** Optional native identity over the existing guarded local-path capability.
 * Original filesystem versions remain opaque and own all reads and writes.
 * Birth identity prevents an old draft following a reused inode; hard links and
 * providers without that identity do not qualify for automatic following. */
export class FileLocations {
  constructor(private readonly fs: FileSystem, private readonly files: DocumentFiles, private readonly root: string) {}
  async capture(path: string, version: string): Promise<string | undefined> {
    try {
      const local = await this.files.local(path), target = await this.fs.resolve(path, { cwd: this.root })
      if ((await this.fs.stat(target))?.version !== version) return
      const identity = await stat(local, { bigint: true })
      if (!identity.isFile() || identity.nlink !== 1n || identity.ino === 0n || identity.birthtimeNs <= 0n) return
      if ((await this.fs.stat(target))?.version !== version) return
      return 'local-v1:' + createHash('sha256').update([this.root, identity.dev, identity.ino, identity.birthtimeNs].join(':')).digest('hex')
    } catch { return }
  }
  async find(identity: string, candidates: readonly { path: string; version: string }[]) {
    if (!/^local-v1:[a-f\d]{64}$/.test(identity)) return
    let result: { path: string; version: string } | undefined
    for (const candidate of candidates) {
      if (await this.capture(candidate.path, candidate.version) !== identity) continue
      if (result) return
      result = candidate
    }
    return result
  }
}
