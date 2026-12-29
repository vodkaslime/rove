import type { Translate, MessageKey } from '@rove/runtime/i18n'
import type { RoveModule, DynamicPlugin, ModuleDraftInfo } from '@rove/runtime'

type ModuleState = NonNullable<RoveModule['status']> | NonNullable<DynamicPlugin['latestRun']>['status'] | ModuleDraftInfo['status']

/** Only application-defined state values are localized; identifiers remain stable. */
const labels = {
  available: 'Available', opening: 'Opening', saved: 'Saved', unknown: 'Unknown', active: 'Running', running: 'Running', starting: 'Starting', waiting: 'Waiting for services',
  'awaiting-approval': 'Awaiting approval', enabled: 'Enabled', disabled: 'Disabled',
  ready: 'Ready', stopped: 'Stopped', stopping: 'Stopping…', completed: 'Completed', exited: 'Exited', interrupted: 'Interrupted',
  failed: 'Failed', error: 'Error', cancelled: 'Cancelled', cancelling: 'Cancelling…',
  pending: 'Pending', applied: 'Applied', invalid: 'Invalid', dismissed: 'Dismissed',
  unavailable: 'Unavailable', idle: 'Ready', ended: 'Completed', defined: 'Defined',
  manual: 'Starts manually.', changed: 'Needs review', connected: 'Connected',
  connecting: 'Connecting…', disconnected: 'Disconnected', paused: 'Needs review',
  'starting-host': 'Starting workspace', 'client-pending': 'Waiting for extension', rejected: 'Rejected', absent: 'Not provided',
} as const satisfies Record<ModuleState, MessageKey> & Record<string, MessageKey>
export function statusLabel(t: Translate, value: string | undefined): string {
  return value && value in labels ? t(labels[value as keyof typeof labels]) : value ?? ''
}

/** Present known retained recovery records without rewriting saved data or diagnostics. */
export function moduleRecoveryLabel(t: Translate, message: string): string {
  const known = [
    'Recovered saved files after an interrupted installation. The module is stopped; review its source and enable it when ready.',
    'The interrupted installation did not replace your files. Review the draft again to install it.',
    'Files changed during an interrupted installation. Existing files and backups were preserved; inspect them before proposing another update.',
  ] as const satisfies readonly MessageKey[]
  const key = known.find(key => message === key || message.startsWith(key + ' '))
  return key ? t(key) + message.slice(key.length) : message
}

/** Display process metadata without storing translated text in the retained layout. */
export function terminalStatusLabel(t: Translate, status: import('../../electron/workspace-model.js').TerminalStatus) {
  if (status.exit) return status.exit.signal === undefined
    ? t('Exited · code {code}', { code: status.exit.code })
    : t('Exited · code {code} · signal {signal}', { code: status.exit.code, signal: status.exit.signal })
  const labels = ['Starting shell…', 'Connecting to shell…', 'Shell ready', 'Shell exited', 'Shell unavailable'] as const
  const known = labels.find(label => label === status.label)
  return known ? t(known) : t('Shell unavailable')
}
