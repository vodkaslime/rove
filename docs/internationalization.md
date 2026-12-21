# Languages and translation

Select **Settings → General → Language → English / 中文**. The original Harness
Settings service stores `locale.preference`; changing it updates the mounted UI.
Shell processes, conversation drafts, attachments and module state keep their
existing owners. No model request is needed. Without an explicit preference,
the original locale service detects the browser language and falls back to English.

Local desktop windows share the application Settings document. A remote workspace
uses its remote Host's preference. Windows/Linux hide the native menu bar while
retaining its accelerators; macOS keeps its system-wide menu. Native menu labels
follow the focused workspace and
retain that language when the application loses focus. Before a remote Client has
connected and published its dictionaries, the startup page uses the local native
language. A renderer reload retains that window's last published presentation.
Native callbacks keep their last valid snapshot during shutdown; they never read
a disposed Settings service.
Native workspace dialogs and package-manager presentation bind to the initiating
workspace, including requests that finish after another window receives focus.
Recovery notices translate their known application-owned summaries at display
time; saved recovery records, source text and diagnostic details remain intact.

The interactive CLI accepts `/language en` and `/language zh`. `/language` shows
the preference. `rove --help` reads the same CLI Settings path without starting an
Agent. Without a saved preference, the CLI checks `LC_ALL`, `LC_MESSAGES`, then
`LANG`. CLI and desktop share a preference only when configured to use the same
Settings document. Commands, environment variables, JSON fields, SDK/ACP output,
code, logs, filenames and user content retain their original spelling.

## Application copy

Rove contributes `rove` and `rove.desktop` dictionaries to the original Harness
locale registry. It does not install a second translation runtime or preference
store. Original Harness components retain their existing namespaces.

Add application-owned copy to both `packages/runtime/src/i18n/en.ts` and `zh.ts`.
English phrases are stable keys; use complete sentences with named placeholders.
Do not assemble plural sentences from an English `s` suffix. Format dates and
numbers with the active locale. Keep protocol status values stable and translate
their presentation. User-entered names and module output are data, not keys.

Rove slot roots use `withLocale` once at registration and `useI18n` inside React.
`Translate` checks keys and placeholder names. Wrapping a component during render
would change its identity and discard state. Components in independently built
Client packages must use their own registration wrapper; do not rely on sharing
a React context object across bundles. Never key mounted views by language.

Run `pnpm verify:i18n`, the application typechecks and the relevant behavior tests.
The verifier checks English/Chinese key and placeholder parity, typed vocabulary
usage across owned native/CLI/Client source, JSX text and accessible attributes,
including conditional expressions, and language-independent CSS selectors.
It does not prove dynamic status, native dialog, error, layout or lifecycle coverage;
those require tests and visual inspection. See `specs/195-internationalization.md`
for the full acceptance checklist and current implementation status.

## Module dictionaries

An ordinary Client plugin can register its own namespace. Use the original
`locale` dependency, `ctx.effect` lifetime and slot `locale` property:

```js
return {
  inject: ['locale', 'slots'],
  apply(ctx) {
    const namespace = 'example.tools';
    ctx.effect(() => ctx.locale.register(namespace, {
      en: { title: 'My tool', increment: 'Increment' },
      zh: { title: '我的工具', increment: '增加' },
    }));
    const t = ctx.locale.bind(namespace);
    function View({ t }) {
      const [count, setCount] = React.useState(0);
      return React.createElement('button', { onClick: () => setCount(count + 1) },
        t('increment') + ': ' + count);
    }
    ctx.slots.inject('rove.workspace', () => ctx.slots.register({
      name: 'rove.workspace', id: 'example-tools', locale: namespace,
      label: () => t('title'),
    }, View));
  },
};
```

For a packaged TypeScript plugin, augment `LocaleNamespaceMap` and consume
`PropsLocale<typeof namespace>`. The SDK counter template demonstrates this,
including a user-renamable heading that keeps the user's text when language changes.
Host-only cards publish literal module-owned content; use a localized Client view
for reactive translated presentation. Do not translate user source automatically.

## Language packs

A Client plugin can add a language and partial translations:

```js
return {
  inject: ['locale'],
  apply(ctx) {
    ctx.effect(() => ctx.locale.addLanguage({
      id: 'fr', label: 'Français', fallback: 'en',
    }));
    ctx.effect(() => ctx.locale.register('rove', 'fr', {
      Modules: 'Modules',
      'Check for Updates…': 'Rechercher des mises à jour…',
    }));
  },
};
```

Register translations for each namespace a pack covers, including original
Harness namespaces when needed. Missing keys use the registry's fallback chain.
Withdrawal disposes contributions through Cordis and resolves an available
fallback without clearing the user's stored preference. Reinstalling the pack
reactivates that preference. Native presentation is published by the authorized
workspace Client; a pack does not gain access to native Settings or execution.

Source i18n work does not replace frozen desktop runtime or release archives.
A packaged release needs fresh qualification against the same acceptance criteria.
The source checks include real Electron shutdown and renderer recovery, independent
local and remote language ownership, and the original native package manager. The
package-manager ownership test replaces its SSH transport with a deterministic
fixture; it is not an SSH deployment or operating-system installer qualification.
