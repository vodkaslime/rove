import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { withRemoteHostInstallation } from './remote-host-install.js'
import { desktopApplicationVersion } from './remote-host-info.js'
import { RemoteHostClient } from './remote-host-client.js'
import { invokeHost } from './native-host-request.js'
import type { reviewDesktopConversationDeletion } from './conversation-deletion-review.js'
import { remoteConversationDeletionRequest, type RemoteConversationDeletionResult } from './remote-plugin-types.js'

/** Delete a confirmed family through the same stopped-Host transaction as local desktop deletion. */
export async function deleteRemoteHostConversation(runtime: string, input: unknown, output: (text: string) => void): Promise<RemoteConversationDeletionResult> {
  const request = remoteConversationDeletionRequest.parse(input)
  return withRemoteHostInstallation(runtime, input, output, async ({ manager, control }) => {
    if (manager.releaseVersion() !== desktopApplicationVersion) throw new Error('Reconnect with the matching remote Host release before deleting conversations.')
    const installed = createRequire(join(control.options.profileDir!, 'package.json'))
    const directory = dirname(installed.resolve('@rove/desktop/host'))
    // Use the installed data readers and their native dependencies, just as
    // candidate startup uses the installed application's recovery entry.
    const { assertConversationDeletionReview } = await import(pathToFileURL(installed.resolve('@rove/runtime/application-data')).href) as typeof import('@rove/runtime/application-data')
    const { deleteConversationHistory } = await import(pathToFileURL(join(directory, 'conversation-deletion.js')).href) as typeof import('./conversation-deletion.js')
    const { readConversationDeletions } = await import(pathToFileURL(join(directory, 'conversation-deletion-record.js')).href) as typeof import('./conversation-deletion-record.js')
    const active = await control.status()
    if (!active || active.info.instanceId !== request.expectedInstanceId) throw new Error('The remote Host process changed. Review the conversation again before deleting it.')
    const client = await RemoteHostClient.connect(active.loginUrl, { signal: AbortSignal.timeout(10000) })
    let reviewed: Awaited<ReturnType<typeof reviewDesktopConversationDeletion>>
    try {
      // The original review checks provider identities, data routes, active
      // Agents and flushed canonical history before returning its revision.
      reviewed = await invokeHost(client, undefined, 'rove:sessions:deletion-review', request.review.sessionId) as typeof reviewed
      assertConversationDeletionReview(request.review, reviewed.review)
    } finally { client.disconnect() }

    output('Stopping the remote Host for conversation deletion…\n')
    let failure: unknown
    try {
      await control.stop()
      await deleteConversationHistory({ dataHome: reviewed.dataHome,
        transactions: join(control.options.home, 'conversation-deletions'), review: request.review })
    } catch (error) { failure = error }

    // Original startup recovers activation and display cleanup before it opens
    // data providers. A committed deletion must not reopen its removed family.
    let deleted = false
    let current: Awaited<ReturnType<typeof control.start>>
    try {
      deleted = (await readConversationDeletions(reviewed.dataHome))?.sessionIds.includes(request.review.sessionId) ?? false
      output('Restarting the remote Host…\n')
      current = await control.start()
    } catch (error) {
      const message = deleted ? 'Conversation history was deleted, but remote Host recovery is incomplete. Reconnect to finish recovery.'
        : 'Conversation deletion and remote Host recovery require attention. Reconnect to retry.'
      throw failure ? new AggregateError([failure, error], message) : new Error(message, { cause: error })
    }
    if (failure && !deleted) throw failure
    return { deleted,
      ...(failure ? { warning: `Conversation deleted. Recovery completed after an interrupted cleanup. ${failure instanceof Error ? failure.message : String(failure)}` } : {}),
      host: { plugins: manager.listPlugins(), running: true, info: current.info, loginUrl: current.loginUrl } }
  })
}
