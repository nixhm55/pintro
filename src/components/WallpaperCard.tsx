import { type FocusEvent, useRef, useState } from 'react'
import { Check, MoreHorizontal } from 'lucide-react'
import type { WallpaperItem } from '../data/wallpapers'
import { preloadWallpaperPreview } from '../utils/wallpaperActions'
import { ActionMenu } from './ActionMenu'
import { LiquidGlassSaveButton } from './LiquidGlassSaveButton'

export interface WallpaperCardProps {
  wallpaper: WallpaperItem
  eager?: boolean
  isSaved: boolean
  isMenuOpen: boolean
  isDragging?: boolean
  isDropTarget?: boolean
  draggable?: boolean
  editMode?: boolean
  isSelected?: boolean
  onSelect: (wallpaper: WallpaperItem) => void
  onToggleSelect?: (wallpaper: WallpaperItem) => void
  onToggleSave: (wallpaper: WallpaperItem) => void
  onToggleMenu: (wallpaperId: string | null) => void
  onHide: (wallpaper: WallpaperItem) => void
  onShare: (wallpaper: WallpaperItem) => void
  onDownload: (wallpaper: WallpaperItem) => void
}

export function WallpaperCard({
  wallpaper,
  eager = false,
  isSaved,
  isMenuOpen,
  isDragging = false,
  isDropTarget = false,
  draggable = false,
  editMode = false,
  isSelected = false,
  onSelect,
  onToggleSelect,
  onToggleSave,
  onToggleMenu,
  onHide,
  onShare,
  onDownload,
}: WallpaperCardProps) {
  const [loaded, setLoaded] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const [isFocused, setIsFocused] = useState(false)
  const menuButtonRef = useRef<HTMLButtonElement>(null)

  const handlePreload = () => {
    const queryIdx = wallpaper.thumbSrc.indexOf('?')
    const versionQuery = queryIdx >= 0 ? wallpaper.thumbSrc.slice(queryIdx) : ''
    preloadWallpaperPreview(wallpaper.slug, versionQuery)
  }

  const handleBlur = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsFocused(false)
    }
  }

  const handleCardActivate = () => {
    if (editMode) {
      onToggleSelect?.(wallpaper)
      return
    }
    onSelect(wallpaper)
  }

  const snapshotId = `card-${wallpaper.id}`
  const isGlassEligible =
    !editMode &&
    loaded &&
    !isDragging &&
    !isDropTarget &&
    (isHovered || isFocused || isMenuOpen)

  return (
    <article
      data-liquid-card={snapshotId}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsFocused(true)}
      onBlur={handleBlur}
      className={`group relative w-full select-none rounded-[2px] transition-[transform,box-shadow,opacity] duration-150 ${isMenuOpen ? 'z-30' : isDropTarget ? 'z-20' : ''} ${
        isDragging
          ? 'opacity-30 ring-1 ring-white/25'
          : isDropTarget
            ? 'scale-[0.985] ring-2 ring-white shadow-[0_0_24px_rgba(255,255,255,0.35)]'
            : editMode && isSelected
              ? 'ring-2 ring-white'
              : ''
      }`}
    >
      <div
        role="button"
        tabIndex={0}
        aria-label={editMode ? `Select ${wallpaper.title}` : wallpaper.title}
        aria-pressed={editMode ? isSelected : undefined}
        data-liquid-snapshot={snapshotId}
        onPointerEnter={handlePreload}
        onFocus={handlePreload}
        onTouchStart={handlePreload}
        onClick={handleCardActivate}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            handleCardActivate()
          }
        }}
        style={{ aspectRatio: `${wallpaper.width} / ${wallpaper.height}` }}
        className={`relative w-full overflow-hidden rounded-[2px] bg-[#0d0d0d] outline-none ${
          draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
        }`}
      >
        <img
          src={wallpaper.thumbSrc}
          alt={wallpaper.title}
          width={wallpaper.width}
          height={wallpaper.height}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          className={`block h-full w-full object-cover transition-opacity duration-300 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {isDropTarget && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-white/[0.10]"
          />
        )}

        {editMode && isSelected && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-white/[0.12]"
          />
        )}

        {!editMode && (
          <div
            data-liquid-ignore=""
            className={`pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/55 via-black/15 to-transparent transition-opacity duration-150 ${
              isDragging || isDropTarget
                ? 'opacity-0'
                : isMenuOpen
                  ? 'opacity-100'
                  : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
            }`}
          />
        )}
      </div>

      {editMode && !isDragging && (
        <div className="pointer-events-none absolute top-2.5 left-2.5 z-20">
          <span
            className={`flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${
              isSelected
                ? 'border-white bg-white text-black shadow-md'
                : 'border-white/55 bg-black/55 text-transparent backdrop-blur-sm group-hover:border-white'
            }`}
          >
            <Check size={13} strokeWidth={2.75} />
          </span>
        </div>
      )}

      {!editMode && !isDragging && (
        <div
          data-liquid-ignore=""
          className={`pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between p-2.5 ${
            isMenuOpen
              ? 'opacity-100'
              : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
          }`}
        >
          <div className="pointer-events-auto relative z-20">
            <button
              ref={menuButtonRef}
              type="button"
              aria-label={`More actions for ${wallpaper.title}`}
              aria-haspopup="menu"
              aria-expanded={isMenuOpen}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation()
                onToggleMenu(isMenuOpen ? null : wallpaper.id)
              }}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-md transition-colors hover:bg-black/85"
            >
              <MoreHorizontal size={16} strokeWidth={2} />
            </button>

            {isMenuOpen && (
              <ActionMenu
                align="left"
                triggerRef={menuButtonRef}
                onHide={() => onHide(wallpaper)}
                onShare={() => onShare(wallpaper)}
                onDownload={() => onDownload(wallpaper)}
                onClose={() => onToggleMenu(null)}
              />
            )}
          </div>

          <LiquidGlassSaveButton
            isSaved={isSaved}
            active={isGlassEligible}
            snapshotSelector={`[data-liquid-snapshot="${snapshotId}"]`}
            anchorSelector={`[data-liquid-card="${snapshotId}"]`}
            zIndex={20}
            className="pointer-events-auto"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation()
              onToggleSave(wallpaper)
            }}
          />
        </div>
      )}
    </article>
  )
}
