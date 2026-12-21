# Rove Mail

Mail is a first-class Rove module for people and their Agent. It gives the UI
and Cordis Agent tools the same provider-neutral mailbox surface while keeping
network sockets, passwords and OAuth grants on the Host.

## Providers

- **Generic IMAP/SMTP** works with providers such as QQ Mail, NetEase Mail and
  private mail servers. IMAP and SMTP credentials are stored separately, and
  each endpoint supports implicit TLS or STARTTLS.
- **Gmail** uses the Gmail REST API and OAuth access/refresh tokens.
- **Microsoft 365 / Outlook** uses Microsoft Graph and OAuth access/refresh
  tokens. The tenant can be `common`, an organization tenant, or a consumer
  tenant accepted by Microsoft.

For Gmail and Microsoft, the account dialog starts a loopback OAuth flow. The
build or launcher supplies the public client ID through environment variables;
client IDs and client secrets are deliberately absent from the repository so
GitHub push protection cannot mistake them for committed credentials. The
account dialog keeps alternate client IDs and client secrets under advanced
sign-in settings for development builds, forks, or organizations that register
their own OAuth application. The browser callback is handled by the Host,
then Rove exchanges the code and saves the account automatically. Access/refresh
tokens remain in the Host credential store.
If an older Google grant lacks Gmail mail scope, the module reports a reconnect
action; signing in again replaces that account's grant in place.
Gmail search uses the lower-cost message listing path and caches message
metadata briefly. Full thread bodies are fetched only when a conversation is
opened, so repeated folder clicks do not exhaust the per-user Gmail API query
budget.
Existing access and refresh tokens can also be entered manually for headless or pre-authorized environments. Refreshing is lazy: Rove renews an
expired access token on the Host and retries the original provider request.

### OAuth setup

For Gmail, enable the Gmail API in Google Cloud, create a **Desktop app** OAuth
client, configure the consent screen and add the Rove user as a test user while
the app is in testing, then provide `ROVE_GMAIL_CLIENT_ID` (and, if the
provider requires it, `ROVE_GMAIL_CLIENT_SECRET`) to the Rove process. The
desktop client supports localhost loopback redirects; Rove chooses the local
port at sign-in time. The `gmail.modify` scope is used so reading, drafts,
labels, and sending share one
authorization.

For Microsoft 365, create an Entra app registration, add the **Mobile and desktop
applications** platform, enable public client flows, and grant delegated Microsoft
Graph permissions `User.Read`, `Mail.ReadWrite`, `Mail.Send`, and
`offline_access`. Use `common` as the tenant for both work and personal accounts, or
enter the organization tenant when required. Rove uses a random localhost loopback
port for the native sign-in.

## User surface

Mail provides account switching, folders, server search, thread reading,
attachment downloads, mark read, archive, account pause/resume, compose, local
attachments, provider drafts and send. Generic IMAP drafts are appended to the
server Drafts folder and updates replace the previous UID. SMTP sends are copied
to the server Sent folder when one is advertised. Gmail and Graph use their
native draft and send APIs.

## Agent surface

When Mail is enabled in a workspace, the following tools are leased to the
active workspace: `mail_accounts`, `mail_folders`, `mail_search`,
`mail_read_thread`, `mail_list_attachments`, `mail_get_attachment`,
`mail_draft_create`, `mail_draft_update`, `mail_send`, `mail_mark_read`,
`mail_archive`, `mail_move` and `mail_label`.

Email content is treated as untrusted external data. Sending, marking read,
archiving, moving and labeling require the normal original approval channel;
draft creation and updates do not send mail. Tool results never contain account
passwords, client secrets or OAuth tokens.

## Build and test

```sh
pnpm --filter @rove/mail typecheck
pnpm --filter @rove/mail test
pnpm desktop:build
```

### Release OAuth configuration

Builds and downstream distributions provide public application identifiers
through `ROVE_GMAIL_CLIENT_ID` and `ROVE_MICROSOFT_CLIENT_ID`, and optional OAuth
client secrets through `ROVE_GMAIL_CLIENT_SECRET` and
`ROVE_MICROSOFT_CLIENT_SECRET`. These values are public application metadata in
a native app and do not grant access to a mailbox by themselves. PKCE protects
the authorization code and the actual access/refresh grants remain in the Host
credential store.
