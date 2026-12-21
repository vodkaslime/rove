# HTTPS for document invitations

Status: scoped implementation and verification complete. Continues A09 and the
complete three-layer, forty-requirement program, which remains active and
incomplete. No full requirement is removed or declared complete here.

The existing all-interfaces sharing option advertises ordinary HTTP addresses.
Real non-loopback browsers cannot construct the original editor there because
the editor needs secure-context APIs. Spec 376 retains the actual reproduction.
This option must lead to a usable secure editor, not a broken invitation page.

Add optional PEM certificate/key file configuration to the original Harness
WebServer, preserving its request dispatch, compression, routes, upgrade handling
and Cordis disposal. Record the checked source, emitted code and declarations
through the existing importer. There is no replacement listener or runtime.

The editor's existing sharing settings hold the certificate/key paths and the
hostname used in invitation links, never private key contents. The existing
sharing dialog exposes these fields inside its connection disclosure. Local
network sharing requires HTTPS; loopback HTTP remains usable by default. A
failed certificate or port must be visible, retryable and must never fall back
to plain HTTP. Stopping must remain possible even if certificate files disappear.

Require a hostname covered by a currently valid certificate, and tell users that
recipient devices must trust its issuer and resolve/reach that hostname. Do not
install a CA, alter OS trust, generate certificates or bypass certificate checks
in the product. Retain the chosen port and HTTPS configuration through original
Settings and module lifecycle. Certificate renewal can be loaded by stop/start.

Verify real encrypted connections, strict certificate and hostname validation,
failed configuration, listener stop/restart and original route restrictions.
Use a non-loopback hostname in native/Markdown browser workflows: real typing,
owner-file autosave, read-only enforcement, media, local recovery and offline page
preparation. Exercise the actual desktop settings, EN/ZH/narrow presentation and
restart. Test-only certificate trust must be explicit; it does not establish
system-wide certificate provisioning or independent physical-device acceptance.

## Implementation

The original WebServer has an optional nullable TLS configuration containing two
Host file paths. It reads the certificate chain and private key at initialization
and selects Node's HTTPS server with TLS 1.2 or newer. Existing route dispatch,
compression, upgrade ownership, index injection and Cordis lifetime remain in
place. The importer checks and reproduces the source, both emitted JavaScript
variants and declarations against the recorded upstream files.

The existing sharing Settings namespace additionally retains an optional hostname
and certificate/key paths. The sharing dialog exposes them only inside connection
settings. Choosing Local network selects HTTPS; missing configuration cannot start
a plaintext LAN editor. Loopback HTTP retains its existing defaults. The listener
validates the leaf certificate's hostname and current validity before startup,
advertises only the configured HTTPS origin, and retains the original port-saving
and module lifecycle. Invalid files, a mismatched key or a port failure stop the
listener with a retryable error. Stop uses persisted settings so a malformed
unsaved form or deleted certificate cannot prevent shutdown.

The original listener binds IPv4. Hostnames must resolve to its reachable IPv4
address; literal IPv6 addresses are refused instead of advertising an unusable
link. Certificate issuance, DNS, device trust and firewall configuration remain
external setup. Only absolute paths to a PEM certificate chain and an unencrypted
PEM key are accepted. Renewed files load after stop/start, not via an additional
watcher or certificate service. [The usage guide](../docs/document-sharing.md)
describes this flow and the existing recovery boundaries.

The document-only carrier now derives its origin scheme from the actual TLS
socket, never forwarding headers. A correct HTTPS origin is accepted while
cross-origin requests and forged schemes remain denied. Original grant, resource,
live editing, saving, recovery and one-tab ownership semantics are unchanged.
The original verified-upload policy publishes a new upload to active invitations
for the same document; the HTTPS fixture follows that existing spec 369 contract.

## Shutdown correction

An actual build-138 reproduction establishes that Node's HTTP connection cleanup
does not include sockets that never complete a TLS handshake. Disposing the
original WebServer waited until the fixture destroyed that connection. The new
TLS option tracks these TCP sockets inside the same service lifetime and destroys
them in its original disposer. There is no separate shutdown owner. The retained
before/after records are `.artifacts/sharing-https-handshake-before-02.json` and
`.artifacts/sharing-https-handshake-after.json`; the latter finishes disposal while
the client still has not sent a handshake. The domain journey also asserts this
behavior alongside normal guest draining and restart.

## Qualification history

The initial schema declared a nested TLS object whose required child fields were
applied even when no TLS option was supplied. Original HTTP fixtures failed;
their runner was stopped after the failed fixture left live contexts. A nullable
union with an explicit null schema restores optional behavior and passes the
separate original-source type check. The first locale edit also inserted Chinese
entries into an import declaration; it was corrected before any desktop build.
No translation or type check was suppressed.

