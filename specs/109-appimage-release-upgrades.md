# Actual AppImage release upgrades

**Status:** Actual local Linux x64 `alpha.3` → `alpha.4` AppImage replacement and automatic relaunch are qualified with the default native data directory. This candidate was retained without promotion or publication. The subsequent [Native profile restoration](110-update-profile-restoration.md) checkpoint qualifies default/custom upgrades to `alpha.5` and records the newer prepared default. Public delivery, signing and other platforms remain open.

## User workflow and ownership

An update-enabled AppImage uses **Check for Updates…**, the original Harness confirmation and coordinator, and `electron-updater` to download, verify, replace and relaunch the application. The successor reconciles its matching runtime through the original Desktop release transaction. No additional installer, restart mechanism, plugin runtime or permission policy is introduced.

The actual journey retains the selected native model profile, conversation, saved module source and startup choice, exact installed plugin archive, saved terminal layout/output and unsent image, binary-file and terminal-context attachments. Both saved and installed modules remain interactive. Submitting the restored draft sends its exact attachment bytes once; checking, upgrading and restoring cause no model requests. Host shutdown closes old shells and the successor opens fresh shells with saved output; this does not preserve running terminal processes or arbitrary module execution state.

The predecessor is a locally prepared update-enabled `alpha.3` build, not a previously published release. Both versions use the same default Electron user-data identity. The fixture isolates that identity with `XDG_CONFIG_HOME` and `XDG_CACHE_HOME`, without a `--user-data-dir` argument.

## Executable qualification

`tests/appimage-upgrade-packaged.spec.ts` launches the real predecessor AppImage with Chromium sandboxing and extraction mode. A local HTTPS server serves the candidate's actual generated `alpha-linux.yml` and AppImage bytes. Only the updater's session partition trusts the temporary certificate. Redirecting the feed preserves the channel from the packaged `app-update.yml`.

The original updater performs download integrity checks, file replacement and process launch. Observation wraps its existing `spawnLog` only to record the launch and append a debugger port and `--disable-gpu`. Playwright attaches to the automatically launched successor; it never substitutes `quitAndInstall`, `doInstall`, the executable or child launch. The journey checks the installed executable hash, different native browser PID, retired predecessor/terminal processes and the successor's `alpha.4` installed package manifests.

The test server supports single byte ranges and rejects multipart ranges. The original updater falls back to a complete download; this qualifies that fallback, not successful differential downloading. The first attempt failed because the fixture replaced the feed without retaining its packaged `alpha` channel and requested `latest-linux.yml`. The generated package configuration was correct. The corrected fixture passes and retains the original failure evidence.

The following command was used with this checkpoint's matching `alpha.4` source and artifacts. For current source and its additional custom-profile case, use [Native profile restoration](110-update-profile-restoration.md). Finish both package builds before running an Electron suite:

```sh
ROVE_TEST_PREVIOUS_APPIMAGE="$PWD/.desktop-build/packaging-update-predecessor/rove-0.1.0-alpha.3-linux-x86_64.AppImage" \
ROVE_TEST_APPIMAGE="$PWD/.desktop-build/packaging-appimage-upgrade/rove-0.1.0-alpha.4-linux-x86_64.AppImage" \
pnpm exec playwright test --config tests/packaged.config.ts tests/appimage-upgrade-packaged.spec.ts
```

## Retained artifacts

| Artifact | Location |
| --- | --- |
| Update-enabled predecessor runtime | `.desktop-build/runtime-desktop-updates` |
| Predecessor AppImage and portable archive | `.desktop-build/packaging-update-predecessor` |
| Candidate runtime | `.desktop-build/runtime-appimage-upgrade` |
| Candidate AppImage, portable archive and metadata | `.desktop-build/packaging-appimage-upgrade` |
| Candidate standalone SDK archive and checksum | `.artifacts/appimage-upgrade/sdk` |
| Actual replacement/relaunch observations | `.artifacts/appimage-upgrade/journey` |
| Qualification checkpoint | `.artifacts/appimage-upgrade/checkpoint.json` |

The candidate seed SHA-256 is `90487c90f60ab02b45d70c22f14ed48ddca7a5dc53d6bf29d45005b4b110a09b`. Its 230 normalized package manifests, 5,429 non-manifest files and 253 seed files match current source/prepared/packaged contents. All 801 portable-archive files match the unpacked application; both archive SHA-256 checks pass. The candidate AppImage SHA-256 is `7825e326be563199c1b7dff0480f44d0a6eeac5cb0df77ea9e4caed540c98810`.

The exact final standalone SDK archive passes independent creation, upgrade, relocation, build and export, using the actual retained `alpha.3` SDK predecessor. It includes 106 packages and a matching 127-file template inventory. Its SHA-256 is `cffac6327fc3d1c4436714eff7d259bee81b5c716ba75e0ccd7d73eea3807c50`.

The production build, frozen install, desktop and changed-test compilation and API/import/shell gates pass. All 4,995 recorded imports remain unchanged. Three source update scenarios, one managed versioned-upgrade scenario and three packaged scenarios pass, counting the actual AppImage journey. Both managed and packaged release-upgrade journeys verify incompatible-candidate refusal, predecessor recovery, repaired upgrade and subsequent plugin removal. The packaged updater additionally rejects damaged HTTPS downloads and restores usable application state after an emitted installer failure. The checkpoint records their logs and the earlier fixture failure.

## Remaining limits

The original AppImage updater launches the successor with an empty application argument list. At this checkpoint Rove did not carry a custom `--user-data-dir` selection across that launch, so the successful default-directory journey did not establish custom-profile preservation. [Native profile restoration](110-update-profile-restoration.md) subsequently fixes this in the `alpha.5` successor using the existing inherited settings path and qualifies the actual custom-directory upgrade from `alpha.4`. Manual packaged launches can still select a data directory explicitly.

The embedded feed remains `https://updates.example.invalid/rove/desktop/linux-x64/`. No public server or release is created. Production hosting, signatures, hosted CI, historical-version and third-party compatibility coverage, other platforms and the remaining [product requirements](09-product-completion.md) stay open.
