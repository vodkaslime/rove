import { join } from 'node:path'
import { realpath } from 'node:fs/promises'
import { z } from 'zod'
import { applicationDataSources, readApplicationDataReceipt } from './application-data-migration.js'
import { dataDigest, dataInventory, dataPath, legacyFamilies } from './application-data-files.js'
import { legacyRevisionSchema, sameLegacyRevision, type LegacyDataRevision } from './application-data-decisions.js'

export interface LegacyDataReviewRow {
  home: string
  workspace: string
  status: 'new' | 'changed' | 'deferred' | 'unchanged' | 'missing' | 'empty' | 'error'
  importedAt?: string
  revision?: LegacyDataRevision
  files?: { history: number; storage: number; attachments: number }
  error?: string
}
export interface ApplicationDataReview {
  home: string
  explicit: boolean
  canContinue: boolean
  sources: LegacyDataReviewRow[]
}

/** Inventory only: reviewing never mounts a provider over a live source. */
export async function reviewApplicationData(options: {
  userData: string; workspaces: readonly string[]; deferred: readonly LegacyDataRevision[]; dataHome?: string
}): Promise<ApplicationDataReview> {
  const home = options.dataHome ?? join(options.userData, 'application-data')
  if (options.dataHome !== undefined) return { home, explicit: true, canContinue: false, sources: [] }
  const receipt = await readApplicationDataReceipt(home)
  const sources: LegacyDataReviewRow[] = []
  for (const source of await applicationDataSources(home, [...options.workspaces, ...options.deferred.map(row => row.workspace)])) {
    const previous = receipt?.sources.find(row => row.home === source.home)
    const row: LegacyDataReviewRow = { ...source, status: 'missing', importedAt: previous?.importedAt }
    try {
      const info = await dataPath(source.home)
      if (info) {
        if (!info.isDirectory()) throw new Error(`Legacy application data path is not a directory: ${source.home}`)
        row.home = await realpath(source.home)
        if (previous && previous.workspace !== row.workspace) throw new Error('This legacy home has a different recorded project owner')
        const inventory = await dataInventory(row.home, legacyFamilies)
        row.revision = { home: row.home, workspace: row.workspace, digest: dataDigest(inventory) }
        const names = Object.keys(inventory)
        row.files = { history: names.filter(name => name.startsWith('history/')).length,
          storage: names.filter(name => name.startsWith('storage/')).length,
          attachments: names.filter(name => name.startsWith('attachments/')).length }
        row.status = previous?.digest === row.revision.digest ? 'unchanged'
          : options.deferred.some(value => sameLegacyRevision(value, row.revision!)) ? 'deferred'
          : previous || options.deferred.some(value => value.home === row.home) ? 'changed' : names.length ? 'new' : 'empty'
      }
    } catch (error) { row.status = 'error'; row.error = error instanceof Error ? error.message : String(error) }
    sources.push(row)
  }
  return { home, explicit: false, canContinue: Boolean((await dataPath(home))?.isDirectory()), sources }
}

/** Validate native IPC decisions against the currently discoverable, readable sources. */
export function reviewedLegacyRevisions(input: unknown, review: ApplicationDataReview): LegacyDataRevision[] {
  const revisions = z.array(legacyRevisionSchema).min(1).parse(input)
  if (review.explicit) throw new Error('Explicit application data homes do not import legacy projects')
  if (new Set(revisions.map(row => row.home)).size !== revisions.length) throw new Error('Duplicate reviewed source')
  for (const revision of revisions) {
    if (!review.sources.some(row => row.status !== 'error' && row.revision && sameLegacyRevision(row.revision, revision))) {
      throw new Error(`Legacy data changed after review: ${revision.home}. Refresh the data review before continuing.`)
    }
  }
  return revisions
}
