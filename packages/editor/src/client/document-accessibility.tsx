import { useEffect } from 'react'
import { useBlockNoteContext } from '@blocknote/react'

/** Name the actual editable surface through BlockNote's public shared props. */
export function DocumentAccessibleName({ label }: { label: string }) {
  const setProps = useBlockNoteContext()?.setContentEditableProps
  useEffect(() => {
    setProps?.(previous => ({ ...previous, 'aria-label': label }))
    return () => setProps?.(previous => previous?.['aria-label'] === label
      ? { ...previous, 'aria-label': undefined } : previous)
  }, [label, setProps])
  return null
}
