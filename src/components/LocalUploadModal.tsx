import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, RefreshCw, Sparkles, X } from 'lucide-react'
import { SITE_CATEGORIES, type WallpaperItem } from '../data/wallpapers'

interface LocalUploadModalProps {
  onClose: () => void
  onUploaded: (item: WallpaperItem) => void
}

type QueueStatus = 'analyzing' | 'ready' | 'uploading' | 'saved' | 'error'

interface AnalyzedMetadata {
  title: string
  slug: string
  categories: string[]
  keywordsText: string
  dominantColors: string[]
  mood: string[]
  artist?: string
}

interface QueuedFile {
  localId: string
  file: File
  previewUrl: string
  status: QueueStatus
  meta: AnalyzedMetadata
  provider?: string
  savedFilename?: string
  error?: string
}

interface AnalyzeEndpointResponse {
  ok?: boolean
  provider?: string
  missingApiKey?: boolean
  analysis?: {
    title?: string
    slug?: string
    categories?: string[]
    keywords?: string[]
    dominantColors?: string[]
    mood?: string[]
    artist?: string
  }
  error?: string
}

interface UploadEndpointResponse {
  ok?: boolean
  items?: WallpaperItem[]
  results?: Array<{
    originalName: string
    ok: boolean
    savedFilename?: string
    item?: WallpaperItem
    error?: string
  }>
  error?: string
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function defaultMetaFromFile(file: File): AnalyzedMetadata {
  const stem = file.name.replace(/\.[^.]+$/, '')
  const slug = stem
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const title = stem
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return {
    title: title || 'Untitled Wallpaper',
    slug: slug || 'untitled-wallpaper',
    categories: [],
    keywordsText: '',
    dominantColors: [],
    mood: [],
  }
}

function parseKeywordsText(text: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of text.split(',')) {
    const cleaned = part.trim().toLowerCase()
    if (!cleaned || seen.has(cleaned)) continue
    seen.add(cleaned)
    out.push(cleaned)
  }
  return out
}

