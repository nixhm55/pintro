import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronLeft, Info, MoreHorizontal } from 'lucide-react'
import type { WallpaperItem } from '../data/wallpapers'
import {
  type DownloadWallpaperOptions,
  getDisplayMetadata,
  getFullPreviewUrl,
  getRelatedWallpapers,
} from '../utils/wallpaperActions'
import { ActionMenu } from './ActionMenu'
import { WallpaperGrid } from './WallpaperGrid'

function HorizontalFlipIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <line
        x1="12"
        y1="3.5"
        x2="12"
        y2="20.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeDasharray="2 2.5"
        opacity="0.7"
      />
      <path
        d="M9 6.25L4 17.75H9V6.25Z"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
      <path
        d="M15 6.25L20 17.75H15V6.25Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export interface WallpaperDetailProps {
  wallpaper: WallpaperItem
  allVisibleWallpapers: readonly WallpaperItem[]
  savedIds: ReadonlySet<string>
  onBack: () => void
  onSelectWallpaper: (wallpaper: WallpaperItem) => void
  onSelectTag: (tag: string) => void
  onToggleSave: (wallpaper: WallpaperItem) => void
  onHide: (wallpaper: WallpaperItem) => void
  onShare: (wallpaper: WallpaperItem) => void
  onDownload: (wallpaper: WallpaperItem, options?: DownloadWallpaperOptions) => void
}

