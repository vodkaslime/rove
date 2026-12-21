# Use a cloud model

Rove runs the Agent and its tools locally while a remote provider runs the model.
Model weights and a local inference server are not required.

## Configure a provider in the app

Open **Settings → Models** and choose an installed provider or **Add a custom
provider**. Enter the API root, select its protocol and add the model IDs your
provider serves. **Fetch available models** can help populate the list; you can
enter models manually when discovery is unavailable. Save the provider, then
choose its model in the conversation input menu.

Choose **Responses** for a Responses endpoint. The sidebar's **Saved profiles**
editor and the `ROVE_MODEL` / `ROVE_BASE_URL` environment shortcut use Chat
Completions. They do not select the Responses protocol.

Keys entered on the Models page use Harness's local credential file. An
environment credential reference is also supported through the settings below.
[Model configuration](usage.md#desktop-setup) describes the storage choices and
reuse from the CLI, SDK and ACP.

## Responses with an environment credential

The following example uses the same original settings fields as the qualified
cloud journeys. Substitute your provider's HTTPS API root and exact model ID.
Only declare reasoning levels that the model and endpoint support.

Create a fresh application profile directory, such as
`$HOME/.config/rove-cloud`, and save this as its `settings.json`. Use a new
directory for this example so that existing application settings are preserved.

```json
{
  "llm-pi-ai": {
    "providers": {
      "custom": {
        "displayName": "Cloud provider",
        "api": "openai-responses",
        "baseURL": "https://api.example.test/v1",
        "apiKeyEnv": "API_KEY",
        "reasoning": "xhigh",
        "compat": { "supportsStrictMode": true },
        "models": [
          {
            "id": "your-model-id",
            "reasoningEfforts": { "xhigh": "xhigh" }
          }
        ],
        "retryPolicy": { "mode": "normal", "maxRetries": 0 }
      }
    }
  },
  "agent-default-model": {
    "provider": "custom",
    "model": "your-model-id",
    "reasoningEffort": "xhigh"
  }
}
```

The example endpoint is a placeholder. Replace both occurrences of the model ID.
The model's `reasoningEfforts` declares the selectable level and its wire value;
the provider and Agent defaults select that level. Setting a default alone does
not declare the model's capability. The existing `supportsStrictMode` option
preserves optional Tool arguments on the Responses route qualified here by
making the original adapter send `strict: false`.

Supply `API_KEY` to the launching process through your credential loader or shell
environment. The settings file stores its name, not its value. From a built
source checkout, launch with the explicit profile:

```sh
pnpm desktop:build
node scripts/desktop.mjs --user-data-dir="$HOME/.config/rove-cloud"
```

For a downloaded Linux application, pass the same `--user-data-dir` argument to
its executable. Launch from the environment containing `API_KEY`; a desktop
shortcut may not inherit variables exported in a terminal. Reuse this profile
directory on later launches to reopen its conversations and settings.

The desktop reads `settings.json` inside its selected native profile. Setting
`ROVE_SETTINGS_PATH` alone does not select a desktop profile; that variable is
used by the CLI and other Host entry points. Advanced fields may be edited in
the profile's settings file while the app is closed. The original Models UI
preserves fields it does not edit.

## Check the first session

Select the configured model and **Xhigh** from the conversation model menu,
then use the **Workspace** preset. Follow the
[test-results panel walkthrough](getting-started.md#create-your-first-agent-built-module)
to create, refresh, repair and save a useful module. **Refresh** reads current
data without asking the model to generate the panel again.

If the model or reasoning level is absent, check the provider ID, the model ID
and `reasoningEfforts`. For authentication failures, check that the application
process received the named credential. For protocol errors, check the selected
API and root URL. Inspect the visible request error before changing providers.

The selected development configuration has passed six source-desktop and six
actual AppImage journeys on Linux, with 428 model requests and zero retries.
That evidence covers two randomized module tasks and the recorded model; it
does not qualify every provider or task. See
[Cloud model qualification](../specs/179-cloud-model-qualification.md).
