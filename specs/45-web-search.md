# Web search

**Status:** Original providers, settings and result presentation are integrated and verified on Linux in source and independently installed Electron workflows. The wider [product plan](09-product-completion.md) remains active.

## User workflow

The Workspace Agent preset includes Harness's original `web_search` tool alongside `web_fetch`. The Shell preset omits both. The base Host selects the original DeepSeek search provider; no search request occurs during startup, and no credential is supplied by Rove. Open **Settings → Plugins → Plugin configuration → Web search**, enter a search API key, and choose **Save**. The original card also edits the endpoint and maximum server-side searches per request. Invalid writes preserve the draft and show a failure; successful writes reach the next query and survive restart.

DeepSeek search calls its Anthropic-compatible Messages API, normally `https://api.deepseek.com/anthropic/v1/messages`, using `deepseek-v4-flash`. It is an auxiliary model request with native retrieval, independent of the conversation model. The card's Endpoint is the base before `/messages`. Leave it blank to inherit the original configured/environment/default value. Choose an endpoint that implements native search result blocks; a response containing only generated prose is an error. The provider returns structured sources and citation excerpts, not that auxiliary model's prose.

Ask the Agent to research a topic. Search rows expand into the original source cards with titles, URLs, snippets, dates and truncation notices. HTTP/HTTPS links open in the system browser. Electron continues to refuse application popups and main-window navigation; other URL schemes are not delegated to the operating system. Browser-open failures use the native error dialog. Tool results reach model context with the original external-content notice and citation instruction, and source metadata reconstructs the same cards from canonical history after restart.

**Cancel task** aborts pending requests and commits the original cancelled-turn record. Search uses a 60-second tool budget in the bundled Workspace preset, matching Harness's DeepSeek composition. Copied presets can set `searchTimeoutMs`, `searchMaxResults` or `searchMaxQueries` on `web-tools`, or set `search: false` to omit search. Defaults are eight merged sources and four queries; exact duplicate queries and URLs are collapsed through the original tool/service implementations.

## Credentials and scope

DeepSeek resolves the `DEEPSEEK_API_KEY` credential reference for each operation. The original credentials Remote accepts writes and describes presence/writability without returning values. The original file provider stores desktop search credentials in `.credentials.yaml` beside the app's `settings.json`, with its original private file permissions, locking and change notifications. This is Harness's file-backed credential store; Rove's OS-encrypted conversation-model profiles remain a separate app feature. The generic active conversation key is never implicitly reused for search.

An inherited environment value takes precedence and makes the card's key control read-only. Provider-managed values take precedence over the original project/user `.env` fallbacks. An explicit `apiKeyEnv` Host override selects a different credential reference; the card follows that reference. A blank card input retains an existing key. Search keys do not enter the ordinary settings document, credential read responses, model messages or auxiliary request history. Explicit literal `apiKey` configuration remains an upstream option and takes precedence over the reference.

The provider and settings are Host-global; the model-facing tool and prompt belong to Agent presets. Editing provider settings affects subsequent searches in all conversations using that provider. An in-flight DeepSeek call snapshots its endpoint/settings before credential resolution. DeepSeek records the exact secret-free auxiliary request as `web/deepseek-search-llm-request` before dispatch, excluding credential headers. The original `web` service pins provider selection; unavailable or missing selections report errors rather than selecting another service.

## Alternative providers

Exa and Perplexity are included with their original implementations and configuration fields. Select one through an explicit `ROVE_CONFIG_PATCH=/absolute/path/search.patch.yml`. For Exa:

```yaml
- id: web
  config:
    searchProvider: exa
- id: web-search-deepseek
  disabled: true
- insert:
    - id: search-exa
      name: '@deepseek-ai/dsh-web-search-exa'
      config:
        searchType: auto
        highlightsPerResult: 1
```

Supply `EXA_API_KEY` in the launch environment. The original provider reads it when mounted and calls `https://api.exa.ai/search`; `baseURL` can select an appropriate endpoint. It returns highlight snippets and drops results without a non-blank highlight.

For Perplexity, set `web.config.searchProvider: perplexity` and use this inserted row instead:

```yaml
- id: search-perplexity
  name: '@deepseek-ai/dsh-web-search-perplexity'
  config:
    model: sonar
    maxTokens: 1024
    searchRecency: week
```

Supply `PERPLEXITY_API_KEY` in the launch environment. The default base is `https://api.perplexity.ai`; the provider appends `/chat/completions`. It returns the generated answer with structured search results, or URL-only citations when those results are absent. `searchRecency` is optional. Both alternative providers also accept an explicit `apiKey` and `baseURL` in the Host patch. Their original credentials/options are captured at activation, so restart after changes. Their configuration does not use the DeepSeek settings card or managed credential reference; disabling DeepSeek withdraws that card through the original settings directory. There is no new provider selector or alternative-provider form.

## Original machinery and corrections

The importer copies `web-search-deepseek`, `web-search-exa` and `web-search-perplexity` at the pinned revision, including source, artifacts and declarations. Package identities are preserved; a checked copy-only adaptation points DeepSeek's missing-key diagnostic to **Settings > Plugins > Plugin configuration > Web search**, because Rove's native Models page configures separate conversation credentials. Web service selection, query merging, provider protocols, redirect refusal, structured errors, result presentation and cancellation remain original. All three providers reject HTTP redirects before contacting the redirect target.

Actual HTTP cancellation exposed a Node fetch interaction with the original AgentLoop. Node 24.19.0 attaches a non-enumerable `stack` accessor to the shared plain-object abort reason. Passing that object into `Session.append('turn/end', …)` violates the original lossless-JSON validation, so the driver becomes idle without a durable end event and the app remains **Cancelling**. One checked importer correction copies the enumerable `AgentCancelCause` fields at that append preparation point. Source, emitted ESM and Host bundle carry the same correction. Cancellation causes, scheduling and strict Session validation are unchanged; no fallback status or synthetic turn is introduced. The importer records this in the AgentLoop upstream note and file hashes.

## Verification and limits

`packages/runtime/test/web-search.test.ts` exercises actual HTTP endpoints through all three original providers and the composed AgentLoop. It verifies missing-key behavior without reusing the model key, original credential/settings Remotes, secret-free history, runtime changes, bounds/deduplication, source metadata, protocol-specific requests, malformed responses, provider failures, empty results, redirect refusal, cancellation, timeout, exact cancelled-turn persistence, restart continuation, scoped omission and provider withdrawal. DeepSeek rejects missing native result blocks; Exa preserves highlights; Perplexity preserves generated answers and citation fallback.

`tests/web-search-scenarios.ts` shares the source/managed Electron workflow: configure a key and endpoint in the original card, reject and repair invalid values, render sources, open a source through the system browser, refuse other URL schemes, display provider errors, cancel, restart, recover cards and credential state, omit search through Shell, then switch Host configuration to Exa and Perplexity and query each through the actual app.

These local service/model fixtures verify integration and recovery. They do not establish the availability, billing, search quality or account access of live providers. Exa and Perplexity retain their original file/environment configuration; no OAuth, automatic failover or new credential store is added. Non-Linux release qualification and the wider product backlog remain outstanding.

Linux milestone validation passed the five dedicated runtime tests and both source and independently installed Electron scenarios, exercising all three providers. The final missing-key copy directs users to the actual search credential card and is asserted in runtime and desktop flows. Broader application checks passed 170 tests after external-subagent integration, plus typechecking, production builds, API generation and 3,849 imported hashes.
