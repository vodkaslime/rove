# Document chart

An independent saved Cordis module that adds editable bar charts to Rove's
structured document editor. Its settings live inside each chart; values and a
readable summary save through the document's normal local autosave. No model or
network connection is required.

From the Rove checkout, copy this directory into your chosen workspace:

```sh
mkdir -p /path/to/workspace/.rove/modules
cp -R examples/modules/document-chart /path/to/workspace/.rove/modules/
```

Open that workspace in Rove. In **Modules**, enable **Text editor** and
**document-chart**. Open a structured document and type `/local chart`, or the
language-independent `/rove-example.chart`. Choose **Edit chart** to enter a
title and up to 20 `label, number` lines. Apply updates the chart and saves it
locally; ordinary editor undo/redo works. If another pane changes the chart while
its settings are open, the older draft refuses to overwrite the newer data.

Disable the module to see the saved text summary; re-enable it to restore the
chart. Opening a document does not implicitly enable a stopped provider. Markdown
and HTML exports contain the text summary, while the included canonical Rove
document retains all chart data. The chart displays saved values, not a live data
feed. English and Chinese controls use the original locale registry.

The Host resolves workspace identity through original services/private RPC. The
Client owns `registerDocumentBlock` through `ctx.effect`; it uses React cleanup
and ordinary JSON document props. See [the block contract](../../../specs/228-document-module-blocks.md)
for lifecycle, read-only rendering and update guards. This example uses the
existing trusted module runtime and introduces no sandbox or storage service.
