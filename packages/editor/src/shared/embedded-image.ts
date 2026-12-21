const limit = 32 * 1024 * 1024
/** Decode image bytes locally; do not fetch URLs through renderer networking. */
export function embeddedImage(url: string, index = 0): File {
  if (url.length > limit * 4 / 3 + 1024) throw new Error('The embedded image is too large.')
  const match = /^data:(image\/(?:png|jpeg|gif|webp|avif|bmp|svg\+xml))((?:;[^,]*)?),(.*)$/is.exec(url)
  if (!match) throw new Error('Unsupported embedded image.')
  const type = match[1]!.toLowerCase()
  // Percent-encoded binary need not be valid UTF-8. Encode literal Unicode
  // first, preserve existing escapes, then decode each octet exactly once.
  const binary = /;base64(?:;|$)/i.test(match[2]!) ? atob(match[3]!)
    : encodeURI(match[3]!).replace(/%25/g, '%').replace(/%([a-f\d]{2})/gi, (_escape, hex: string) => String.fromCharCode(parseInt(hex, 16)))
  const data = Uint8Array.from(binary, char => char.charCodeAt(0))
  if (!data.length || data.length > limit) throw new Error('The embedded image is empty or too large.')
  return new File([data], 'pasted-image-' + (index + 1) + '.' + (type === 'image/svg+xml' ? 'svg' : type.split('/')[1]), { type })
}
