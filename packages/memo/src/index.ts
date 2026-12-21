import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@rove/runtime'
import type {} from '@deepseek-ai/dsh-cordis-host-runner'
import { MemoService } from './service.js'

export const inject = ['modules', 'storageDomain', 'tools', 'attachments']
/** Ship a normal installed module; no personal store or Agent tools open at boot. */
export async function apply(ctx: Context) {
  ctx.plugin(MemoService)
  ctx.inject(['cordisInspect'], scope => scope.effect(() => scope.cordisInspect.register({
    manifest: { id: 'Memos', description: 'Personal memo service, lifecycle, data and Agent tool contract.', methods: [
      { name: 'contract', description: 'Read the memo service API without opening the library or reading personal content.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, outputSchema: {} },
    ] },
    query: async method => {
      if (method !== 'contract') throw new Error('Unknown memo inspection method.')
      return { service: 'roveMemos', apiVersion: 2, scope: 'Personal library in the application profile, shared between folders and conversations.',
        activation: 'Declare inject:["roveMemos","workspace"]. const info = await ctx.roveMemos.open(ctx.workspace.rootDir); own ctx.effect(() => () => ctx.roveMemos.close(info.lease)). Opening grants this workspace access and contributes Agent tools. Do not enable another disabled module implicitly.',
        read: 'snapshot(lease) returns {generation,revision,items,now}. watch(lease,generation,revision) waits up to 25 seconds for a newer snapshot. Reads include deleted records; filter deletedAt for ordinary content.',
        write: 'mutate(lease,operation,input,signal?) returns the durably saved Memo. create takes {id:UUID,fields}; update takes {id,revision,fields}; patch takes {id,revision,patch} and preserves omitted fields; delete/restore/archive/unarchive/dismiss take {id,revision}; snooze takes {id,revision,until:ISO8601}. export(lease,ids?) returns a ZIP file reference; import(lease,{file,mediaType:"application/zip"}) validates the backup and preserves existing records. Conflict errors have code:conflict and current:Memo. Never blindly retry stale revisions.',
        fields: '{text:string (<=20000),format:plain|markdown,title:string,color:default|sand|rose|sage|sky|lilac,pinned:boolean,labels:string[],attachments:{file:{attachmentId,name,bytes},mediaType}[],source:{kind:terminal|editor|media,root,title,capturedAt,excerpt,terminalId?,tabId?,editorId?,documentId?,path?,mediaId?,start?,end?}|null,date:YYYY-MM-DD|null,at:ISO8601-with-offset|null,timeZone:IANA-zone,remindAt:ISO8601-with-offset|null,repeat:daily|weekly|monthly|yearly|null,repeatAnchor:ISO8601|null}. Writing, title or media must be nonempty. Rich metadata defaults preserve legacy records. Attachments use the original provider, 32 MiB each and at most 20 per memo; export/import also limit expanded bundles to 32 MiB. at must be on date in timeZone. Recurrence uses local calendar time and its initial anchor.',
        record: 'Memo = fields + {id,revision,createdAt,updatedAt,deletedAt,archivedAt,notifiedFor}. Creation IDs support exact retries. Restore retains writing and clears the reminder. Closing a lease preserves data.',
        tools: ['memo_list', 'memo_read', 'memo_create', 'memo_update', 'memo_delete', 'memo_restore', 'memo_archive', 'memo_unarchive', 'memo_dismiss', 'memo_snooze', 'memo_export', 'memo_import'],
        reminders: 'Require an active module and running app. Due reminders remain until dismissed or snoozed; dismiss advances recurrence and archive pauses delivery; no OS wake alarm or background model run.',
      }
    },
  })))
  const { name, version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  await ctx.modules.registerPackage({ name, version, startup: 'automatic', directory: fileURLToPath(new URL('../module/', import.meta.url)) })
}
