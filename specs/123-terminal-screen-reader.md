# Actual terminal screen-reader integration

**Status:** Qualified locally on Linux x64 with actual Orca in dev.40 source, independently installed desktop, relocated portable and actual AppImage applications. All four original scenarios pass with reviewed speech, AT-SPI focus, launch receipts and screenshots. The managed case explicitly reopens the installed desktop before assertions. Earlier alpha.9 evidence remains retained with its narrower managed Host scope. Audible usability, native Wayland, other assistive technologies and other platforms remain open. The full [product completion plan](09-product-completion.md) stays active.

## User behavior and ownership

Enable **Settings → Terminal → Screen reader support** to expose xterm's accessible output and live announcements. Orca announces the named terminal input, its navigation description and new real shell output. Native **Ctrl+Shift+F6** moves focus to the terminal's workspace tab; **Enter** returns to its input. Page reconnection keeps the original terminal process and environment, with subsequent output continuing to reach Orca.

The original Harness Settings and subprocess providers and xterm's accessibility manager retain ownership. This qualification changes no application, plugin runner, terminal buffer or announcement implementation. It verifies the behavior introduced in the [alpha.9 runtime](122-agent-sidebar-release.md), retained in [dev.20](155-native-request-lifetime.md) and qualified again in the current [dev.40 runtime](176-sdk-release-discovery.md).

## Maintained verification

Run `python3 tests/screen-reader/session.py` from the repository root after building the application. [The test guide](../tests/screen-reader/README.md) lists system dependencies, platform scope and installed/packaged commands. `tests/screen-reader.config.ts` runs the dedicated scenario; the ordinary desktop configuration excludes it so that system assistive-technology requirements remain explicit.

The driver starts a private Mutter compositor, Xwayland display, D-Bus session, AT-SPI bus and registry, Orca, Speech Dispatcher and eSpeak NG. It keeps HOME unchanged and uses independent XDG settings and an owned process group. The tested Electron child selects the private X11 display, matching native XTest input. Chromium detects accessibility normally; no force-accessibility flag or substitute accessibility provider is involved.

The test enables the existing preference, waits for real terminal readiness and requires Orca speech for the input name and PTY-produced text. Native shortcuts must move actual focus, observed independently through AT-SPI as well as DOM checks. After page reload, the same terminal ID, shell PID and environment survive and a new shell response is announced. No model request occurs. Four screenshots show the retained shell output and usable workspace; speech logs and independent accessibility trees provide the screen-reader evidence.

Each invocation retains its logs, command receipt, AT-SPI snapshots, utterances and screenshot. The qualified environment is Fedora 45, Orca 51.1, AT-SPI 2.62.1, Mutter 51.1 and Speech Dispatcher 0.12.1. The current driver uses that distribution's auxiliary service paths.

## Diagnosed fixture failures

The first Rove run successfully announced the input and real PTY output, then failed native shortcut navigation. Instrumentation found no Electron native input or DOM key event; the private X11 client list had no Rove window. Electron had selected native Wayland while XTest sent input to Xwayland. Selecting X11 for the tested child produces actual Ctrl+Shift+F6 events and the correct focused tab. This scopes the test to Xwayland; it does not establish a native Wayland application defect.

Orca emits the tab name and its page-tab role in separate speech calls. The corrected assertion requires both in sequence across line breaks, alongside unchanged DOM and AT-SPI focus assertions. A diagnostic command also failed because `xwininfo` was absent; its subsequent diagnostic used the available `xprop`. All failed runs and instrumentation remain retained.

## Evidence and remaining scope

Evidence lives under `.artifacts/terminal-screen-reader/`. `application-checkpoint.json` records the diagnosis, exact maintained sources, four passing carriers, reviewed screenshots, process-group cleanup and unchanged release inputs. The four maintained runs are `run-fwl8z4z9` (source), `run-oequeu1u` (managed), `run-zjs4koep` (portable) and `run-j97ree95` (AppImage). The corrected preparation run `environment-q_f861pf` separately passes before the fixture moved into the maintained tests.

The original managed case consumes the qualified alpha.9 runtime in an independent profile while using the initial source application entry. It establishes installed Host behavior, not independent desktop-entry qualification. The current scenario closes that launcher, opens the installed desktop and checks its actual path before the original Orca assertions. All launches now record and check application version and packaging status. The original alpha.9 reports remain unchanged. The portable case uses the qualifier's actual extracted alpha.9 archive. The AppImage is the qualified alpha.9 executable, run in extraction mode with the Chromium sandbox. These checks neither rebuild nor modify those release artifacts.

The independent dev.20 driver and its 454 frozen test inputs are retained under `.artifacts/native-screen-reader-dev20/`. Its focused typecheck and single-scenario discovery pass in `preparation-checks.json`. `attempt-01/execution.json` records four sequential successful runs after the original release/model/build queue, with zero retries: `source/run-lgcmgobx`, `managed/run-_d9ev17a`, `portable/run-azcr98s8` and `appimage/run-27uqdeia`. `attempt-01/review.json` hashes the actual launch receipts, utterances, four AT-SPI snapshots per carrier and four reviewed screenshots. Every carrier announces real PTY output, exposes the named input and keyboard description, moves native focus to the terminal tab and retains its shell PID/environment after page reload, with no model request. The recorded private process groups and shell PIDs have exited. Application/runtime inputs and original alpha.9 evidence remain unchanged.

The matching dev.40 checks also pass in all four carriers under
`.artifacts/native-screen-reader-dev40/`. The maintained drivers run from the
normal independent Git clone with the original frozen application/runtime and
manual-release packages. `review.json` verifies actual launch identities, Orca
utterances, independent focus, four directly reviewed screenshots and 51 evidence
files. No model request occurs; recorded process groups and shell PIDs are absent
after cleanup. This adds dev.40 coverage without changing earlier reports.

Speech is synthesized to ALSA's null device. The checks prove that announcements reach Orca's speech provider; they do not assess audible pronunciation, timing or usability with a person. Braille, other screen readers, long-output navigation, native Wayland input, macOS and Windows still need their own evidence. Public delivery, broader model/task and plugin compatibility, and the remaining product requirements stay open. The selected cloud module journeys are recorded separately in [Cloud model qualification](179-cloud-model-qualification.md).