export function LocalUploadModal({ onClose, onUploaded }: LocalUploadModalProps) {
  const [queue, setQueue] = useState<QueuedFile[]>([])
  const [isDragging, setIsDragging] = useState<boolean>(false)
  const [isUploading, setIsUploading] = useState<boolean>(false)
  const [missingApiKey, setMissingApiKey] = useState<boolean>(false)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const dragDepthRef = useRef<number>(0)
  const previewUrlsRef = useRef<Set<string>>(new Set())

  const readyCount = queue.filter((entry) => entry.status === 'ready').length
  const analyzingCount = queue.filter((entry) => entry.status === 'analyzing').length
  const savedEntries = queue.filter((entry) => entry.status === 'saved' && entry.savedFilename)

  useEffect(() => {
    const urls = previewUrlsRef.current
    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url)
      }
      urls.clear()
    }
  }, [])

  const analyzeEntry = useCallback(async (localId: string, file: File) => {
    setQueue((prev) =>
      prev.map((item) =>
        item.localId === localId ? { ...item, status: 'analyzing', error: undefined } : item,
      ),
    )

    try {
      const formData = new FormData()
      formData.append('file', file, file.name)

      const response = await fetch('/__pintro/analyze-image', {
        method: 'POST',
        body: formData,
      })

      const payload = (await response.json()) as AnalyzeEndpointResponse
      if (!response.ok || !payload.ok || !payload.analysis) {
        throw new Error(payload.error ?? 'Vision analysis failed')
      }

      if (payload.missingApiKey) {
        setMissingApiKey(true)
      }

      const analysis = payload.analysis
      setQueue((prev) =>
        prev.map((item) =>
          item.localId === localId
            ? {
                ...item,
                status: 'ready',
                provider: payload.provider,
                error: undefined,
                meta: {
                  title: analysis.title || item.meta.title,
                  slug: analysis.slug || item.meta.slug,
                  categories: analysis.categories ?? [],
                  keywordsText: (analysis.keywords ?? []).join(', '),
                  dominantColors: analysis.dominantColors ?? [],
                  mood: analysis.mood ?? [],
                  artist: analysis.artist,
                },
              }
            : item,
        ),
      )
    } catch {
      // Graceful fallback: keep entry ready with filename defaults so user can still edit & upload
      setQueue((prev) =>
        prev.map((item) =>
          item.localId === localId ? { ...item, status: 'ready', error: undefined } : item,
        ),
      )
    }
  }, [])

  const addFiles = useCallback(
    (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList)
      if (incoming.length === 0) return

      const nextEntries: QueuedFile[] = incoming.map((file, index) => {
        const previewUrl = URL.createObjectURL(file)
        previewUrlsRef.current.add(previewUrl)
        return {
          localId: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          previewUrl,
          status: 'analyzing',
          meta: defaultMetaFromFile(file),
        }
      })

      setQueue((prev) => [...prev, ...nextEntries])

      for (const entry of nextEntries) {
        void analyzeEntry(entry.localId, entry.file)
      }
    },
    [analyzeEntry],
  )

  const handleRemove = useCallback((localId: string) => {
    setQueue((prev) => {
      const target = prev.find((item) => item.localId === localId)
      if (target) {
        URL.revokeObjectURL(target.previewUrl)
        previewUrlsRef.current.delete(target.previewUrl)
      }
      return prev.filter((entry) => entry.localId !== localId)
    })
  }, [])

  const handleClear = useCallback(() => {
    if (isUploading) return
    for (const url of previewUrlsRef.current) {
      URL.revokeObjectURL(url)
    }
    previewUrlsRef.current.clear()
    setQueue([])
  }, [isUploading])

  const updateMeta = useCallback(
    (localId: string, updater: (prev: AnalyzedMetadata) => AnalyzedMetadata) => {
      setQueue((prev) =>
        prev.map((entry) =>
          entry.localId === localId ? { ...entry, meta: updater(entry.meta) } : entry,
        ),
      )
    },
    [],
  )

  const toggleCategory = useCallback(
    (localId: string, category: string) => {
      updateMeta(localId, (prev) => {
        const exists = prev.categories.includes(category)
        return {
          ...prev,
          categories: exists
            ? prev.categories.filter((c) => c !== category)
            : [...prev.categories, category],
        }
      })
    },
    [updateMeta],
  )

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isUploading) {
        event.preventDefault()
        onClose()
      }
    }

    const preventWindowDrop = (event: DragEvent) => {
      event.preventDefault()
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('dragover', preventWindowDrop)
    window.addEventListener('drop', preventWindowDrop)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('dragover', preventWindowDrop)
      window.removeEventListener('drop', preventWindowDrop)
    }
  }, [isUploading, onClose])

  const handleDragEnter = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    dragDepthRef.current += 1
    setIsDragging(true)
  }, [])

  const handleDragLeave = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) {
      setIsDragging(false)
    }
  }, [])

  const handleDragOver = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
  }, [])

  const handleDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault()
      event.stopPropagation()
      dragDepthRef.current = 0
      setIsDragging(false)
      if (isUploading) return
      if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
        addFiles(event.dataTransfer.files)
      }
    },
    [addFiles, isUploading],
  )

  const handleUploadAll = useCallback(async () => {
    if (isUploading) return
    const pending = queue.filter((entry) => entry.status === 'ready')
    if (pending.length === 0) return

    setIsUploading(true)

    for (const entry of pending) {
      setQueue((prev) =>
        prev.map((item) =>
          item.localId === entry.localId
            ? { ...item, status: 'uploading', error: undefined }
            : item,
        ),
      )

      try {
        const formData = new FormData()
        formData.append('files', entry.file, entry.file.name)
        formData.append(
          'metadata',
          JSON.stringify({
            title: entry.meta.title.trim(),
            slug: entry.meta.slug.trim(),
            categories: entry.meta.categories,
            keywords: parseKeywordsText(entry.meta.keywordsText),
            dominantColors: entry.meta.dominantColors,
            mood: entry.meta.mood,
            artist: entry.meta.artist,
          }),
        )

        const response = await fetch('/__pintro/upload', {
          method: 'POST',
          body: formData,
        })

        const payload = (await response.json()) as UploadEndpointResponse
        const fileResult = payload.results?.[0]

        if (!response.ok || !fileResult?.ok || !fileResult.item) {
          const message = fileResult?.error ?? payload.error ?? 'Upload failed'
          setQueue((prev) =>
            prev.map((item) =>
              item.localId === entry.localId
                ? { ...item, status: 'error', error: message }
                : item,
            ),
          )
          continue
        }

        setQueue((prev) =>
          prev.map((item) =>
            item.localId === entry.localId
              ? {
                  ...item,
                  status: 'saved',
                  savedFilename: fileResult.savedFilename,
                  error: undefined,
                }
              : item,
          ),
        )
        onUploaded(fileResult.item)
      } catch (err) {
        setQueue((prev) =>
          prev.map((item) =>
            item.localId === entry.localId
              ? {
                  ...item,
                  status: 'error',
                  error: err instanceof Error ? err.message : 'Network error',
                }
              : item,
          ),
        )
      }
    }

    setIsUploading(false)
  }, [isUploading, onUploaded, queue])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Local bulk lossless image upload with Vision AI auto-tagging"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isUploading) {
          onClose()
        }
      }}
      className="macos-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div className="macos-frosted-modal flex max-h-[88vh] w-full max-w-[740px] flex-col overflow-hidden rounded-2xl text-white">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <h2 className="text-[15px] font-medium tracking-[-0.01em] text-white">
              Add Wallpaper
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-neutral-300">
              <Sparkles size={11} />
              <span>Vision Auto-Tag</span>
            </span>
          </div>
          <button
            type="button"
            disabled={isUploading}
            onClick={onClose}
            aria-label="Close upload modal"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <X size={14} strokeWidth={1.75} />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
          {/* Dropzone */}
          <div
            onDragEnter={handleDragEnter}
            onDragLeave={handleDragLeave}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            onClick={() => {
              if (!isUploading) fileInputRef.current?.click()
            }}
            className={`group flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-6 text-center transition-colors ${
              isDragging
                ? 'border-white/60 bg-white/[0.08]'
                : 'border-white/18 bg-white/[0.03] hover:border-white/30 hover:bg-white/[0.05]'
            } ${isUploading ? 'pointer-events-none opacity-60' : ''}`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(event) => {
                if (event.target.files) {
                  addFiles(event.target.files)
                  event.target.value = ''
                }
              }}
            />

            <p className="text-sm font-medium text-neutral-100">
              Drop wallpapers here or click to select
            </p>
            <p className="mt-1 text-xs text-neutral-400">
              Auto-detects title, slug, categories &amp; search keywords · Lossless local + Tigris sync
            </p>
          </div>

          {missingApiKey && (
            <div className="rounded-xl border border-amber-400/20 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs text-amber-200/90">
              Vision AI key not configured yet. Add{' '}
              <code className="rounded bg-black/40 px-1.5 py-0.5 text-[11px] text-amber-100">
                GEMINI_API_KEY=your_key
              </code>{' '}
              to <code className="text-amber-100">.env.local</code> for automatic image recognition.
              You can still edit fields and upload normally.
            </div>
          )}

          {/* File Queue with Editable Vision Metadata */}
          {queue.length > 0 && (
            <div className="flex flex-col gap-3">
              {queue.map((entry) => {
                const keywordCount = parseKeywordsText(entry.meta.keywordsText).length
                const isEditable = entry.status === 'ready' || entry.status === 'error'

                return (
                  <div
                    key={entry.localId}
                    className="rounded-xl border border-white/10 bg-black/30 p-3.5"
                  >
                    <div className="flex items-start gap-3">
                      <div className="relative h-16 w-28 shrink-0 overflow-hidden rounded-lg bg-[#0d0d0d] ring-1 ring-white/10">
                        <img
                          src={entry.previewUrl}
                          alt={entry.meta.title}
                          className="h-full w-full object-cover"
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-medium text-neutral-300">
                            {entry.file.name}{' '}
                            <span className="text-neutral-500">· {formatBytes(entry.file.size)}</span>
                          </p>

                          <div className="flex items-center gap-1.5">
                            {entry.status === 'analyzing' && (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[11px] text-neutral-200">
                                <Loader2 size={11} className="animate-spin" />
                                <span>Analyzing image…</span>
                              </span>
                            )}
                            {entry.status === 'uploading' && (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[11px] text-white">
                                <Loader2 size={11} className="animate-spin" />
                                <span>Saving…</span>
                              </span>
                            )}
                            {entry.status === 'saved' && (
                              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                                Saved as {entry.savedFilename}
                              </span>
                            )}
                            {entry.status === 'error' && (
                              <span className="text-[11px] text-rose-400">
                                {entry.error ?? 'Failed'}
                              </span>
                            )}

                            {isEditable && !isUploading && (
                              <button
                                type="button"
                                onClick={() => {
                                  void analyzeEntry(entry.localId, entry.file)
                                }}
                                title="Re-analyze image"
                                className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-full border border-white/12 bg-white/[0.05] px-2 text-[11px] text-neutral-300 transition-colors hover:bg-white/[0.12] hover:text-white"
                              >
                                <RefreshCw size={10} />
                                <span>Re-analyze</span>
                              </button>
                            )}

                            {!isUploading && entry.status !== 'saved' && (
                              <button
                                type="button"
                                onClick={() => handleRemove(entry.localId)}
                                aria-label={`Remove ${entry.file.name}`}
                                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-white/10 hover:text-neutral-200"
                              >
                                <X size={12} />
                              </button>
                            )}
                          </div>
                        </div>

                        {entry.status !== 'saved' && (
                          <div className="mt-3 space-y-2.5">
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <div>
                                <label className="mb-1 block text-[10px] font-medium uppercase tracking-[0.06em] text-neutral-500">
                                  Title
                                </label>
                                <input
                                  type="text"
                                  disabled={!isEditable || isUploading}
                                  value={entry.meta.title}
                                  onChange={(event) =>
                                    updateMeta(entry.localId, (prev) => ({
                                      ...prev,
                                      title: event.target.value,
                                    }))
                                  }
                                  className="h-8 w-full rounded-lg border border-white/12 bg-black/45 px-2.5 text-xs text-white outline-none focus:border-white/30 disabled:opacity-50"
                                />
                              </div>

                              <div>
                                <label className="mb-1 block text-[10px] font-medium uppercase tracking-[0.06em] text-neutral-500">
                                  Filename Slug
                                </label>
                                <input
                                  type="text"
                                  disabled={!isEditable || isUploading}
                                  value={entry.meta.slug}
                                  onChange={(event) =>
                                    updateMeta(entry.localId, (prev) => ({
                                      ...prev,
                                      slug: event.target.value,
                                    }))
                                  }
                                  className="h-8 w-full rounded-lg border border-white/12 bg-black/45 px-2.5 font-mono text-[11px] text-neutral-200 outline-none focus:border-white/30 disabled:opacity-50"
                                />
                              </div>
                            </div>

                            <div>
                              <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.06em] text-neutral-500">
                                Categories ({entry.meta.categories.length} selected)
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {SITE_CATEGORIES.map((category) => {
                                  const active = entry.meta.categories.includes(category)
                                  return (
                                    <button
                                      key={category}
                                      type="button"
                                      disabled={!isEditable || isUploading}
                                      onClick={() => toggleCategory(entry.localId, category)}
                                      className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                                        active
                                          ? 'border-white bg-white font-medium text-black'
                                          : 'border-white/12 bg-white/[0.04] text-neutral-400 hover:border-white/25 hover:text-white'
                                      }`}
                                    >
                                      {category}
                                    </button>
                                  )
                                })}
                              </div>
                            </div>

                            <div>
                              <label className="mb-1 block text-[10px] font-medium uppercase tracking-[0.06em] text-neutral-500">
                                Search Keywords ({keywordCount})
                              </label>
                              <textarea
                                rows={2}
                                disabled={!isEditable || isUploading}
                                value={entry.meta.keywordsText}
                                onChange={(event) =>
                                  updateMeta(entry.localId, (prev) => ({
                                    ...prev,
                                    keywordsText: event.target.value,
                                  }))
                                }
                                placeholder="comma-separated keywords, entities, style, era, mood, colors..."
                                className="w-full resize-none rounded-lg border border-white/12 bg-black/45 px-2.5 py-1.5 text-[11px] leading-relaxed text-neutral-200 placeholder:text-neutral-600 outline-none focus:border-white/30 disabled:opacity-50"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Completion Summary */}
          {!isUploading && savedEntries.length > 0 && readyCount === 0 && analyzingCount === 0 && (
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.08] px-3.5 py-2.5 text-xs text-emerald-200">
              <p className="font-medium">
                {savedEntries.length} {savedEntries.length === 1 ? 'wallpaper' : 'wallpapers'} saved
                losslessly &amp; synced
              </p>
              <p className="mt-1 break-all text-[11px] text-emerald-300/80">
                {savedEntries.map((entry) => entry.savedFilename).join(', ')}
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 px-5 py-3.5">
          <div className="text-xs text-neutral-400">
            {analyzingCount > 0
              ? `Analyzing ${analyzingCount} ${analyzingCount === 1 ? 'image' : 'images'}…`
              : queue.length === 0
                ? 'Localhost dev only'
                : `${queue.length} ${queue.length === 1 ? 'file' : 'files'}`}
          </div>

          <div className="flex items-center gap-2">
            {queue.length > 0 && !isUploading && (
              <button
                type="button"
                onClick={handleClear}
                className="h-8 cursor-pointer rounded-full px-3 text-xs font-medium text-neutral-400 transition-colors hover:bg-white/10 hover:text-white"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              disabled={isUploading}
              onClick={onClose}
              className="h-8 cursor-pointer rounded-full border border-white/14 bg-white/[0.06] px-3.5 text-xs font-medium text-neutral-200 transition-colors hover:bg-white/[0.12] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {savedEntries.length > 0 && readyCount === 0 && analyzingCount === 0
                ? 'Done'
                : 'Close'}
            </button>
            <button
              type="button"
              disabled={isUploading || readyCount === 0 || analyzingCount > 0}
              onClick={() => {
                void handleUploadAll()
              }}
              className="h-8 cursor-pointer rounded-full bg-white px-4 text-xs font-medium text-black transition-colors hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isUploading
                ? 'Saving…'
                : readyCount > 0
                  ? `Save ${readyCount}`
                  : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
