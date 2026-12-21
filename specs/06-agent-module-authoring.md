# Agent module authoring

**Status:** Implemented for Host and Client source, reviewed installation, live-plugin promotion, and updates through one Harness registry. See [Saved plugin packages](14-saved-plugin-packages.md).

## Product loop

1. Describe a workspace capability in the agent sidebar or CLI.
2. The agent reads the module API and writes source that implements the request.
3. Rove parses the source and saves a pending draft without executing or installing it.
4. The user inspects the manifest, capabilities, and source. Updates show current and proposed files side by side.
5. Install and run the reviewed proposal, or dismiss it.
6. Observe the module's view, disable it, or ask the agent to revise its behavior.

The terminal remains available throughout drafting. Template creation remains a shortcut for notes and local system metrics. The no-model preview still creates notes only; it does not synthesize source.

## Agent tools

| Tool | Purpose |
| --- | --- |
| `module_api` | Read the supported plugin API, cleanup patterns, and example code. |
| `module_inspect` | Read installed manifest/source, file digest, runtime status, and current view. |
| `module_run` | Run an installed package; Client packages use Harness approvals. |
| `module_propose` | Validate and save a custom module proposal. |
| `module_drafts` | List pending, applied, dismissed, failed, or unreadable drafts. |
| `module_draft_inspect` | Read a draft, current files, and conflict or failure details before proposing a correction. |

`module_propose` accepts `name`, `description`, `summary`, `source`, `clientSource`, `capabilities`, and `baseDigest`. At least one source half is required. New modules require `baseDigest: null`. Updates require the exact manifest/source digest returned by `module_inspect`. Rove builds the manifest; a proposal cannot claim an application-owned template. Version numbers are preserved for updates and start at `0.1.0` for new modules. Template modules can also declare an optional semantic `icon` ID; the desktop renders it through its local icon vocabulary and safely falls back for unknown IDs.

Each source half is limited to 64 KiB and compile-checked with Harness's `precheckCode`. It is an async function body, using `return` for the Cordis plugin rather than imports or exports. Prechecking never executes the body and does not verify the returned plugin shape, behavior, cleanup, or security. The runner checks the returned plugin at activation. The actual Harness AgentLoop receives validation errors and can correct the proposal in a later model step; the former application-owned eight-round loop is no longer used.

Only the desktop and CLI review interfaces expose draft installation. This is Rove's project-file change workflow. Installed source can run through `module_run`, Enable, or Reload without a separate Host approval, as in Harness. Draft review does not create a runtime capability grant.

## Persistence and review identity

```text
.rove/
  module-drafts/
    draft-<uuid>.json
  module-history/
    <module-name>-<uuid>/
      module.json
      index.js
  modules/
    <module-name>/
      module.json
      index.js
```

Each draft stores a schema version, ID, timestamp, manifest, source, explanation, base file digest, and lifecycle status. Draft creation and status changes use a temporary file plus rename. Invalid drafts appear as unreadable records and do not block healthy drafts. Draft files and their parent directory must not be symlinks.

Inspecting a draft returns a SHA-256 digest of its content, including source, manifest, explanation, and expected base version. Installation requires this exact digest. Editing a draft after inspection invalidates the previous review. Current files are checked again immediately before installation; changing or creating a module after a proposal prevents a stale update from applying.

These checks serialize Rove's own mutations and detect changes to the installed manifest/source. They do not lock out other programs writing to the workspace. Auxiliary files are copied without following symlinks; their contents are not part of the source conflict digest.

## Installation and recovery

An accepted draft writes a staged module directory. Updates copy auxiliary files, preserve the previous complete directory in `module-history`, and replace the installed directory. The registry verifies the installed bytes against the reviewed digest, then evaluates the Host body through Harness's runner and mounts a Cordis Fiber. Views, timers, and tool registrations belong to their Fiber; the registry also persists disabled state.

Draft states are `pending`, `applied`, `dismissed`, and `failed`. Installation is one-shot: applied or dismissed drafts cannot be run again through the draft API. Every proposal, dismissal, installation, and startup failure records a `module/draft` session event. Source and files remain inspectable after failure so the agent can propose a corrected revision. An applied draft records completed file installation; subsequent Client activation failures remain separate runtime diagnostics.

Reload retracts the previous run before evaluating its replacement. Evaluation or activation failure leaves an error state and newly installed files on disk; registered effects unwind through Cordis. Missing services instead leave a valid module waiting. The previous source is retained in history. Activation failure does not roll back code effects. Interrupted file installation is reconciled on reopening through the journal and directory recovery described in [Saved module installation recovery](64-module-installation-recovery.md). A complete recovered replacement stays disabled for review; restored predecessor files leave the draft available for retry. Source conflicts and backups remain inspectable.

Dismissal changes the draft status without modifying installed modules. Pending and dismissed drafts never run on startup. Applied custom modules are discovered as `available` after restarting, just like manually written custom modules. Their saved draft status does not cause automatic execution.

## Desktop and CLI

The desktop lists pending drafts under **Modules**, with a topbar count when the controls are collapsed. New drafts do not open the panel or take keyboard focus. Review opens a native dialog with a change explanation, informational capability descriptions, proposed files, and current files for an update. Conflicts disable the install button; the backend checks again at installation. Native focus containment and Escape support keep source review keyboard-accessible; dismissal returns to its review button. Completed drafts appear in history with the previous-files location when an update created a backup.

CLI commands:

```text
/drafts
/draft review DRAFT_ID
/draft apply DRAFT_ID REVIEW_DIGEST
/draft dismiss DRAFT_ID
```

## Runtime boundary

Custom Host code runs through the complete upstream Harness registry, evaluator, Context facade, and Fiber lifecycle. Client code runs through its original page runner. The cooperative VM is not a security boundary. Dependency declarations do not grant permissions, and there is no runtime grant cache or revocation system. Service providers own operation policies. See [Harness dynamic module runtime](08-harness-runtime.md) and [Agent cancellation](07-agent-cancellation.md).

## Verification

Runtime tests check non-execution before approval, restart behavior, digest invalidation, update conflicts, backups, auxiliary files, rejection, malformed input, symlinks, failed activation, import failure, and correction. A simulated OpenAI-compatible server exercises API discovery, syntax-error feedback, and successful source proposal.

Desktop tests use a local simulated model with real Electron, preload, IPC, Cordis, and the filesystem. They configure the model in the app, generate a custom host-name view, restart with the draft still pending, install it after review, compare and install an update, and dismiss another draft. They validate the integration rather than a live model's generation quality.
