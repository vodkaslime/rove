# Workspace preset

This composition supplies Rove's workspace tools, file and shell tools, Skills, subagents, workflows and dynamic plugins. Shared providers stay in the Host composition.

Use **Settings → Agent presets → Duplicate** to create your own copy. Edit that copy's `agent.cordis.yml` to add or remove consumers, and `prompt.mjs` to change its instructions. Add Skill bundles under `skills/<name>/SKILL.md`; this preset resolves that directory relative to its own location. Installed package names resolve through the Host installation, and relative plugin paths resolve beside the composition file.

Select the copy in an empty conversation, or set it as the default for future conversations. Existing running conversations retain their composition. Restarting or resuming a conversation reads its recorded preset identity and requires that preset to remain available. Changing a relative source file requires a Host restart; changing `agent.cordis.yml` creates a new composition generation for subsequent sessions.

Preset tool selection does not replace operation permissions. The same original filesystem/shell providers and approvals apply to each composition.

External MCP tools use the included `@deepseek-ai/dsh-mcp-client` plugin. Add one row per server to your copy's `agent.cordis.yml`; its tools belong to that preset generation. A stdio row specifies `serverName`, `transport: stdio`, `command`, `args` and `cwd` under `config`; a remote row uses `transport: streamable-http`, `url` and optional `headers`. Set `failOnStartupError: true` to refuse activation when the server cannot connect. No server is enabled by default. The original bridge supports tools; MCP resources and prompts are not bridged.

Language navigation uses the included `@deepseek-ai/dsh-tool-lsp` plugin. Add it to your copy's composition to enable definition, reference, implementation and hover queries. Configure `@deepseek-ai/dsh-lsp-stdio` separately in an explicit Host patch with installed server commands and extension mappings. Providers are shared by the Host; the model-facing tool and its prompt belong to the preset. No language server or LSP tool is enabled by default.

The bundled Web tools include search and public HTTP fetch. The Host selects DeepSeek search by default; configure its key and endpoint through Settings → Plugins → Plugin configuration → Web search. The conversation model key is not reused. To omit search from a copy, set `search: false` on `web-tools`; `searchTimeoutMs` defaults here to 60000. Exa and Perplexity providers can replace the Host selection through an explicit patch.
