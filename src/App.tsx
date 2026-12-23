import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Footer } from './components/Footer'
import { Header } from './components/Header'
import { LocalUploadModal } from './components/LocalUploadModal'
import { Toast, type ToastMessage } from './components/Toast'
import { WallpaperDetail } from './components/WallpaperDetail'
import { WallpaperGrid } from './components/WallpaperGrid'
import {
  INITIAL_LAYOUT_CONFIG,
  sortWallpapersByOrder,
  WALLPAPERS,
  type WallpaperItem,
} from './data/wallpapers'
import {
  computeTarget4KDimensions,
  type DownloadWallpaperOptions,
  downloadWallpaper,
  shareWallpaper,
} from './utils/wallpaperActions'

const SAVED_STORAGE_KEY = 'pintro:saved-wallpapers'
const IS_DEV = import.meta.env.DEV
const IS_LOCALHOST_DEV =
  IS_DEV &&
  typeof window !== 'undefined' &&
  ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function getTokenVariants(token: string): string[] {
  const variants = [token]
  if (token.length > 4 && token.endsWith('ies')) {
    variants.push(`${token.slice(0, -3)}y`)
  } else if (token.length > 3 && token.endsWith('es')) {
    variants.push(token.slice(0, -2))
    variants.push(token.slice(0, -1))
  } else if (token.length > 3 && token.endsWith('s')) {
    variants.push(token.slice(0, -1))
  }
  return variants
}

function readInitialSavedIds(): Set<string> {
  if (typeof window === 'undefined') return new Set()
  try {
    const raw = window.localStorage.getItem(SAVED_STORAGE_KEY)
    if (!raw) return new Set()
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((item): item is string => typeof item === 'string'))
    }
  } catch {
    // Ignore storage read failures
  }
  return new Set()
}

function getSlugFromUrl(): string | null {
  if (typeof window === 'undefined') return null
  const params = new URLSearchParams(window.location.search)
  const slug = params.get('w')
  return slug && slug.trim().length > 0 ? slug.trim() : null
}

function setSlugInUrl(slug: string | null, replace = false): void {
  const url = new URL(window.location.href)
  if (slug) {
    url.searchParams.set('w', slug)
  } else {
    url.searchParams.delete('w')
  }
  const nextUrl = `${url.pathname}${url.search}${url.hash}`
  if (replace) {
    window.history.replaceState({ slug }, '', nextUrl)
  } else {
    window.history.pushState({ slug }, '', nextUrl)
  }
}

async function persistLayoutConfig(order: readonly string[], locked: boolean): Promise<boolean> {
  if (!IS_DEV) return false
  try {
    const response = await fetch('/__pintro/fix-layout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order, locked }),
    })
    return response.ok
  } catch {
    return false
  }
}

