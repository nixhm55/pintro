import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CategoryPickerModal } from './components/CategoryPickerModal'
import { Footer } from './components/Footer'
import { Header } from './components/Header'
import { LocalUploadModal } from './components/LocalUploadModal'
import { WallpaperDetail } from './components/WallpaperDetail'
import { WallpaperGrid } from './components/WallpaperGrid'
import {
  INITIAL_LAYOUT_CONFIG,
  sortWallpapersByOrder,
  WALLPAPERS,
  type WallpaperItem,
} from './data/wallpapers'
import {
  getSearchSuggestions,
  normalizeSearchText,
  type SearchSuggestion,
  searchWallpapers,
} from './utils/searchEngine'
import {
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
  if (!IS_LOCALHOST_DEV) return false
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
  const [catalog, setCatalog] = useState<readonly WallpaperItem[]>(() => WALLPAPERS)
  const [order, setOrder] = useState<string[]>(() => WALLPAPERS.map((item) => item.id))
  const [isLocked, setIsLocked] = useState<boolean>(() =>
    IS_LOCALHOST_DEV ? INITIAL_LAYOUT_CONFIG.locked : true,
  )
  const [isFixing, setIsFixing] = useState<boolean>(false)
  const [isUploadModalOpen, setIsUploadModalOpen] = useState<boolean>(false)

  // Localhost-only context-aware Edit/Manage mode state
  const [isEditMode, setIsEditMode] = useState<boolean>(false)
  const [editSelectedIds, setEditSelectedIds] = useState<Set<string>>(() => new Set())
  const [isMutating, setIsMutating] = useState<boolean>(false)
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState<boolean>(false)
  const [isCategoryPickerOpen, setIsCategoryPickerOpen] = useState<boolean>(false)

  const gridScrollYRef = useRef<number>(0)
  const replaceInputRef = useRef<HTMLInputElement | null>(null)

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

  // Localhost-only admin shortcuts:
  // Option + Shift + A -> Add New Photo (LocalUploadModal)
  // Option + Shift + R -> Rearrange Mode (Drag-and-drop + Fix)
  // Option + Shift + E -> Context-Aware Edit/Manage Mode
  useEffect(() => {
    if (!IS_LOCALHOST_DEV) return

    const handleAdminShortcuts = (event: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.isContentEditable)
      ) {
        return
      }

      if (
        event.key === 'Escape' &&
        isEditMode &&
        !isDeleteConfirmOpen &&
        !isCategoryPickerOpen &&
        !isMutating
      ) {
        event.preventDefault()
        setIsEditMode(false)
        setEditSelectedIds(new Set())
        return
      }

      if (!event.altKey || !event.shiftKey) return

      // Option + Shift + A: Add New Photo
      if (event.code === 'KeyA') {
        event.preventDefault()
        setIsUploadModalOpen((prev) => !prev)
        return
      }

      // Option + Shift + R: Rearrange Mode
      if (event.code === 'KeyR') {
        event.preventDefault()
        setIsEditMode(false)
        setEditSelectedIds(new Set())
        setIsDeleteConfirmOpen(false)
        setIsCategoryPickerOpen(false)
        setIsLocked((prevLocked) => {
          if (!prevLocked) return prevLocked
          void persistLayoutConfig(order, false)
          return false
        })
        return
      }

      // Option + Shift + E: Context-Aware Edit/Manage Mode
      if (event.code === 'KeyE') {
        event.preventDefault()
        if (activeSlug) {
          setActiveSlug(null)
          setSlugInUrl(null)
        }
        setIsLocked(true)
        setIsUploadModalOpen(false)
        setIsDeleteConfirmOpen(false)
        setIsCategoryPickerOpen(false)
        setEditSelectedIds(new Set())
        setIsEditMode((prev) => !prev)
      }
    }

    window.addEventListener('keydown', handleAdminShortcuts)
    return () => window.removeEventListener('keydown', handleAdminShortcuts)
  }, [
    activeSlug,
    isCategoryPickerOpen,
    isDeleteConfirmOpen,
    isEditMode,
    isMutating,
    order,
  ])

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

  const visibleCatalog = useMemo(
    () => orderedWallpapers.filter((wallpaper) => !hiddenIds.has(wallpaper.id)),
    [orderedWallpapers, hiddenIds],
  )

  const filteredWallpapers = useMemo(() => {
    const normalizedActiveTag = activeTag === 'All' ? null : normalizeSearchText(activeTag)
    const tagFiltered = normalizedActiveTag
      ? visibleCatalog.filter((wallpaper) =>
          wallpaper.tags.some((tag) => normalizeSearchText(tag) === normalizedActiveTag),
        )
      : visibleCatalog

    if (searchQuery.trim().length === 0) return tagFiltered
    return searchWallpapers(tagFiltered, searchQuery)
  }, [visibleCatalog, searchQuery, activeTag])

  const searchSuggestions = useMemo(
    () => getSearchSuggestions(visibleCatalog, searchQuery, 6),
    [visibleCatalog, searchQuery],
  )

  const activeWallpaper = useMemo(() => {
    if (!activeSlug) return null
    return (
      orderedWallpapers.find((item) => item.slug === activeSlug && !hiddenIds.has(item.id)) ?? null
    )
  }, [activeSlug, orderedWallpapers, hiddenIds])

  const existingIdsInActiveCategory = useMemo(() => {
    if (activeTag === 'All') return new Set<string>()
    const normalizedTag = normalizeSearchText(activeTag)
    const ids = new Set<string>()
    for (const item of orderedWallpapers) {
      if (item.tags.some((tag) => normalizeSearchText(tag) === normalizedTag)) {
        ids.add(item.id)
      }
    }
    return ids
  }, [activeTag, orderedWallpapers])

  const isArrangeActive =
    IS_LOCALHOST_DEV &&
    !isLocked &&
    !isEditMode &&
    !activeWallpaper &&
    searchQuery.trim().length === 0 &&
    activeTag === 'All'

  const handleToggleEditSelect = useCallback((wallpaper: WallpaperItem) => {
    setEditSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(wallpaper.id)) {
        next.delete(wallpaper.id)
      } else {
        next.add(wallpaper.id)
      }
      return next
    })
  }, [])

  const handleConfirmDelete = useCallback(async () => {
    if (!IS_LOCALHOST_DEV || isMutating || editSelectedIds.size === 0) return
    const ids = Array.from(editSelectedIds)
    setIsMutating(true)
    try {
      const response = await fetch('/__pintro/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      })
      const payload = (await response.json()) as {
        ok?: boolean
        deletedIds?: string[]
        tigrisSynced?: boolean
        error?: string
      }
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error ?? 'Delete failed')
      }

      const deletedSet = new Set(payload.deletedIds ?? ids)
      setCatalog((prev) => prev.filter((item) => !deletedSet.has(item.id)))
      setOrder((prev) => prev.filter((id) => !deletedSet.has(id)))
      setSavedIds((prev) => {
        const next = new Set(prev)
        for (const id of deletedSet) next.delete(id)
        return next
      })
      setHiddenIds((prev) => {
        const next = new Set(prev)
        for (const id of deletedSet) next.delete(id)
        return next
      })
      setEditSelectedIds(new Set())
      setIsDeleteConfirmOpen(false)
    } catch {
      // Keep modal open on failure
    } finally {
      setIsMutating(false)
    }
  }, [editSelectedIds, isMutating])

  const handleReplaceFileChosen = useCallback(
    async (file: File) => {
      if (!IS_LOCALHOST_DEV || isMutating || editSelectedIds.size !== 1) return
      const targetId = Array.from(editSelectedIds)[0]
      setIsMutating(true)

      try {
        const formData = new FormData()
        formData.append('id', targetId)
        formData.append('file', file, file.name)

        const response = await fetch('/__pintro/replace', {
          method: 'POST',
          body: formData,
        })
        const payload = (await response.json()) as {
          ok?: boolean
          item?: WallpaperItem
          tigrisSynced?: boolean
          error?: string
        }
        if (!response.ok || !payload.ok || !payload.item) {
          throw new Error(payload.error ?? 'Replace failed')
        }

        const updatedItem = payload.item
        setCatalog((prev) =>
          prev.map((item) => (item.id === updatedItem.id ? updatedItem : item)),
        )
        setEditSelectedIds(new Set())
      } catch {
        // Ignore replace failure silently
      } finally {
        setIsMutating(false)
      }
    },
    [editSelectedIds, isMutating],
  )

  const handleCategoryRemove = useCallback(async () => {
    if (!IS_LOCALHOST_DEV || isMutating || activeTag === 'All' || editSelectedIds.size === 0) {
      return
    }
    const ids = Array.from(editSelectedIds)
    setIsMutating(true)
    try {
      const response = await fetch('/__pintro/category-membership', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: activeTag,
          action: 'remove',
          ids,
        }),
      })
      const payload = (await response.json()) as {
        ok?: boolean
        updatedItems?: WallpaperItem[]
        error?: string
      }
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error ?? 'Remove from category failed')
      }

      const updatedById = new Map((payload.updatedItems ?? []).map((item) => [item.id, item]))
      setCatalog((prev) => prev.map((item) => updatedById.get(item.id) ?? item))
      setEditSelectedIds(new Set())
    } catch {
      // Ignore category remove failure silently
    } finally {
      setIsMutating(false)
    }
  }, [activeTag, editSelectedIds, isMutating])

  const handleCategoryAddConfirm = useCallback(
    async (selectedIds: string[]) => {
      if (!IS_LOCALHOST_DEV || isMutating || activeTag === 'All' || selectedIds.length === 0) {
        return
      }
      setIsMutating(true)
      try {
        const response = await fetch('/__pintro/category-membership', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            category: activeTag,
            action: 'add',
            ids: selectedIds,
          }),
        })
        const payload = (await response.json()) as {
          ok?: boolean
          updatedItems?: WallpaperItem[]
          error?: string
        }
        if (!response.ok || !payload.ok) {
          throw new Error(payload.error ?? 'Add to category failed')
        }

        const updatedById = new Map((payload.updatedItems ?? []).map((item) => [item.id, item]))
        setCatalog((prev) => prev.map((item) => updatedById.get(item.id) ?? item))
        setIsCategoryPickerOpen(false)
      } catch {
        // Ignore category add failure silently
      } finally {
        setIsMutating(false)
      }
    },
    [activeTag, isMutating],
  )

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
    if (!IS_LOCALHOST_DEV || isFixing) return
    setIsFixing(true)
    void persistLayoutConfig(order, true).then((ok) => {
      setIsFixing(false)
      if (ok) {
        setIsLocked(true)
      }
    })
  }, [isFixing, order])

  const handleHomeReset = useCallback(() => {
    setSearchQuery('')
    setActiveTag('All')
    setEditSelectedIds(new Set())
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
      setEditSelectedIds(new Set())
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
    },
    [activeSlug],
  )

  const handleShare = useCallback((wallpaper: WallpaperItem) => {
    void shareWallpaper(wallpaper)
  }, [])

  const handleDownload = useCallback(
    (wallpaper: WallpaperItem, options?: DownloadWallpaperOptions) => {
      const flipped = Boolean(options?.flipped)
      void downloadWallpaper(wallpaper, { flipped })
    },
    [],
  )

  return (
    <main className="flex min-h-screen w-full flex-col bg-black">
      <Header
        searchQuery={searchQuery}
        activeTag={activeTag}
        showTagBar={!activeWallpaper}
        suggestions={searchSuggestions}
        onSearchChange={handleSearchChange}
        onSelectSuggestion={(suggestion: SearchSuggestion) => {
          if (suggestion.kind === 'category') {
            setSearchQuery('')
            setActiveTag(suggestion.label)
            setEditSelectedIds(new Set())
            if (activeSlug) {
              setActiveSlug(null)
              setSlugInUrl(null)
            }
            window.scrollTo({ top: 0, behavior: 'instant' })
            return
          }
          handleSearchChange(suggestion.label)
        }}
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
            editMode={IS_LOCALHOST_DEV && isEditMode}
            selectedIds={editSelectedIds}
            onToggleSelect={handleToggleEditSelect}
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

      {/* Localhost-only Rearrange Mode floating toolbar (Option + Shift + R) */}
      {IS_LOCALHOST_DEV && !isLocked && !isEditMode && !activeWallpaper && (
        <div className="fixed right-6 bottom-6 z-50 flex items-center gap-2.5">
          {searchQuery.trim().length === 0 && activeTag === 'All' && (
            <span className="hidden rounded-full border border-white/10 bg-[#141414]/90 px-3.5 py-2 text-xs text-neutral-400 backdrop-blur-md sm:inline-block">
              Drag to rearrange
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

      {/* Localhost-only Context-Aware Edit/Manage Mode floating toolbar (Option + Shift + E) */}
      {IS_LOCALHOST_DEV && isEditMode && !activeWallpaper && (
        <>
          <input
            ref={replaceInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) {
                void handleReplaceFileChosen(file)
              }
            }}
          />

          <div className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-[#121212]/95 px-3.5 py-2 text-xs text-white shadow-2xl backdrop-blur-xl">
            <span className="px-1.5 font-medium text-neutral-300">
              {activeTag === 'All' ? 'All' : activeTag}
              {editSelectedIds.size > 0 ? ` · ${editSelectedIds.size} selected` : ''}
            </span>

            <span className="h-4 w-px bg-white/15" aria-hidden="true" />

            {activeTag === 'All' ? (
              <>
                <button
                  type="button"
                  disabled={isMutating || editSelectedIds.size !== 1}
                  onClick={() => replaceInputRef.current?.click()}
                  className="h-8 cursor-pointer rounded-full border border-white/15 bg-white/[0.08] px-3.5 text-xs font-medium text-white transition-colors hover:bg-white/[0.16] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  Replace
                </button>
                <button
                  type="button"
                  disabled={isMutating || editSelectedIds.size === 0}
                  onClick={() => setIsDeleteConfirmOpen(true)}
                  className="h-8 cursor-pointer rounded-full border border-rose-500/35 bg-rose-500/20 px-3.5 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-500/35 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  Delete
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isMutating || editSelectedIds.size === 0}
                  onClick={() => {
                    void handleCategoryRemove()
                  }}
                  className="h-8 cursor-pointer rounded-full border border-white/15 bg-white/[0.08] px-3.5 text-xs font-medium text-white transition-colors hover:bg-white/[0.16] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  Remove
                </button>
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => setIsCategoryPickerOpen(true)}
                  className="h-8 cursor-pointer rounded-full bg-white px-3.5 text-xs font-medium text-black transition-colors hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Add
                </button>
              </>
            )}

            <button
              type="button"
              disabled={isMutating}
              onClick={() => {
                setIsEditMode(false)
                setEditSelectedIds(new Set())
              }}
              className="h-8 cursor-pointer rounded-full px-3 text-xs font-medium text-neutral-400 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40"
            >
              Done
            </button>
          </div>
        </>
      )}

      {/* Localhost-only Permanent Delete Confirmation Modal (All view only) */}
      {IS_LOCALHOST_DEV && isDeleteConfirmOpen && activeTag === 'All' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm permanent delete"
          onClick={(event) => {
            if (event.target === event.currentTarget && !isMutating) {
              setIsDeleteConfirmOpen(false)
            }
          }}
          className="macos-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div className="macos-frosted-modal w-full max-w-[400px] overflow-hidden rounded-2xl p-5 text-white">
            <h2 className="text-[15px] font-medium text-white">
              Permanently delete {editSelectedIds.size}{' '}
              {editSelectedIds.size === 1 ? 'photo' : 'photos'}?
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-neutral-400">
              This removes the selected {editSelectedIds.size === 1 ? 'wallpaper' : 'wallpapers'}{' '}
              from All, every category/tag, local files, and Tigris storage. This cannot be undone.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setIsDeleteConfirmOpen(false)}
                className="h-8 cursor-pointer rounded-full border border-white/15 bg-white/[0.06] px-3.5 text-xs font-medium text-neutral-200 transition-colors hover:bg-white/[0.12] disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => {
                  void handleConfirmDelete()
                }}
                className="h-8 cursor-pointer rounded-full bg-rose-500 px-4 text-xs font-medium text-white transition-colors hover:bg-rose-400 disabled:cursor-wait disabled:opacity-60"
              >
                {isMutating ? 'Deleting…' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Localhost-only Internal Gallery Picker Modal (Category views only) */}
      {IS_LOCALHOST_DEV && isCategoryPickerOpen && activeTag !== 'All' && (
        <CategoryPickerModal
          categoryName={activeTag}
          allWallpapers={orderedWallpapers}
          existingIdsInCategory={existingIdsInActiveCategory}
          isSubmitting={isMutating}
          onClose={() => setIsCategoryPickerOpen(false)}
          onConfirm={(ids) => {
            void handleCategoryAddConfirm(ids)
          }}
        />
      )}

      {/* Localhost-only Add New Photo Upload Modal (Option + Shift + A) */}
      {IS_LOCALHOST_DEV && isUploadModalOpen && (
        <LocalUploadModal
          onClose={() => setIsUploadModalOpen(false)}
          onUploaded={handleLocalUploaded}
        />
      )}
    </main>
  )
}

export default App
