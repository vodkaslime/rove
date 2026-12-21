import { isAbsolute, join } from 'node:path'
import { migrateApplicationData } from './application-data-migration.js'
import type { LegacyDataRevision } from './application-data-decisions.js'
import { recoverConversationDeletions } from './conversation-deletion.js'

/** Prepare stopped desktop providers before starting or checking a Host. Native settings stay in userData. */
export async function prepareDesktopApplicationData(options: {
  userData: string
  workspace: string
  recent: readonly string[]
  /** An explicit deployment home selects existing data without importing project homes. */
  dataHome?: string
  reconcile?: readonly LegacyDataRevision[]
  deferred?: readonly LegacyDataRevision[]
  /** Recover the original transaction journal without retrying a failed legacy import. */
  existingOnly?: boolean
}) {
  if (options.dataHome !== undefined) {
    if (!isAbsolute(options.dataHome) || options.dataHome.includes('\0')) throw new Error('Application data home must be an absolute directory path')
    await recoverConversationDeletions(options.dataHome, join(options.userData, 'conversation-deletions'))
    return { home: options.dataHome, changed: false }
  }
  const home = join(options.userData, 'application-data')
  await recoverConversationDeletions(home, join(options.userData, 'conversation-deletions'))
  const result = await migrateApplicationData({
    dataHome: home,
    workspace: options.workspace,
    transactions: join(options.userData, 'data-migrations'),
    sources: options.existingOnly ? [] : [...new Set([options.workspace, ...options.recent,
      ...(options.reconcile ?? []).map(row => row.workspace), ...(options.deferred ?? []).map(row => row.workspace)])]
      .map(workspace => ({ workspace, home: join(workspace, '.rove') })),
    includeImportedSources: !options.existingOnly,
    reconcile: options.reconcile, deferred: options.deferred,
  })
  return { home, ...result }
}
