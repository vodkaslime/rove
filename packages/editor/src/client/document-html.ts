/** Preserve mixed paragraph images for the maintained block importer. Cloning
 * inline ancestors retains emphasis and links without rewriting source files.
 */
export function splitParagraphImages(container: ParentNode) {
  for (const initial of [...container.querySelectorAll('p')]) {
    let paragraph: HTMLParagraphElement | undefined = initial
    while (paragraph) {
      const picture = paragraph.querySelector('img')
      if (!picture || !paragraph.textContent?.trim() && paragraph.querySelectorAll('img').length === 1) break
      const owner = paragraph.ownerDocument, before = owner.createRange(), after = owner.createRange()
      before.selectNodeContents(paragraph); before.setEndBefore(picture)
      after.selectNodeContents(paragraph); after.setStartAfter(picture)
      const leading = paragraph.cloneNode(false) as HTMLParagraphElement, trailing = paragraph.cloneNode(false) as HTMLParagraphElement, media = owner.createElement('p')
      leading.append(before.cloneContents()); trailing.append(after.cloneContents()); media.append(picture.cloneNode(true))
      const populated = (element: HTMLElement) => !!element.textContent?.trim() || !!element.querySelector('img, br')
      paragraph.replaceWith(...(populated(leading) ? [leading] : []), media, ...(populated(trailing) ? [trailing] : []))
      paragraph = populated(trailing) ? trailing : undefined
    }
  }
}
