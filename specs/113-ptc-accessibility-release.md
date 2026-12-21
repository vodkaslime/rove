# Versioned PTC and terminal accessibility release

**Status:** Qualified locally on Linux x64. Application and SDK upgrades from `0.1.0-alpha.5` to `0.1.0-alpha.6` pass, including actual AppImage replacement/relaunch with default and custom native directories. The corrected `alpha.6` runtime is the prepared default. Predecessors remain retained; public distribution and the full [product completion plan](09-product-completion.md) remain open.

## User outcome

Existing installations gain [PTC mode](112-programmatic-tool-calling.md) and [terminal accessibility](111-terminal-accessibility.md) through the ordinary versioned upgrade. Existing conversations retain their presets; new conversations can select PTC mode. Existing terminal preferences remain intact, screen reader support defaults to disabled, and the new option and keyboard navigation work after upgrading.

Saved and installed modules, exact plugin archives, model routes, canonical history, copied presets, terminal layouts/output and unsent attachments remain usable. Restoring a conversation does not submit another model request. An incompatible candidate leaves the predecessor usable; a repaired candidate can be installed and its plugins remain removable. The exact standalone SDK upgrades a separate edited author-workspace copy while retaining custom source and dependencies.

Application packages and SDK advance together. Harness's original installer and updater retain candidate checks, dependency installation, failure recovery, executable replacement and relaunch. The version advance avoids same-version package reuse. Plugin execution, permissions and lifecycle retain their original owners.

## Linux terminal directory correction

The original Linux scope starts its bootstrap in the Host directory, then changes directory and execs the requested shell under the same PID. Rove previously observed the bootstrap directory before this transition. A quick checkpoint or restart could save that directory and later open the shell in the installed profile instead of the user's working directory. Rendered-artifact review exposed this despite the initial candidate's passing scripted upgrade checks.

Rove now withholds directory observations while the kernel launch environment contains Harness's original `DSH_SUBPROCESS_RUNNER` selector. Deleting the variable in the bootstrap's JavaScript environment does not remove it from the kernel's original launch environment; exec replaces that environment. After target startup, observation uses the existing held process descriptor without rereading the environment. Environment contents are neither returned nor persisted. Original subprocess allocation, bootstrap execution, process containment and cleanup are unchanged.

A deterministic real-process regression fails before this correction and passes afterward, including observation across exec and refusal after exit. Three real original-provider launches reproduce the earlier Host-directory observation; three corrected launches expose only the requested directory. The original-provider regression now rejects any bootstrap directory rather than merely waiting for the correct directory eventually. Existing saved paths remain user state; the correction prevents new bootstrap observations without guessing which earlier paths were intentional.

## Qualification

| Surface | Evidence |
| --- | --- |
| Runtime and services | Eleven distinct cases pass across focused runs: six original PTC cases, four directory cases and one terminal-preference case. |
| Source desktop | Four corrected Electron scenarios pass: PTC creation/revision/save/replay, keyboard navigation, screen reader preference and directory restoration/recovery. |
| Independent installation | Two corrected scenarios pass: complete versioned release/recovery and independent saved-directory restoration. |
| Packaged application | Four corrected scenarios pass across focused runs: default/custom actual AppImage replacement and automatic relaunch, damaged-download/emitted-installer recovery, and the complete versioned release/recovery journey. |
| SDK | The exact 106-package, 127-template-file archive passes independent creation, an actual `alpha.5` author upgrade, custom-source/dependency retention, relocation, compilation and export. The directory correction does not change that archive; its source comparison still passes. |
| Builds and imports | Production build, desktop typecheck, changed-test compilation and API/import/shell gates pass. Both retained independently built upstream trees reproduce 5,021 import records; 5,020 are unchanged and the generated plugin-build version change is reviewed. No new upstream compilation is claimed. |
| Artifacts | All 232 normalized manifests, 5,460 other package files and 255 seed files match. All 803 portable files and modes match the unpacked application. Both archive checksums pass. All 821 promoted entries match the corrected candidate. |

The shared release-capability journey checks a retained font size of 19, enabling screen reader support, accessible terminal names, keyboard return to the pane tab, real shell working-directory output, PTC file writing and module creation, stop/removal, page reload, preference retention and return to the original conversation. The original development PTC journey also covers Client approval, interactive Host calls, revision and source saving.

Initial failure evidence remains available. The first release helper used an eight-letter plugin prefix where upstream requires three to six; it now uses a valid prefix and retains each PTC result before asserting success. The first deterministic exec fixture exited on nonblocking stdin before observation; its target now remains alive under the same PID for explicit observation and termination. The final default-profile AppImage fixture initially accepted command echo before its PID file existed; it now waits for the actual file and a standalone printed output line, and the complete retry passes. The initial green upgrade snapshots remain separate from the corrected qualification.

Final reports, screenshots and source hashes are under `.artifacts/ptc-release/corrected/`. `qualification.json` records the four versioned journeys and exact AppImage hash; `promotion.json` records the verified copy. `packaged.log` retains the initial default-profile fixture failure alongside three passes, and `default-retry.log` records its passing rerun. The full checkpoint is `.artifacts/ptc-release/checkpoint.json`.

## Retained artifacts

- Prepared default: `.desktop-build/runtime`; corrected candidate: `.desktop-build/runtime-ptc-release-corrected`.
- Previous default: `.desktop-build/runtime-before-ptc-release`, retaining the qualified `alpha.5` seed.
- Linux packages and update metadata: `.desktop-build/packaging-ptc-release-corrected`.
- Standalone SDK: `.artifacts/ptc-release/sdk/rove-create-plugin-0.1.0-alpha.6.tgz`.
- Initial versioned candidate: `.desktop-build/runtime-ptc-release` and `.desktop-build/packaging-ptc-release`; these were not promoted. Earlier release and development snapshots also remain available.

| Artifact | SHA-256 |
| --- | --- |
| Corrected seed inventory | `94d4f3a2bba3be677f2e8a3e1ccc0683842424670eae9f23a151c19db96b8c6a` |
| Linux x64 portable archive | `501369bf5a54fa1641f5b9c66a9a3172f9b5ce9fdbb5bae6fcc19652aba55382` |
| Linux x64 AppImage | `b7a8bed3dc1a85f3c95fabd4caa436cb2513e79ba200fd267a897c788a380792` |
| Standalone SDK archive | `17cd24f7b79532afeeba39e2f7f1e666d674d3b314d5f6fbd8f80cca6cfb8f88` |

## Remaining product scope

Real-model creation and repair quality, public hosting/signing and hosted CI qualification, other platforms, broader third-party compatibility, remote/concurrent workspaces, process survival through Host exit, permanent conversation deletion and broader accessibility/performance remain separate requirements. The local update feed is a qualification configuration, not public delivery. DOM/keyboard checks do not establish actual screen-reader usability. This release does not establish whole-product completion.
