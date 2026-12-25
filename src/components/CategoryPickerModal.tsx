import { useEffect, useMemo, useState } from 'react'
import { Check, Search, X } from 'lucide-react'
import type { WallpaperItem } from '../data/wallpapers'

export interface CategoryPickerModalProps {
  categoryName: string
  allWallpapers: readonly WallpaperItem[]
  existingIdsInCategory: ReadonlySet<string>
  isSubmitting: boolean
  onClose: () => void
  onConfirm: (selectedIds: string[]) => void
}

export function CategoryPickerModal({
  categoryName,
  allWallpapers,
  existingIdsInCategory,
  isSubmitting,
  onClose,
  onConfirm,
}: CategoryPickerModalProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [filterText, setFilterText] = useState('')

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isSubmitting, onClose])

  const filteredItems = useMemo(() => {
    const q = filterText.trim().toLowerCase()
    if (!q) return allWallpapers
    return allWallpapers.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.slug.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)),
    )
  }, [allWallpapers, filterText])

  const selectableVisibleIds = useMemo(
    () =>
      filteredItems
        .filter((item) => !existingIdsInCategory.has(item.id))
        .map((item) => item.id),
    [existingIdsInCategory, filteredItems],
  )

  const toggleItem = (id: string) => {
    if (isSubmitting || existingIdsInCategory.has(id)) return
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const handleSelectAll = () => {
    if (isSubmitting) return
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const id of selectableVisibleIds) {
        next.add(id)
      }
      return next
    })
  }

  const handleDeselectAll = () => {
    if (isSubmitting) return
    setSelectedIds(new Set())
  }

  const selectedCount = selectedIds.size
  const allSelectableChosen =
    selectableVisibleIds.length > 0 &&
    selectableVisibleIds.every((id) => selectedIds.has(id))

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Add gallery photos to ${categoryName}`}
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose()
        }
      }}
      className="macos-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div className="macos-frosted-modal flex max-h-[86vh] w-full max-w-[920px] flex-col overflow-hidden rounded-2xl text-white">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <h2 className="text-[15px] font-medium tracking-[-0.01em] text-white">
              Add to {categoryName}
            </h2>
            <span className="rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-neutral-300">
              {selectedCount} selected
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search
                size={13}
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-neutral-400"
              />
              <input
                type="text"
                value={filterText}
                onChange={(event) => setFilterText(event.target.value)}
                placeholder="Filter gallery..."
                className="h-8 w-44 rounded-full border border-white/12 bg-black/35 pr-3 pl-8 text-xs text-white placeholder-neutral-500 outline-none focus:border-white/30 sm:w-56"
              />
            </div>

            <button
              type="button"
              disabled={isSubmitting || selectableVisibleIds.length === 0}
              onClick={allSelectableChosen ? handleDeselectAll : handleSelectAll}
              className="h-8 cursor-pointer rounded-full border border-white/14 bg-white/[0.06] px-3 text-xs font-medium text-neutral-200 transition-colors hover:bg-white/[0.14] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {allSelectableChosen ? 'Deselect All' : 'Select All'}
            </button>

            {selectedCount > 0 && !allSelectableChosen && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleDeselectAll}
                className="h-8 cursor-pointer rounded-full px-2.5 text-xs font-medium text-neutral-400 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40"
              >
                Clear
              </button>
            )}

            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              aria-label="Close picker"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40"
            >
              <X size={14} strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Internal Gallery Grid */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {filteredItems.length === 0 ? (
            <div className="flex h-48 items-center justify-center text-xs text-neutral-400">
              No matching gallery photos
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {filteredItems.map((item) => {
                const alreadyInCategory = existingIdsInCategory.has(item.id)
                const isSelected = selectedIds.has(item.id)

                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={alreadyInCategory || isSubmitting}
                    onClick={() => toggleItem(item.id)}
                    className={`group relative overflow-hidden rounded-[4px] bg-[#0d0d0d] text-left transition-all outline-none ${
                      alreadyInCategory
                        ? 'cursor-not-allowed opacity-45'
                        : isSelected
                          ? 'cursor-pointer ring-2 ring-white'
                          : 'cursor-pointer ring-1 ring-white/10 hover:ring-white/40'
                    }`}
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden">
                      <img
                        src={item.thumbSrc}
                        alt={item.title}
                        loading="lazy"
                        decoding="async"
                        className="block h-full w-full object-cover"
                      />

                      {alreadyInCategory ? (
                        <span className="absolute top-2 left-2 rounded-full border border-white/15 bg-black/75 px-2 py-0.5 text-[10px] font-medium text-white/80 backdrop-blur-sm">
                          In {categoryName}
                        </span>
                      ) : (
                        <span
                          className={`absolute top-2 left-2 flex h-5 w-5 items-center justify-center rounded-full border transition-colors ${
                            isSelected
                              ? 'border-white bg-white text-black'
                              : 'border-white/50 bg-black/55 text-transparent group-hover:border-white'
                          }`}
                        >
                          <Check size={12} strokeWidth={2.75} />
                        </span>
                      )}
                    </div>

                    <div className="truncate bg-black/65 px-2.5 py-1.5 text-[11px] font-medium text-neutral-200">
                      {item.title}
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 px-5 py-3.5">
          <p className="text-xs text-neutral-400">
            Click one or multiple existing photos from All to add to {categoryName}
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="h-8 cursor-pointer rounded-full border border-white/14 bg-white/[0.06] px-3.5 text-xs font-medium text-neutral-200 transition-colors hover:bg-white/[0.12] disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSubmitting || selectedCount === 0}
              onClick={() => onConfirm(Array.from(selectedIds))}
              className="h-8 cursor-pointer rounded-full bg-white px-4 text-xs font-medium text-black transition-colors hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isSubmitting
                ? 'Adding…'
                : selectedCount > 0
                  ? `Add ${selectedCount} ${selectedCount === 1 ? 'Photo' : 'Photos'}`
                  : 'Add'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