export function WallpaperDetail({
  wallpaper,
  allVisibleWallpapers,
  savedIds,
  onBack,
  onSelectWallpaper,
  onSelectTag,
  onToggleSave,
  onHide,
  onShare,
  onDownload,
}: WallpaperDetailProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [flippedWallpaperId, setFlippedWallpaperId] = useState<string | null>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const infoPopoverRef = useRef<HTMLDivElement>(null)
  const infoButtonRef = useRef<HTMLButtonElement>(null)

  const fullPreviewUrl = getFullPreviewUrl(wallpaper)
  const isSaved = savedIds.has(wallpaper.id)
  const isFlipped = flippedWallpaperId === wallpaper.id

  const relatedWallpapers = useMemo(
    () => getRelatedWallpapers(wallpaper, allVisibleWallpapers),
    [wallpaper, allVisibleWallpapers],
  )

  useEffect(() => {
    if (!infoOpen) return

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (
        infoPopoverRef.current &&
        !infoPopoverRef.current.contains(target) &&
        infoButtonRef.current &&
        !infoButtonRef.current.contains(target)
      ) {
        setInfoOpen(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown, true)
    return () => document.removeEventListener('pointerdown', handlePointerDown, true)
  }, [infoOpen])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName
      const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA'

      if (event.key === 'Escape') {
        if (isTyping) return
        if (menuOpen) {
          setMenuOpen(false)
          return
        }
        if (infoOpen) {
          setInfoOpen(false)
          return
        }
        onBack()
        return
      }

      if (isTyping) return

      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        const currentIndex = allVisibleWallpapers.findIndex((item) => item.id === wallpaper.id)
        if (currentIndex === -1 || allVisibleWallpapers.length <= 1) return

        event.preventDefault()
        const delta = event.key === 'ArrowRight' ? 1 : -1
        const nextIndex = (currentIndex + delta + allVisibleWallpapers.length) % allVisibleWallpapers.length
        setMenuOpen(false)
        setInfoOpen(false)
        setFlippedWallpaperId(null)
        onSelectWallpaper(allVisibleWallpapers[nextIndex])
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [allVisibleWallpapers, infoOpen, menuOpen, onBack, onSelectWallpaper, wallpaper.id])

  const { resolutionLabel, aspectRatioLabel, formatLabel } = useMemo(
    () => getDisplayMetadata(wallpaper),
    [wallpaper],
  )

  const stageBoxStyle = {
    aspectRatio: `${wallpaper.width} / ${wallpaper.height}`,
    '--ar': wallpaper.aspectRatio,
  } as CSSProperties

  const tooltipClass =
    'action-tooltip absolute top-full z-30 mt-2 whitespace-nowrap rounded-lg border border-white/10 bg-[#161616]/95 px-2.5 py-1 text-[11px] font-medium tracking-[-0.01em] text-neutral-100 shadow-lg backdrop-blur-md'

  return (
    <div className="w-full bg-black">
      <div className="mx-auto flex w-full items-center justify-between bg-black px-5 pt-2 pb-2 sm:px-8 md:px-12">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to gallery"
          className="flex h-8 cursor-pointer items-center gap-1 rounded-full pr-3 pl-2 text-xs font-medium text-neutral-300 transition-colors hover:bg-white/[0.07] hover:text-white"
        >
          <ChevronLeft size={18} strokeWidth={1.75} />
          <span>Back</span>
        </button>

        <div className="flex items-center gap-2.5">
          <div className="group relative">
            <button
              type="button"
              aria-label={isSaved ? 'Saved' : 'Save'}
              aria-pressed={isSaved}
              onClick={() => onToggleSave(wallpaper)}
              className={`flex h-8 cursor-pointer items-center justify-center rounded-full border px-3.5 text-xs font-medium text-white transition-colors ${
                isSaved
                  ? 'border-white/25 bg-[#222222] hover:border-white/35 hover:bg-[#2a2a2a]'
                  : 'border-white/[0.08] bg-[#141414] hover:border-white/15 hover:bg-[#1e1e1e]'
              }`}
            >
              <span className="inline-flex items-center gap-1">
                {isSaved && <Check size={12} strokeWidth={2.5} />}
                <span>{isSaved ? 'Saved' : 'Save'}</span>
              </span>
            </button>
            <span
              role="tooltip"
              className={`${tooltipClass} left-1/2 -translate-x-1/2`}
            >
              {isSaved ? 'Saved' : 'Save'}
            </span>
          </div>

          <div className="group relative">
            <button
              type="button"
              aria-label={isFlipped ? 'Reset flip' : 'Flip horizontally'}
              aria-pressed={isFlipped}
              onClick={() =>
                setFlippedWallpaperId((prev) => (prev === wallpaper.id ? null : wallpaper.id))
              }
              className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition-colors ${
                isFlipped
                  ? 'border-white bg-white text-black hover:bg-neutral-200'
                  : 'border-white/[0.08] bg-[#141414] text-neutral-200 hover:border-white/15 hover:bg-[#1e1e1e] hover:text-white'
              }`}
            >
              <HorizontalFlipIcon />
            </button>
            <span role="tooltip" className={`${tooltipClass} left-1/2 -translate-x-1/2`}>
              {isFlipped ? 'Reset flip' : 'Flip horizontally'}
            </span>
          </div>

          <div className="group relative">
            <button
              ref={menuButtonRef}
              type="button"
              aria-label="More options"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => {
                setInfoOpen(false)
                setMenuOpen((prev) => !prev)
              }}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/[0.08] bg-[#141414] text-neutral-200 transition-colors hover:border-white/15 hover:bg-[#1e1e1e] hover:text-white"
            >
              <MoreHorizontal size={16} strokeWidth={1.75} />
            </button>
            {!menuOpen && (
              <span role="tooltip" className={`${tooltipClass} right-0`}>
                More options
              </span>
            )}

            {menuOpen && (
              <ActionMenu
                align="right"
                triggerRef={menuButtonRef}
                onHide={() => onHide(wallpaper)}
                onShare={() => onShare(wallpaper)}
                onDownload={() => onDownload(wallpaper, { flipped: isFlipped })}
                onClose={() => setMenuOpen(false)}
              />
            )}
          </div>

          <div className="group relative">
            <button
              ref={infoButtonRef}
              type="button"
              aria-label="Image info"
              aria-expanded={infoOpen}
              onClick={() => {
                setMenuOpen(false)
                setInfoOpen((prev) => !prev)
              }}
              className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition-colors ${
                infoOpen
                  ? 'border-white/25 bg-[#222222] text-white'
                  : 'border-white/[0.08] bg-[#141414] text-neutral-200 hover:border-white/15 hover:bg-[#1e1e1e] hover:text-white'
              }`}
            >
              <Info size={16} strokeWidth={1.75} />
            </button>
            {!infoOpen && (
              <span role="tooltip" className={`${tooltipClass} right-0`}>
                Image info
              </span>
            )}

            {infoOpen && (
              <div
                ref={infoPopoverRef}
                role="dialog"
                aria-label="Wallpaper details"
                className="absolute right-0 top-full z-40 mt-2 w-72 rounded-2xl border border-white/10 bg-[#141414]/95 p-4 shadow-2xl backdrop-blur-xl sm:w-80"
              >
                <h2 className="text-sm font-medium text-white">{wallpaper.title}</h2>

                <dl className="mt-3 space-y-2 border-t border-white/[0.08] pt-3 text-xs">
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-neutral-500">Category</dt>
                    <dd className="font-medium text-neutral-200">{wallpaper.category}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-neutral-500">Resolution</dt>
                    <dd className="font-medium text-neutral-200">{resolutionLabel}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-neutral-500">Aspect Ratio</dt>
                    <dd className="font-medium text-neutral-200">{aspectRatioLabel}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-neutral-500">Format</dt>
                    <dd className="font-medium text-neutral-200">{formatLabel}</dd>
                  </div>
                </dl>

                {wallpaper.tags.length > 0 && (
                  <div className="mt-3.5 border-t border-white/[0.08] pt-3">
                    <div className="flex flex-wrap gap-1.5">
                      {wallpaper.tags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => {
                            setInfoOpen(false)
                            onSelectTag(tag)
                          }}
                          className="cursor-pointer rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] text-neutral-300 transition-colors hover:border-white/20 hover:bg-white/[0.1] hover:text-white"
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <section
        aria-label={wallpaper.title}
        className="flex min-h-[calc(100vh-130px)] w-full items-center justify-center px-5 py-3 sm:px-8 sm:py-4 md:px-12"
      >
        <div
          style={stageBoxStyle}
          className="relative w-[min(90vw,1520px,calc(78vh*var(--ar)))] overflow-hidden rounded-[2px] bg-[#0a0a0a] sm:w-[min(88vw,1520px,calc(82vh*var(--ar)))]"
        >
          <img
            key={fullPreviewUrl}
            src={fullPreviewUrl}
            alt={wallpaper.title}
            width={wallpaper.width}
            height={wallpaper.height}
            fetchPriority="high"
            decoding="sync"
            style={{ transform: isFlipped ? 'scaleX(-1)' : 'scaleX(1)' }}
            className="block h-full w-full object-contain transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
          />
        </div>
      </section>

      {relatedWallpapers.length > 0 && (
        <div className="pt-8 sm:pt-12">
          <div className="px-4 pb-3 sm:px-6">
            <p className="text-xs font-medium text-neutral-500">Related</p>
          </div>
          <WallpaperGrid
            wallpapers={relatedWallpapers}
            savedIds={savedIds}
            onSelect={(next) => {
              setMenuOpen(false)
              setInfoOpen(false)
              setFlippedWallpaperId(null)
              onSelectWallpaper(next)
            }}
            onToggleSave={onToggleSave}
            onHide={onHide}
            onShare={onShare}
            onDownload={(item) => onDownload(item)}
            eagerCount={0}
          />
        </div>
      )}
    </div>
  )
}
