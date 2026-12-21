import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadOverlayPatches } from '@deepseek-ai/dsh-app-boot'
import type { DesktopProjectHooks } from '@rove/harness-desktop/project-manager'
import type { Translate } from '@rove/runtime/i18n'

export interface CoreProfileDraft {
  path: string
  revision: string
  source: string
  draft: string
}
export type CoreProfileSnapshot = Omit<CoreProfileDraft, 'draft'>
export const coreProfileSourceLimit = 1024 * 1024
const changedProfile = 'The saved core configuration or installed packages changed. Your draft is retained. Copy any edits you need, then reload the saved configuration before applying again.'

export function readCoreProfileEdit(revision: unknown, source: unknown, t: Translate = (key, ..._args) => key): { revision: string; source: string } {
  if (typeof revision !== 'string' || typeof source !== 'string' || Buffer.byteLength(source) > coreProfileSourceLimit) {
    throw new Error(t('Core configuration must be text of at most 1 MiB with its loaded revision.'))
  }
  return { revision, source }
}

function optionalFile(path: string): string | null {
  try { return readFileSync(path, 'utf8') }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

/** Keep an editor draft across management windows; activation belongs to the original installer. */
export class CoreProfileEditor {
  private current: CoreProfileDraft | undefined

  constructor(private readonly project: string, snapshot?: CoreProfileSnapshot, private readonly t: Translate = (key, ..._args) => key) {
    // Native remote editors keep the same draft behavior using a controller's
    // loaded snapshot. Only the remote controller prepares filesystem changes.
    if (snapshot) this.current = { ...snapshot, draft: snapshot.source }
  }

  private snapshot(): CoreProfileDraft {
    const path = join(this.project, 'cordis.patch.yml')
    const patch = optionalFile(path)
    const revision = createHash('sha256').update(JSON.stringify([
      readFileSync(join(this.project, 'package.json'), 'utf8'),
      optionalFile(join(this.project, 'pnpm-lock.yaml')), patch,
    ])).digest('hex')
    const source = patch ?? '[]\n'
    return { path, revision, source, draft: source }
  }

  /** Read without discarding edits or silently adopting an externally changed profile. */
  read(): CoreProfileDraft {
    this.current ??= this.snapshot()
    return { ...this.current }
  }

  /** Explicitly discard the draft and read the current saved configuration. */
  reload(): CoreProfileDraft {
    this.current = this.snapshot()
    return this.read()
  }

  /** Admit editor IPC without accepting arbitrary paths or unbounded source. */
  edit(revision: unknown, source: unknown): void {
    const edit = readCoreProfileEdit(revision, source, this.t)
    if (!this.current || revision !== this.current.revision) throw new Error(this.t('This configuration editor has changed. Reload the management window to recover its current draft.'))
    this.current.draft = edit.source
  }

  /** Write and parse only the staged file, retaining the original check, journal and rollback. */
  prepare(revision: unknown, source: unknown, hooks: DesktopProjectHooks): DesktopProjectHooks {
    readCoreProfileEdit(revision, source, this.t)
    if (!this.current) {
      const saved = this.snapshot()
      if (saved.revision !== revision) throw new Error(this.t(changedProfile))
      this.current = saved
    }
    this.edit(revision, source)
    const draft = this.read()
    const assertCurrent = () => {
      if (this.snapshot().revision !== draft.revision) {
        throw new Error(this.t(changedProfile))
      }
    }
    assertCurrent()
    return {
      ...hooks,
      prepareProject: async (previous, project) => {
        assertCurrent()
        await hooks.prepareProject?.(previous, project)
        const path = join(project, 'cordis.patch.yml')
        writeFileSync(path, draft.draft, { mode: 0o600 })
        loadOverlayPatches('rove', path)
      },
      beforeActivate: async () => {
        assertCurrent()
        await hooks.beforeActivate()
      },
    }
  }
}
