import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Download, EyeOff, Link2 } from 'lucide-react'

export interface ActionMenuProps {
  onHide: () => void
  onShare: () => void
  onDownload: () => void
  onClose: () => void
  align?: 'left' | 'right'
  triggerRef?: RefObject<HTMLElement | null>
}

export function ActionMenu({
  onHide,
  onShare,
  onDownload,
  onClose,
  align = 'left',
  triggerRef,
}: ActionMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [flipUp, setFlipUp] = useState(false)
  const [resolvedAlign, setResolvedAlign] = useState<'left' | 'right'>(align)

  useLayoutEffect(() => {
    const el = menuRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.bottom > window.innerHeight - 12) {
      setFlipUp(true)
    }
    if (align === 'left' && rect.right > window.innerWidth - 12) {
      setResolvedAlign('right')
    } else if (align === 'right' && rect.left < 12) {
      setResolvedAlign('left')
    }
  }, [align])

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        !(triggerRef?.current && triggerRef.current.contains(target))
      ) {
        onClose()
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown, true)
    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true)
      document.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [onClose, triggerRef])

  return (
    <div
      ref={menuRef}
      role="menu"
      onClick={(event) => event.stopPropagation()}
      className={`absolute z-40 min-w-[150px] rounded-xl border border-white/10 bg-[#161616] py-1.5 shadow-2xl ${
        resolvedAlign === 'right' ? 'right-0' : 'left-0'
      } ${flipUp ? 'bottom-full mb-2' : 'top-full mt-2'}`}
    >
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onHide()
          onClose()
        }}
        className="flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-neutral-200 transition-colors hover:bg-white/[0.08] hover:text-white"
      >
        <EyeOff size={14} strokeWidth={1.75} className="shrink-0 text-neutral-400" />
        <span>Hide</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onShare()
          onClose()
        }}
        className="flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-neutral-200 transition-colors hover:bg-white/[0.08] hover:text-white"
      >
        <Link2 size={14} strokeWidth={1.75} className="shrink-0 text-neutral-400" />
        <span>Share</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onDownload()
          onClose()
        }}
        className="flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-neutral-200 transition-colors hover:bg-white/[0.08] hover:text-white"
      >
        <Download size={14} strokeWidth={1.75} className="shrink-0 text-neutral-400" />
        <span>Download</span>
      </button>
    </div>
  )
}
