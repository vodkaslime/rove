# Internationalization

Status: implemented and source-verified on December 9, 2026. Packaged releases
require separate qualification; the evidence and boundaries are recorded below.

## Product contract

Rove supports complete English and Simplified Chinese presentation through the
original Harness locale service. Switching language updates the mounted UI
without restarting shells, clearing drafts, closing modules or sending a model
request. The original Settings preference survives restart and follows its
existing scope. Without an explicit preference, retain original language
detection and English fallback. Language packs can add locales and dictionaries
through the original registry, including fallback and withdrawal behavior.

Source identifiers, protocol values, module IDs, commands, code, logs, model
responses, user-entered names and documentation are not automatically translated.
Application-owned labels, descriptions, notices, accessibility names, help and
actionable errors are translated. Raw external errors remain inspectable as
diagnostic details. A language change must never change execution behavior.

## Coverage

- Startup, errors and recovery; the main workspace, navigation and pane controls.
- The Agent companion, conversation management, model profiles, approvals and
  terminal attachments; original Harness surfaces retain their own dictionaries.
- Modules: collection, creation, settings, source review, draft/save/import/export,
  startup policy, versions, status, failures and independent disablement.
- Terminal preferences, search, history, command/context controls and status.
- Files, downloads, diagnostics, application data, local/remote folder selection,
  connection management and SSH interaction.
- Electron menus, native pickers, confirmations, update prompts and package
  management, including windows opened after a language change.
- CLI-owned interactive help and messages use the same application vocabulary
  where applicable; scripting formats and protocol output remain stable.
- Plugin-author guidance and translated template presentation. User-authored
  module content stays under that module's own locale namespace.

## Implementation rules

Use the original locale plugin, Settings service, language selector and registry.
Rove contributes dictionaries and presentation bindings to those owners. Do not
introduce a second translation engine, preference store, automatic DOM text
replacement or a new localization framework. Preserve the native conversation
selection ordering previously enforced by locale readiness.

Keep dictionary keys and named placeholders typed and checked. Use locale-aware
number/date formatting where the interface formats values. Plural copy must
remain correct in both shipped languages. Language packs use the same namespace
and fallback contracts as ordinary Harness modules.

Replace language-dependent DOM selectors with structural or stable identifiers.
Translate accessible names together with visible labels. Keep CSS independent
of translated text. Review Chinese and English at narrow sizes and zoomed
presentation; translated text must not clip controls or widen the workbench.

## Acceptance

1. The original Language row offers English and Chinese, changes the live UI,
   persists through cold restart, and responds to original Settings updates.
2. Native and renderer language agree across normal/terminal-only startup,
   independent windows, remote workspaces, package management and recovery.
3. Every Rove-owned surface in the coverage list has complete dictionaries,
   including accessibility text, parameterized statuses and error presentation.
4. A language-pack module adds a selectable language, uses fallback for missing
   keys, updates live consumers, and withdraws through its original Cordis owner.
5. Switching language retains live shell identity, module state, conversation
   drafts and attachments, and generates no model requests.
6. Existing behavior checks continue to pass. Focus, menus, attachment capture,
   Settings navigation and source actions work after language changes.
7. Actual English/Chinese screenshots are inspected; dictionary/placeholder
   completeness and untranslated-copy audits cover all owned surfaces.
8. Contributor and user documentation explain language selection, ownership,
   translation keys and language-pack authoring, and stay written in English.

Frozen release inputs and `.desktop-build/runtime` are not rebuilt as part of
source implementation. A future packaged release needs its own qualification.

## Source verification, December 9, 2026

The implementation uses the original Host/Client locale plugins, Settings row,
registry and formatter. It contributes application dictionaries and presentation
bindings. No translation framework, model invocation or parallel preference
store was added.

| Acceptance | Verification |
| --- | --- |
| 1 | `i18n-desktop.spec.ts` changes the original selector, checks the persisted document and cold restart; `i18n-remote-desktop.spec.ts` also applies an atomic external Settings update. |
| 2 | Two local windows, an independently configured remote Host, terminal-only startup, real native menu/picker/confirmation handlers, and the original native package-manager window are exercised. |
| 3 | 1,174 English/Chinese keys have matching named placeholders. The recursive audit checks 138 owned source files, conditional JSX copy, accessible attributes and language-independent CSS selectors. Module/run/draft state mappings are checked against their actual TypeScript unions. |
| 4 | An ordinary Cordis plugin installs a partial French pack with Chinese fallback, withdraws it and restores it while retaining the stored preference. |
| 5 | Tests retain shell IDs, counter state, conversation drafts, uploaded files, terminal captures and YAML/version drafts. Locale scenarios assert zero model requests. |
| 6 | Module-library behavior, provider withdrawal, terminal-only/full composition restoration, attachment scenarios, core-profile rollback, package progress and disposal regressions are exercised. CLI and standalone SDK creation/upgrade/build checks also passed. |
| 7 | English/Chinese Settings and Modules were inspected at normal/narrow sizes and 125% native zoom. Remote recovery, retained module recovery, renderer recovery and native package management were also inspected. |
| 8 | `docs/internationalization.md`, contribution guidance, the SDK counter template, module-authoring guidance and upstream adaptation notes document ownership and authoring. |

The reported main-process crash was reproduced by disposing the Cordis Settings
service before a native menu callback. `locale-lifecycle.test.ts` verifies the
committed snapshot remains readable afterward. The desktop recovery test kills
the isolated renderer twice, verifies shell/draft retention, and exits the actual
Electron application while checking for uncaught native errors.

The final combined desktop selection passed all 10 cases in 1.7 minutes. Eight
native unit regressions passed. Desktop build/typechecks and the i18n, Harness,
Slot, runtime API and shell-integration verifiers passed. Local evidence is under
`.artifacts/i18n/complete-results` and `.artifacts/i18n/complete-desktop.log`;
earlier attempt logs are retained and must not be mistaken for this final result.

Native package-manager ownership is exercised through the real main process,
IPC authorization, preload and original renderer. Its SSH transport boundary is
a deterministic fixture. Native dialog tests inspect the actual handler options
and cancel potentially destructive actions. They do not qualify SSH deployment,
an operating-system installer, or every historical desktop scenario.

Diagnostic output, user source, user/module-provided titles and model content
remain literal. Known application recovery summaries translate when displayed;
the persisted English recovery records and their diagnostic suffixes are not
rewritten. A remote window's first pre-connection page uses the local language
until its Host's Client publishes the original resolved dictionaries. Subsequent
renderer reloads retain that window's last published presentation.

Reproduce source locale coverage with:

```sh
pnpm desktop:build
pnpm --filter @rove/desktop typecheck
pnpm verify:i18n
pnpm verify:harness
pnpm verify:slots
pnpm exec playwright test --config tests/desktop.config.ts tests/i18n-desktop.spec.ts tests/i18n-remote-desktop.spec.ts tests/i18n-manager-desktop.spec.ts tests/i18n-recovery-desktop.spec.ts tests/module-library-desktop.spec.ts tests/terminal-startup-desktop.spec.ts
```
