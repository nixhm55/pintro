import { type FocusEvent, useState } from 'react'
import { MoreHorizontal } from 'lucide-react'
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
  onSelect: (wallpaper: WallpaperItem) => void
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
  onSelect,
  onToggleSave,
  onToggleMenu,
  onHide,
  onShare,
  onDownload,
}: WallpaperCardProps) {
  const [loaded, setLoaded] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const [isFocused, setIsFocused] = useState(false)

  const handlePreload = () => {
    preloadWallpaperPreview(wallpaper.slug)
  }

  const handleBlur = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsFocused(false)
    }
  }

  const snapshotId = `card-${wallpaper.id}`
  const isGlassEligible =
    loaded && !isDragging && !isDropTarget && (isHovered || isFocused || isMenuOpen)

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
            : ''
      }`}
    >
      <div
        role="button"
        tabIndex={0}
        aria-label={wallpaper.title}
        data-liquid-snapshot={snapshotId}
        onPointerEnter={handlePreload}
        onFocus={handlePreload}
        onTouchStart={handlePreload}
        onClick={() => onSelect(wallpaper)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            onSelect(wallpaper)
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
      </div>

      {!isDragging && (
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
