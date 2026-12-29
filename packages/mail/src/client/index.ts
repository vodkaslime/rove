import React, { useSyncExternalStore } from 'react'
import { Service, type Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import type {} from '@rove/runtime/search'
import { snapshotSearch } from '@rove/runtime/search'
import type { MailInfo, MailRequest } from '../types.js'
import { MailController } from './controller.js'
import { MailView } from './view.js'
import css from './mail.css?inline'
import overrides from './mail-overrides.css?inline'

declare module '@deepseek-ai/cordis' { interface Context { roveMailUi: MailPresentation } }
export const inject = ['locale', 'theme', 'roveSearch']
export function apply(ctx: Context) { ctx.plugin(MailPresentation) }

export class MailPresentation extends Service {
  static inject = ['locale', 'theme', 'roveSearch']
  private readonly controllers = new Map<string, MailController>()
  constructor(ctx: Context) { super(ctx, 'roveMailUi') }
  get(root: string) { return this.controllers.get(root) }
  readonly View = MailView
  create(info: MailInfo, request: MailRequest) {
    const controller = new MailController(info, request, this.ctx.locale.bind('rove')), search = this.ctx.roveSearch
    this.controllers.set(info.root, controller)
    const style = document.createElement('style'); style.dataset.roveMail = info.viewId; style.textContent = css + overrides; document.head.append(style); controller.disposers.push(() => style.remove())
    controller.bindView = element => search.bindView({ id: info.viewId, workspaceRoot: info.root, element, label: () => 'Mail', providerIds: [info.viewId] })
    controller.disposers.push(search.register({ id: info.viewId, moduleId: 'package:@rove/mail', viewIds: [info.viewId], workspaceRoot: info.root, label: () => 'Mail', search: snapshotSearch(({ query }) => {
      const value = query.toLocaleLowerCase(), items = controller.getSnapshot().threads.filter(thread => [thread.subject, thread.snippet, ...thread.participants.map(item => item.address)].join('\n').toLocaleLowerCase().includes(value)).map(thread => ({ id: thread.id, title: thread.subject, excerpt: thread.snippet, location: 'Mail', reveal: () => controller.openThread(thread.id) }))
      return { items }
    }) }))
    controller.disposers.push(() => { if (this.controllers.get(info.root) === controller) this.controllers.delete(info.root); controller.dispose() })
    return controller
  }
}
export { MailController } from './controller.js'