export function App() {
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [activeTag, setActiveTag] = useState<string>('All')
  const [activeSlug, setActiveSlug] = useState<string | null>(() => getSlugFromUrl())
  const [savedIds, setSavedIds] = useState<Set<string>>(() => readInitialSavedIds())
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => new Set())
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const [catalog, setCatalog] = useState<readonly WallpaperItem[]>(() => WALLPAPERS)
  const [order, setOrder] = useState<string[]>(() => WALLPAPERS.map((item) => item.id))
  const [isLocked, setIsLocked] = useState<boolean>(() =>
    IS_DEV ? INITIAL_LAYOUT_CONFIG.locked : true,
  )
  const [isFixing, setIsFixing] = useState<boolean>(false)
  const [isUploadModalOpen, setIsUploadModalOpen] = useState<boolean>(false)

  const gridScrollYRef = useRef<number>(0)
  const toastTimerRef = useRef<number | null>(null)

  const showToast = useCallback(
    (
      text: string,
      options?: { actionLabel?: string; onAction?: () => void; durationMs?: number },
    ) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current)
      }
      setToast({
        id: Date.now(),
        text,
        actionLabel: options?.actionLabel,
        onAction: options?.onAction,
      })
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null)
        toastTimerRef.current = null
      }, options?.durationMs ?? 3600)
    },
    [],
  )

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    try {
      window.localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify([...savedIds]))
    } catch {
      // Ignore storage write failures
    }
  }, [savedIds])

  useEffect(() => {
    const handlePopState = () => {
      setActiveSlug(getSlugFromUrl())
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  // Hidden dev-only re-unlock escape hatch (Shift + Alt + E)
  useEffect(() => {
    if (!IS_DEV) return

    const handleKeyDown = (event: KeyboardEvent) => {
      const activeTagEl = document.activeElement?.tagName
      if (activeTagEl === 'INPUT' || activeTagEl === 'TEXTAREA') return

      if (
        event.shiftKey &&
        event.altKey &&
        (event.code === 'KeyE' || event.key.toLowerCase() === 'e')
      ) {
        event.preventDefault()
        setIsLocked((prevLocked) => {
          if (!prevLocked) return prevLocked
          void persistLayoutConfig(order, false)
          showToast('Arrange mode unlocked')
          return false
        })
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [order, showToast])

  // Hidden localhost-only bulk lossless upload modal (Option + Shift + S)
  useEffect(() => {
    if (!IS_LOCALHOST_DEV) return

    const handleUploadShortcut = (event: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.isContentEditable)
      ) {
        return
      }

      if (event.altKey && event.shiftKey && event.code === 'KeyS') {
        event.preventDefault()
        setIsUploadModalOpen((prev) => !prev)
      }
    }

    window.addEventListener('keydown', handleUploadShortcut)
    return () => window.removeEventListener('keydown', handleUploadShortcut)
  }, [])

  const handleLocalUploaded = useCallback((item: WallpaperItem) => {
    setCatalog((prev) => {
      if (prev.some((existing) => existing.id === item.id)) return prev
      return [...prev, item]
    })
    setOrder((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]))
  }, [])

  const orderedWallpapers = useMemo(
    () => sortWallpapersByOrder(catalog, order),
    [catalog, order],
  )

  const filteredWallpapers = useMemo(() => {
    const normalizedQuery = normalizeSearchText(searchQuery)
    const tokens = normalizedQuery.split(/\s+/).filter(Boolean)
    const normalizedActiveTag = activeTag === 'All' ? null : normalizeSearchText(activeTag)

    return orderedWallpapers.filter((wallpaper) => {
      if (hiddenIds.has(wallpaper.id)) return false

      if (normalizedActiveTag) {
        const hasExactTag = wallpaper.tags.some(
          (tag) => normalizeSearchText(tag) === normalizedActiveTag,
        )
        if (!hasExactTag) return false
      }

      if (tokens.length === 0) return true

      const searchable = normalizeSearchText(
        `${wallpaper.title} ${wallpaper.slug.replace(/-/g, ' ')} ${wallpaper.tags.join(' ')}`,
      )

      return tokens.every((token) => {
        const variants = getTokenVariants(token)
        return variants.some((variant) => {
          const wordStartPattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(variant)}`)
          return wordStartPattern.test(searchable)
        })
      })
    })
  }, [orderedWallpapers, searchQuery, activeTag, hiddenIds])

  const activeWallpaper = useMemo(() => {
    if (!activeSlug) return null
    return (
      orderedWallpapers.find((item) => item.slug === activeSlug && !hiddenIds.has(item.id)) ?? null
    )
  }, [activeSlug, orderedWallpapers, hiddenIds])

  const isArrangeActive =
    IS_DEV &&
    !isLocked &&
    !activeWallpaper &&
    searchQuery.trim().length === 0 &&
    activeTag === 'All'

  const handleReorder = useCallback((visibleReorderedIds: string[]) => {
    setOrder((prevOrder) => {
      const visibleSet = new Set(visibleReorderedIds)
      let cursor = 0
      return prevOrder.map((id) =>
        visibleSet.has(id) ? visibleReorderedIds[cursor++] : id,
      )
    })
  }, [])

  const handleFixLayout = useCallback(() => {
    if (!IS_DEV || isFixing) return
    setIsFixing(true)
    void persistLayoutConfig(order, true).then((ok) => {
      setIsFixing(false)
      if (ok) {
        setIsLocked(true)
        showToast('Layout fixed permanently')
      } else {
        showToast('Could not save layout')
      }
    })
  }, [isFixing, order, showToast])

  const handleHomeReset = useCallback(() => {
    setSearchQuery('')
    setActiveTag('All')
    if (activeSlug) {
      setActiveSlug(null)
      setSlugInUrl(null)
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [activeSlug])

  const handleSelectHeaderTag = useCallback(
    (tag: string) => {
      setActiveTag((prev) => {
        if (tag === 'All') return 'All'
        return prev === tag ? 'All' : tag
      })
      if (activeSlug) {
        setActiveSlug(null)
        setSlugInUrl(null)
      }
      window.scrollTo({ top: 0, behavior: 'instant' })
    },
    [activeSlug],
  )


  const handleOpenWallpaper = useCallback(
    (wallpaper: WallpaperItem) => {
      if (!activeSlug) {
        const maxScrollY = Math.max(
          0,
          document.documentElement.scrollHeight - window.innerHeight,
        )
        gridScrollYRef.current = Math.min(Math.max(window.scrollY, 0), maxScrollY)
      }
      setActiveSlug(wallpaper.slug)
      setSlugInUrl(wallpaper.slug)
      window.scrollTo({ top: 0, behavior: 'instant' })
    },
    [activeSlug],
  )

  const handleBackToGrid = useCallback(() => {
    setActiveSlug(null)
    setSlugInUrl(null)
    const restoreY = gridScrollYRef.current
    requestAnimationFrame(() => {
      window.scrollTo({ top: restoreY, behavior: 'instant' })
    })
  }, [])

  const handleSearchChange = useCallback(
    (nextValue: string) => {
      setSearchQuery(nextValue)
      if (activeSlug) {
        setActiveSlug(null)
        setSlugInUrl(null, true)
        window.scrollTo({ top: 0, behavior: 'instant' })
      }
    },
    [activeSlug],
  )

  const handleSelectDetailTag = useCallback((tag: string) => {
    setActiveTag('All')
    setSearchQuery(tag)
    setActiveSlug(null)
    setSlugInUrl(null)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  const handleToggleSave = useCallback((wallpaper: WallpaperItem) => {
    setSavedIds((prev) => {
      const next = new Set(prev)
      if (next.has(wallpaper.id)) {
        next.delete(wallpaper.id)
      } else {
        next.add(wallpaper.id)
      }
      return next
    })
  }, [])

  const handleHide = useCallback(
    (wallpaper: WallpaperItem) => {
      setHiddenIds((prev) => {
        const next = new Set(prev)
        next.add(wallpaper.id)
        return next
      })

      if (activeSlug === wallpaper.slug) {
        setActiveSlug(null)
        setSlugInUrl(null, true)
      }

      showToast('Wallpaper hidden', {
        actionLabel: 'Undo',
        onAction: () => {
          setHiddenIds((prev) => {
            const next = new Set(prev)
            next.delete(wallpaper.id)
            return next
          })
        },
      })
    },
    [activeSlug, showToast],
  )

  const handleShare = useCallback(
    (wallpaper: WallpaperItem) => {
      void shareWallpaper(wallpaper).then((copied) => {
        showToast(copied ? 'Link copied' : 'Unable to copy link')
      })
    },
    [showToast],
  )

  const handleDownload = useCallback(
    (wallpaper: WallpaperItem, options?: DownloadWallpaperOptions) => {
      const flipped = Boolean(options?.flipped)
      const { isUpscaled } = computeTarget4KDimensions(wallpaper.width, wallpaper.height)

      if (!flipped && !isUpscaled) {
        void downloadWallpaper(wallpaper)
        return
      }

      showToast(flipped ? 'Preparing flipped 4K PNG...' : 'Preparing 4K PNG...', {
        durationMs: 25000,
      })
      void downloadWallpaper(wallpaper, { flipped }).then((ok) => {
        if (flipped) {
          showToast(ok ? 'Flipped 4K PNG ready' : 'Unable to prepare flipped PNG')
        } else {
          showToast(ok ? '4K PNG ready' : 'Unable to prepare 4K PNG')
        }
      })
    },
    [showToast],
  )

  return (
    <main className="flex min-h-screen w-full flex-col bg-black">
      <Header
        searchQuery={searchQuery}
        activeTag={activeTag}
        showTagBar={!activeWallpaper}
        onSearchChange={handleSearchChange}
        onSelectTag={handleSelectHeaderTag}
        onHomeReset={handleHomeReset}
      />

      <div className="flex-1">
        {activeWallpaper ? (
          <WallpaperDetail
            wallpaper={activeWallpaper}
            allVisibleWallpapers={orderedWallpapers.filter((item) => !hiddenIds.has(item.id))}
            savedIds={savedIds}
            onBack={handleBackToGrid}
            onSelectWallpaper={handleOpenWallpaper}
            onSelectTag={handleSelectDetailTag}
            onToggleSave={handleToggleSave}
            onHide={handleHide}
            onShare={handleShare}
            onDownload={handleDownload}
          />
        ) : filteredWallpapers.length > 0 ? (
          <WallpaperGrid
            wallpapers={filteredWallpapers}
            savedIds={savedIds}
            onSelect={handleOpenWallpaper}
            onToggleSave={handleToggleSave}
            onHide={handleHide}
            onShare={handleShare}
            onDownload={handleDownload}
            draggable={isArrangeActive}
            onReorder={handleReorder}
          />
        ) : (
          <div className="flex min-h-[60vh] w-full items-center justify-center px-4">
            <p className="text-sm text-neutral-500">No wallpapers found</p>
          </div>
        )}
      </div>

      <Footer
        showUpper={
          activeTag === 'All' && searchQuery.trim().length === 0 && !activeWallpaper
        }
      />

      {IS_DEV && !isLocked && !activeWallpaper && (
        <div className="fixed right-6 bottom-6 z-50 flex items-center gap-2.5">
          {searchQuery.trim().length === 0 && activeTag === 'All' && (
            <span className="hidden rounded-full border border-white/10 bg-[#141414]/90 px-3.5 py-2 text-xs text-neutral-400 backdrop-blur-md sm:inline-block">
              Drag to arrange
            </span>
          )}
          <button
            type="button"
            disabled={isFixing}
            onClick={handleFixLayout}
            className="h-10 cursor-pointer rounded-full bg-white px-5 text-sm font-medium text-black shadow-2xl transition-all hover:bg-neutral-200 disabled:cursor-wait disabled:opacity-70"
          >
            {isFixing ? 'Fixing...' : 'Fix'}
          </button>
        </div>
      )}

      {IS_LOCALHOST_DEV && isUploadModalOpen && (
        <LocalUploadModal
          onClose={() => setIsUploadModalOpen(false)}
          onUploaded={handleLocalUploaded}
        />
      )}

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </main>
  )
}

export default App
