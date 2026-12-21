# Writing tools

An independent saved module for the built-in editor. Copy this directory to
`.rove/modules/writing-tools` in a workspace, then enable it in Modules.
Enable the built-in Text editor first; Cordis owns the dependency lifetime.
For automatic reopening, use the module's **Review source → Run and start with
workspace** flow. Simply enabling a custom module does not change its startup policy.

- Select text to find **Extensions** in the native formatting toolbar or
  **Selection extensions** in Markdown's editor actions.
- **Document extensions** offers a heading transform and a separate text export.
- **Export document** includes the same plain-text exporter beside built-in formats.
- **Open view** opens a companion. Select text in the editor, return to the
  companion, and choose **Capture selection**. It shows only the selected passages
  and their file. **Uppercase selection** and **Selection length** mount the
  editor's original review in this companion. A changed document or selection
  requires a fresh capture; accepted replacements retain ordinary saving and undo.

Every mutation has a before/after review and explicit acceptance. Accepted edits
use the editor's saving preference and undo. Exporting requires an explicit
download and never overwrites the document. Native text export extracts readable
text; Markdown export retains its literal source. This is a small writing utility,
not a lossless converter for rich blocks or assets.

Registration uses the original trusted Client `roveEditor` service and shared
EN/ZH copy. Locale changes re-register metadata, withdrawing any old pending call.
No model, new runtime, filesystem permission or independent persistence is needed.
The companion captures `SelectionAction` once during activation to preserve its
React identity through the original guarded service. It keeps one action and
selection per mounted review and unmounts on close. Module removal also unmounts
the review, cancelling pending work through the original extension owner.
