/** Keep the original Client CSS pipeline while making its identities checkout-independent. */
export function stableClientBuildPaths(source) {
  let result = source
  for (const prefix of ['CSS_VIRTUAL_PREFIX', 'INLINE_CSS_VIRTUAL_PREFIX', 'GLOBAL_CSS_VIRTUAL_PREFIX']) {
    result = once(result, `return ${prefix} + abs + CSS_VIRTUAL_SUFFIX`,
      `return ${prefix} + relative(REPOSITORY_ROOT, abs).split(sep).join('/') + CSS_VIRTUAL_SUFFIX`)
    result = once(result, `const fileId = virtualId.slice(${prefix}.length, -CSS_VIRTUAL_SUFFIX.length)`,
      `const fileId = resolvePath(REPOSITORY_ROOT, virtualId.slice(${prefix}.length, -CSS_VIRTUAL_SUFFIX.length))`)
  }
  if (result.split('filename: fileId').length !== 4) throw new Error('Expected the three original Client CSS transform filenames')
  return result.replaceAll('filename: fileId', "filename: relative(REPOSITORY_ROOT, fileId).split(sep).join('/')")
}

function once(source, anchor, replacement) {
  if (source.split(anchor).length !== 2) throw new Error(`Missing or ambiguous Harness Client build anchor: ${anchor}`)
  return source.replace(anchor, replacement)
}