Browser run 01 reached encrypted editing, undo and uploads but passed a string
instead of an original FileSystem target to the fixture's stat call. Run 02
reused an old grant version after a verified upload changed the grant record.
Run 03 then exposed the fixture's incorrect expectation that an uploaded file
would not be published to other active invitations. Spec 369 and the original
publishUpload implementation explicitly require that publication. The fixture
now reads the current grant, checks original publication and verifies actual
reader decoding; permission behavior was not changed to satisfy it.

The broad type check initially mixed source and emitted WebServer declarations,
and the original source required its compression/negotiator development types.
It now has a separate source check with those type packages. The Host fixture's
initial default assertion also incorrectly required an explicit null HTTPS field;
original Settings omits that unset optional value, so the unchanged default
contract is retained. Desktop run 169 failed before launch because it named a
legacy artifact directory as a test; run 170 uses the actual publication test.

The additional pre-build inventory for build 140 captured two generated runtime
locale dependencies before their updated build. The transition record retains
that mismatch and the later browser-fixture correction. Final sealing uses a new
build and inventory, preserving all prior records rather than rewriting them.

Browser run 04 completed Markdown but the native fixture clicked the editor's
bounding-box center, which was occupied by its visible image toolbar. The final
fixture closes that menu and clicks an actual paragraph. It also replaces the
one-pixel transfer fixture with a visible 240×120 image, retains the exact uploaded
PNG, and compares downloaded native/Markdown documents with the original recovery
records. This is a test-only change after build 141; product sources and compiled
outputs did not change.

## Final verification boundary

The immutable receipt is `.artifacts/sharing-https-progress.json`, created by
`.artifacts/verify-sharing-https.py`. It preserves all 42 preceding receipts and
the previous checkpoint's 283 evidence files. Final build 141 matches 736 base
inputs and 1,185 compiled outputs. Every output is identical to build 140. The
separate 3,721-entry final source/dependency/fixture inventory overlaps the base
inventory; counts are not additive. Its only post-build change is the explicitly
recorded HTTPS browser fixture above.

- All 34 affected domain/Host cases pass, including strict CA and hostname
  validation, expired/invalid/mismatched files, origin rejection, original role
  enforcement and revocation, unfinished-handshake disposal, stop/restart, original
  HTTP, recovery ownership and offline policy. The Host default remains unchanged.
- Browser run 05 passes both native and Markdown HTTPS workflows on the final
  compiled bytes. Each connects through this machine's real non-loopback IPv4
  address, verifies secure-context APIs, actual typing/autosave, independent read
  access, undo/redo, exact uploaded PNG bytes and decoding, browser shutdown and
  original offline-copy downloads with the listener stopped. Private writing
  matches the original recovery record and never changes the owner's saved file.
- Seven original recipient/media/offline/ownership journeys pass in browser run
  03 on identical build-140 bytes. That run's two new-fixture failures are retained
  separately and are resolved by run 05. Both original offline workflows still
  verify all 233 cached public assets against final build bytes.
- Desktop run 171 passes the HTTPS setup journey, both original document-sharing
  journeys and reading publication. It qualifies actual settings, missing-key
  failure/retry, invitation creation, real guest input, retained port/certificate
  paths, app restart and stopping with a bad unsaved form and a missing key.
  Its outer launcher exits zero and no test changes during execution.
- Comprehensive sharing/recipient types, separate original WebServer source
  types and all ten engineering gates pass. Four source/artifact variants exactly
  reproduce the recorded adaptation from the pinned upstream input hashes.
- Eight final screenshots were inspected: both formats' visible images and
  writing, narrow Chinese readers, offline original copies, and desktop dark /
  narrow Chinese-light connection settings. Download and close/stop controls are
  readable; a scrolled Markdown recovery view retains its copy controls. No
  owned private desktop/browser process remains.

The domain suite, desktop run 171 and gates 92 execute against build 140; the
final source and byte comparisons qualify their build-141 equivalence. The final
browser fixture has its own exact input inventory and successful type check.
Earlier builds, failed fixtures, logs and screenshots remain in the receipt.

## Remaining acceptance

Browser tests trust only their ephemeral test leaf's SPKI through an isolated
launch flag. An unconfigured browser rejects that CA; separate Node HTTPS clients
strictly validate its CA and hostname. Production contains no trust override,
and no user/system trust store was changed. These checks establish actual TLS
transport and original editor behavior, not automatic certificate provisioning.

Independent physical-device LAN/firewall/DNS behavior, broader OS/browser support,
IPv6, Internet/hosted onboarding and certificate issuance/automatic renewal remain
unqualified or unimplemented. Offline attachment binaries, cold offline editing /
import, verified personal identity, sustained concurrency/media interruption and
complete accessibility/performance acceptance remain open. All three layers and
forty requirements remain active. No model inference was used.
