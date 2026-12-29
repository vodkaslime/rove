import { useI18n } from './i18n.js'
/** Exact reviewed bytes, with metadata available without preceding the code. */
export function ModuleSource({ source, clientSource, manifest, prefix }: {
  source?: string; clientSource?: string; manifest?: object; prefix?: 'Current' | 'Proposed' | 'Saved'
}) {
  const { t, locale } = useI18n()
  return <div className="module-source">
    {source !== undefined && <section><h4>{t("Background code · index.js")}</h4><pre tabIndex={0} aria-label={prefix ? t("{prefix} source", { prefix: t(prefix) }) : t("Background code")}>{source}</pre></section>}
    {clientSource !== undefined && <section><h4>{t("Interface code · client.js")}</h4><pre tabIndex={0} aria-label={prefix ? t("{prefix} interface source", { prefix: t(prefix) }) : t("Interface code")}>{clientSource}</pre></section>}
    {manifest && <details className="module-source-manifest"><summary>{"module.json"}</summary><pre tabIndex={0} aria-label={prefix ? t("{prefix} manifest", { prefix: t(prefix) }) : t("Module manifest")}>{JSON.stringify(manifest, null, 2)}</pre></details>}
  </div>
}
