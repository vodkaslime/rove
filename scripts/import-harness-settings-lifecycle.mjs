/** Refresh the original Settings mirror when registered namespaces change. */
export function adaptSettingsLifecycle(name, local, source) {
  const replace = (pattern, replacement) => {
    if ([...source.matchAll(pattern)].length !== 1) throw new Error(`Missing Settings lifecycle seam: ${name}/${local}: ${pattern}`)
    source = source.replace(pattern, replacement)
  }
  if (name === '@deepseek-ai/dsh-settings') {
    if (['src/types.ts', 'lib/types/types.d.ts'].includes(local)) {
      replace(/interface Events \{/g, `interface Events {
    /** Registered namespace added or removed. Re-read describe; the revision belongs to the affected registration, not a document write. @mode emit */
    'settings/namespaces-updated'(ns: SettingsNamespace, revision: number): void;
`)
    }
    if (['src/index.ts', 'lib/types/index.js', 'lib/index.js'].includes(local)) {
      source = source.replaceAll('emitDocumentUpdated', 'emitInvalidation')
      const typed = local.endsWith('.ts')
      replace(/emitInvalidation\(ns(?:: SettingsNamespace)?, revision(?:: number)?\)(?:: void)? \{/g,
        `emitInvalidation(ns${typed ? ': SettingsNamespace' : ''}, revision${typed ? ': number' : ''}, event${typed ? ": 'settings/document-updated' | 'settings/namespaces-updated'" : ''} = 'settings/document-updated')${typed ? ': void' : ''} {`)
      replace(/const args = \[\s*['"]settings\/document-updated['"],\s*ns,\s*revision\s*\];?/g, 'const args = [event, ns, revision];')
      replace(/return \(\) => this\.registrations\.delete\(parsedNs\);?/g, `return () => {
        this.registrations.delete(parsedNs);
        this.emitInvalidation(parsedNs, registration.revision, 'settings/namespaces-updated');
      };`)
      replace(/\}, `settings\.register\(\$\{JSON\.stringify\(String\(parsedNs\)\)\}\)`\);?/g, `$&
    this.emitInvalidation(parsedNs, registration.revision, 'settings/namespaces-updated');`)
      source = source.replace('Contained fan-out of `settings/document-updated`, mirroring', 'Contained fan-out of Settings invalidations, mirroring')
    }
    if (local === 'lib/types/index.d.ts') source = source.replaceAll('emitDocumentUpdated', 'emitInvalidation')
  }
  if (name === '@deepseek-ai/dsh-api-remotes') {
    if (local === 'lib/types/remote-events.d.ts') {
      replace(/readonly event: "settings\/document-updated";\s+readonly mode: "emit";/g,
        '$&\n}, {\n    readonly event: "settings/namespaces-updated";\n    readonly mode: "emit";')
    }
    if (['src/remote-events.ts', 'lib/types/remote-events.js', 'lib/index.js'].includes(local)) {
      replace(/\{\s*event: ['"]settings\/document-updated['"],\s*mode: ['"]emit['"]\s*\}/g,
        "$&, { event: 'settings/namespaces-updated', mode: 'emit' }")
    }
  }
  if (name === '@deepseek-ai/dsh-client-ui-settings' && ['src/client/index.ts', 'lib/types/client/index.js', 'lib/client.js'].includes(local)) {
    replace(/ctx\.remote\.\$on\(['"]settings\/document-updated['"], \(\) => \{\s*(?:void )?mirror\.load\(\);?\s*\}\)/g,
      "$&, ctx.remote.$on('settings/namespaces-updated', () => { void mirror.load(); })")
  }
  return source
}
