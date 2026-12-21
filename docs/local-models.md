# Use a local model

Rove can connect to a local Chat Completions server through **Saved profiles**.
Run the inference server separately and keep it running while the Agent works.
Terminals and saved modules remain available without a model connection.

Choose a model and server combination that supports streaming tool calls and
tool results. Ordinary chat support alone does not establish that the Agent can
read files, use terminals or create modules. See [capability status](../specs/101-capability-status.md)
for the current real-model evaluation results; no local model has completed
Rove's module creation and repair qualification yet.

## Start the server

If you already run a compatible server, use its API address, model name and
configured context capacity in the next section.

For [llama.cpp](https://github.com/ggml-org/llama.cpp), install the server for your
platform from its [official releases](https://github.com/ggml-org/llama.cpp/releases)
and obtain a tool-capable GGUF model from its publisher. Check the model's
instructions for its required chat template and inference settings. This
example uses options available in llama.cpp `b13004`:

```sh
llama-server \
  --model /absolute/path/to/your-model.gguf \
  --alias rove-local \
  --host 127.0.0.1 \
  --port 8080 \
  --ctx-size 32768 \
  --parallel 1 \
  --jinja
```

Use a context size supported by the model and your available memory. If you
change it, enter the same capacity in Rove. Hardware acceleration and any
model-specific template options belong to the inference server's configuration.
Wait for the server to finish loading the model before testing the connection.

The alias makes the API model name `rove-local`; the GGUF filename can be
different. The server's `/v1/models` endpoint lists the names it accepts:

```sh
curl --fail --silent --show-error http://127.0.0.1:8080/v1/models
```

## Add the connection in Rove

In a local workspace, open **Saved profiles → New profile** and enter:

| Field | Value for the example server |
| --- | --- |
| Profile name | `Local development` |
| Provider label | `llama.cpp` |
| Model ID | `rove-local` |
| API base URL | `http://127.0.0.1:8080/v1` |
| Context window (tokens) | `32768` |
| Maximum output tokens | `8192`, or a smaller limit supported by your server |
| Image input | `Not supported` for a text-only model |
| API key | Leave empty for this unauthenticated local server |

Set **Context window (tokens)** explicitly for a custom local model. Rove uses
this capacity when deciding when to compact a conversation. An empty field
uses the adapter's 262,144-token default, which may exceed your server's actual
capacity. The maximum output must fit within the server's supported limits;
the context also needs space for the prompt, tool definitions and tool results.

The base URL ends at `/v1`; Rove appends `/chat/completions`. If your server
requires a key, enter its configured credential. When editing an existing
profile, an empty key field retains its saved key; choose **Remove saved key
and use no API key** to change that profile to keyless access.

Choose **Test connection**, then **Save and use** or **Use for this session**.
The test sends one small model request without tools or conversation history.
After connecting, select the model in the conversation input menu. Existing
conversations retain their own model selection.

To check tool use, choose an existing file in your project and ask the Agent to
read it and report a detail you can verify. For a project with a README, try:

> Read ./README.md using the file tools and report its first heading.

Check the tool result in the conversation as well as the response. Then try
the [module workflow](getting-started.md#connect-an-agent), review its source
and use its interface. A successful connection test does not measure module
generation or repair quality.

## Remote workspaces and troubleshooting

For an SSH workspace, configure the provider in that window's **Settings →
Models**. Model requests originate from the remote Host, so `127.0.0.1` refers
to that remote machine. Use an endpoint reachable from that Host.

| Symptom | What to check |
| --- | --- |
| Connection refused or timeout | Confirm the server is running, has finished loading and is reachable from the workspace Host at the configured address and port. |
| HTTP 404 | Use the API root as the base URL and confirm the server supports Chat Completions. |
| Unknown model | Use a model name returned by `/v1/models`, such as the configured alias. |
| HTTP 401 | Check whether the server requires a key and whether an older saved key remains on the profile. |
| Context or output limit error | Match Rove's context capacity to the deployed server and lower the output cap if needed. |
| Chat works, but tools do not run | Check that both the model and its active chat template support tool calls and tool-result messages. |
| Generation is slow | Check the server's hardware configuration and consider a smaller model or context. **Stop generating** remains available in Rove. |

Connection errors appear in the model editor; runtime diagnostics are available
under **Settings → Diagnostics**. The [model setup reference](usage.md#desktop-setup)
describes credential storage, saved selections and CLI use. Contributors can
run the separate [real-model qualification suite](../tests/real-model/README.md)
to measure creation, repair, saving and reuse against an actual endpoint.
