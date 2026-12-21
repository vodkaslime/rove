import type { MailAccount, MailDraft, MailFolder, MailInfo, MailMessage, MailRequest, MailSearchResult, MailThread } from '../types.js'
type State = {
  snapshot: MailInfo['snapshot']
  folders: MailFolder[]
  threads: MailThread[]
  messages: MailMessage[]
  accountId: string
  selectedThread?: string
  query: string
  folder: string
  cursor?: string
  total?: number
  totalUnit?: 'threads' | 'messages'
  page: number
  pageTokens: (string | undefined)[]
  busy: boolean
  loading: boolean
  error?: string
  notice?: string
}
export class MailController {
  readonly info: MailInfo
  readonly request: MailRequest
  private state: State
  private listeners = new Set<() => void>()
  private stopped = false
  readonly disposers: (() => void)[] = []
  bindView?: (element: HTMLElement) => (() => void) | void
  constructor(info: MailInfo, request: MailRequest) { this.info = info; this.request = request; this.state = { snapshot: info.snapshot, folders: [], threads: [], messages: [], accountId: info.snapshot.accounts[0]?.id ?? '', query: '', folder: '', page: 1, pageTokens: [undefined], busy: false, loading: Boolean(info.snapshot.accounts.length) } }
  getSnapshot = () => this.state
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener) }
  private changed(patch: Partial<State>) { this.state = { ...this.state, ...patch }; for (const listener of this.listeners) listener() }
  reportError(error: unknown) { this.changed({ error: errorText(error) }) }
  dismissNotice() { this.changed({ notice: undefined }) }
  account() { return this.state.snapshot.accounts.find(account => account.id === this.state.accountId) }
  async refresh() { this.changed({ loading: Boolean(this.state.accountId && !this.state.threads.length) }); try { const snapshot = await this.request<MailInfo['snapshot']>('snapshot'); const accountId = snapshot.accounts.some(item => item.id === this.state.accountId) ? this.state.accountId : snapshot.accounts[0]?.id ?? ''; this.changed({ snapshot, accountId, ...(accountId ? {} : { folders: [], threads: [], messages: [], selectedThread: undefined, cursor: undefined, total: undefined, page: 1, pageTokens: [undefined], loading: false }) }); if (accountId) { await this.folders(); await this.search(this.state.query, this.state.folder) } } catch (error) { this.changed({ loading: false, busy: false, error: errorText(error) }) } }
  async folders() { if (!this.state.accountId) return; this.changed({ busy: true, error: undefined }); try { const folders = await this.request<MailFolder[]>('folders', { accountId: this.state.accountId }); this.changed({ folders, busy: false }) } catch (error) { this.changed({ busy: false, error: errorText(error) }) } }
  async search(query = this.state.query, folder = this.state.folder) { if (!this.state.accountId) return; const contextChanged = query !== this.state.query || folder !== this.state.folder; this.changed({ query, folder, cursor: undefined, total: undefined, totalUnit: undefined, page: 1, pageTokens: [undefined], busy: true, loading: contextChanged || !this.state.threads.length, error: undefined, ...(contextChanged ? { threads: [], selectedThread: undefined, messages: [] } : {}) }); try { const result = await this.request<MailSearchResult>('search', { accountId: this.state.accountId, query, ...(folder ? { folder } : {}), limit: 50 }); this.changed({ threads: result.threads, cursor: result.cursor, total: result.total, totalUnit: result.totalUnit, page: 1, pageTokens: [undefined], busy: false, loading: false, selectedThread: undefined, messages: [] }) } catch (error) { this.changed({ busy: false, loading: false, error: errorText(error) }) } }
  async nextPage() { const { accountId, query, folder, cursor, page, pageTokens } = this.state; if (!accountId || !cursor || this.state.busy) return; this.changed({ busy: true, error: undefined }); try { const result = await this.request<MailSearchResult>('search', { accountId, query, ...(folder ? { folder } : {}), cursor, limit: 50 }); const nextTokens = pageTokens.slice(); nextTokens[page] = cursor; this.changed({ threads: result.threads, cursor: result.cursor, total: result.total ?? this.state.total, totalUnit: result.totalUnit ?? this.state.totalUnit, page: page + 1, pageTokens: nextTokens, busy: false, selectedThread: undefined, messages: [] }) } catch (error) { this.changed({ busy: false, error: errorText(error) }) } }
  async previousPage() { const { accountId, query, folder, page, pageTokens } = this.state; if (!accountId || page <= 1 || this.state.busy) return; const cursor = pageTokens[page - 2]; this.changed({ busy: true, error: undefined }); try { const result = await this.request<MailSearchResult>('search', { accountId, query, ...(folder ? { folder } : {}), ...(cursor ? { cursor } : {}), limit: 50 }); this.changed({ threads: result.threads, cursor: result.cursor, total: result.total ?? this.state.total, totalUnit: result.totalUnit ?? this.state.totalUnit, page: page - 1, pageTokens: pageTokens.slice(0, page - 1), busy: false, selectedThread: undefined, messages: [] }) } catch (error) { this.changed({ busy: false, error: errorText(error) }) } }
  async selectAccount(accountId: string) { this.changed({ accountId, folder: '', cursor: undefined, total: undefined, page: 1, pageTokens: [undefined], threads: [], messages: [], selectedThread: undefined, folders: [], loading: true }); await Promise.all([this.folders(), this.search(this.state.query, '')]) }
  async openThread(threadId: string) { this.changed({ selectedThread: threadId, busy: true, error: undefined }); try { const messages = await this.request<MailMessage[]>('readThread', { accountId: this.state.accountId, threadId }); this.changed({ messages, busy: false }) } catch (error) { this.changed({ busy: false, error: errorText(error) }) } }
  async saveAccount(input: unknown) { this.changed({ busy: true, error: undefined }); try { const account = await this.request<MailAccount>('configure', input); this.changed({ snapshot: { ...this.state.snapshot, accounts: [...this.state.snapshot.accounts.filter(item => item.id !== account.id), account] }, accountId: account.id, busy: false, notice: 'Account saved.' }); await this.selectAccount(account.id) } catch (error) { this.changed({ busy: false, error: errorText(error) }); throw error } }
  async beginOAuth(input: unknown) { return this.request<{ state: string; url: string; redirectUri: string; expiresAt: number }>('oauthBegin', input) }
  async oauthProviders() { return this.request<{ gmail: { clientId?: string; source: string }; microsoft: { clientId?: string; source: string } }>('oauthProviders') }
  async completeOAuth(state: string) { this.changed({ busy: true, error: undefined }); try { const account = await this.request<MailAccount>('oauthComplete', { state }); this.changed({ snapshot: { ...this.state.snapshot, accounts: [...this.state.snapshot.accounts.filter(item => item.id !== account.id), account] }, accountId: account.id, busy: false, notice: 'Account connected.' }); await this.selectAccount(account.id); return account } catch (error) { this.changed({ busy: false, error: errorText(error) }); throw error } }
  async cancelOAuth(state: string) { await this.request('oauthCancel', { state }) }
  async patchAccount(input: unknown) { try { await this.request('patch', input); await this.refresh() } catch (error) { this.changed({ error: errorText(error) }) } }
  async removeAccount(accountId: string) { try { await this.request('remove', { accountId }); await this.refresh() } catch (error) { this.changed({ error: errorText(error) }); throw error } }
  async saveDraft(draft: Omit<MailDraft, 'id' | 'updatedAt'> & { id?: string; updatedAt?: string }) {
    const result = await this.request<MailDraft>(draft.id ? 'draftUpdate' : 'draftCreate', { accountId: this.state.accountId, ...draft })
    this.changed({ notice: 'Draft saved.' })
    return result
  }
  async send(draft: Omit<MailDraft, 'id' | 'updatedAt'> & { id?: string; updatedAt?: string }) { this.changed({ busy: true, error: undefined }); try { const result = await this.request<{ sentCopy?: boolean; sentCopyError?: string }>('send', { accountId: this.state.accountId, ...draft }); this.changed({ busy: false, notice: result.sentCopy === false ? `Message sent, but the Sent copy could not be saved.${result.sentCopyError ? ` ${result.sentCopyError}` : ''}` : 'Message sent.' }); await this.search(this.state.query, this.state.folder) } catch (error) { this.changed({ busy: false, error: errorText(error) }) } }
  async archive(threadId: string) { try { await this.request('archive', { accountId: this.state.accountId, threadId }); await this.search(this.state.query, this.state.folder) } catch (error) { this.changed({ error: errorText(error) }) } }
  async markRead(threadId: string, read: boolean) { try { await this.request('markRead', { accountId: this.state.accountId, threadId, read }); await this.openThread(threadId) } catch (error) { this.changed({ error: errorText(error) }) } }
  dispose() { if (this.stopped) return; this.stopped = true; for (const dispose of this.disposers.splice(0)) dispose(); this.listeners.clear() }
}
export function errorText(error: unknown) { return error instanceof Error ? error.message : String(error) }
