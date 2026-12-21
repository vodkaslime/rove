# Harness PDF presentation integration

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/client/ui-sidebar-documentpreview.

The original openPdf and renderPdfPage helpers are provided through pdfPresentation for this plugin lifetime. Rove keeps those worker, loading, rendering and cancellation algorithms, but removes the old SidebarRight tab registrations. The package now exposes only the PDF presentation service; text/file navigation belongs to Rove's first-class Files workspace module. Source, emitted ESM and declarations are adapted together and recorded in ../harness-import.json. See ../../specs/245-inline-pdf-reading.md.
