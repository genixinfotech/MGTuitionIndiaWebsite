import { useEffect } from 'react'
import { createPortal } from 'react-dom'

export function AccordionFocusOverlay({
  open,
  onClose,
  label,
}: {
  open: boolean
  onClose: () => void
  label: string
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <button
      type="button"
      aria-label={label}
      className="fixed inset-0 z-[60] bg-charcoal/55 backdrop-blur-sm"
      onClick={onClose}
    />,
    document.body,
  )
}
