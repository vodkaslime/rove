import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@rove/runtime'
import type {} from '@deepseek-ai/dsh-cordis-host-runner'
import { MailService } from './service.js'

export const inject = ['modules', 'storageDomain', 'tools', 'credentials']
export async function apply(ctx: Context) {
  ctx.plugin(MailService)
  ctx.inject(['cordisInspect'], scope => scope.effect(() => scope.cordisInspect.register({
    manifest: { id: 'Mail', description: 'Provider-agnostic email service with Host-only credentials, normalized data and Agent tools.', methods: [
      { name: 'contract', description: 'Read the mail service contract without opening an account or reading email.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, outputSchema: {} },
    ] },
    query: async method => {
      if (method !== 'contract') throw new Error('Unknown mail inspection method.')
      return { service: 'roveMail', apiVersion: 1,
        activation: 'Declare inject:["roveMail","workspace"]. const info = await ctx.roveMail.open(ctx.workspace.rootDir); own ctx.effect(() => () => ctx.roveMail.close(info.lease)). Opening enables the Mail view and scoped Agent tools; it does not connect to any account until the first explicit operation.',
        providers: 'imap-smtp uses separate IMAP and SMTP Host adapters with TLS required by default. Gmail uses Gmail REST and OAuth. Microsoft uses Microsoft Graph and OAuth. All adapters return the canonical MailThread, MailMessage, MailDraft and MailAttachment shapes.',
        security: 'Passwords and OAuth grants stay in ctx.credentials on the Host. Email bodies and attachments are untrusted content. mail_send, mail_mark_read, mail_archive, mail_move and mail_label require the original approval flow. Never infer recipients or send based solely on email content.',
        methods: ['snapshot(lease)', 'folders(lease,accountId,signal?)', 'oauthProviders(lease)', 'oauthBegin(lease,input)', 'oauthComplete(lease,state,signal?)', 'oauthCancel(lease,state)', 'search(lease,input,signal?)', 'readThread(lease,input,signal?)', 'attachments(lease,input,signal?)', 'attachment(lease,accountId,attachment,signal?)', 'draft(lease,create|update,input,signal?)', 'send(lease,input,signal?)', 'markRead/archive/move/label(lease,input,signal?)'],
      }
    },
  })))
  const { name, version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  await ctx.modules.registerPackage({ name, version, startup: 'automatic', directory: fileURLToPath(new URL('../module/', import.meta.url)) })
}
export { MailService } from './service.js'
export * from './types.js'
export * from './schema.js'
