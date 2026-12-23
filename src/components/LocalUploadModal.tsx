import { useCallback, useEffect, useRef, useState } from 'react'
import type { WallpaperItem } from '../data/wallpapers'

interface LocalUploadModalProps {
  onClose: () => void
  onUploaded: (item: WallpaperItem) => void
}

type QueueStatus = 'queued' | 'uploading' | 'saved' | 'error'

interface QueuedFile {
  localId: string
  file: File
  status: QueueStatus
  savedFilename?: string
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

export function LocalUploadModal({ onClose, onUploaded }: LocalUploadModalProps) {
  const [queue, setQueue] = useState<QueuedFile[]>([])
  const [isDragging, setIsDragging] = useState<boolean>(false)
  const [isUploading, setIsUploading] = useState<boolean>(false)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const dragDepthRef = useRef<number>(0)

  const queuedCount = queue.filter((entry) => entry.status === 'queued').length
  const savedEntries = queue.filter((entry) => entry.status === 'saved' && entry.savedFilename)

  const addFiles = useCallback((fileList: FileList | File[]) => {
    const incoming = Array.from(fileList)
    if (incoming.length === 0) return

    const nextEntries: QueuedFile[] = incoming.map((file, index) => ({
      localId: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      status: 'queued',
    }))

    setQueue((prev) => [...prev, ...nextEntries])
  }, [])

  const handleRemove = useCallback((localId: string) => {
    setQueue((prev) => prev.filter((entry) => entry.localId !== localId))
  }, [])

  const handleClear = useCallback(() => {
    if (isUploading) return
    setQueue([])
  }, [isUploading])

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
    const pending = queue.filter((entry) => entry.status === 'queued')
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
      aria-label="Local bulk lossless image upload"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isUploading) {
          onClose()
        }
      }}
      className="macos-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div className="macos-frosted-modal flex max-h-[84vh] w-full max-w-[540px] flex-col overflow-hidden rounded-2xl text-white">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <h2 className="text-[15px] font-medium tracking-[-0.01em] text-white">
              Local Upload
            </h2>
            <span className="rounded-full border border-white/12 bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-neutral-300">
              100% Lossless
            </span>
          </div>
          <button
            type="button"
            disabled={isUploading}
            onClick={onClose}
            aria-label="Close upload modal"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path
                d="M3 3L11 11M11 3L3 11"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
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
            className={`group flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-8 text-center transition-colors ${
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

            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-neutral-200 transition-transform group-hover:scale-105">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M12 16V4M12 4L7.5 8.5M12 4L16.5 8.5"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M4 16.5V18.5C4 19.6046 4.89543 20.5 6 20.5H18C19.1046 20.5 20 19.6046 20 18.5V16.5"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </div>

            <p className="text-sm font-medium text-neutral-100">
              Drop images here or click to select
            </p>
            <p className="mt-1 text-xs text-neutral-400">
              Original bytes preserved · Saved sequentially as pending-upload-XXX
            </p>
          </div>

          {/* File List */}
          {queue.length > 0 && (
            <div className="flex flex-col divide-y divide-white/[0.07] rounded-xl border border-white/10 bg-black/25">
              {queue.map((entry) => (
                <div
                  key={entry.localId}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-neutral-100">
                      {entry.file.name}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                      <span className="text-neutral-400">{formatBytes(entry.file.size)}</span>
                      <span className="text-neutral-600">·</span>
                      {entry.status === 'queued' && (
                        <span className="text-neutral-400">Queued</span>
                      )}
                      {entry.status === 'uploading' && (
                        <span className="text-white">Uploading…</span>
                      )}
                      {entry.status === 'saved' && (
                        <span className="text-emerald-400">
                          Saved as {entry.savedFilename}
                        </span>
                      )}
                      {entry.status === 'error' && (
                        <span className="text-rose-400">{entry.error ?? 'Failed'}</span>
                      )}
                    </div>
                  </div>

                  {!isUploading && entry.status !== 'saved' && (
                    <button
                      type="button"
                      onClick={() => handleRemove(entry.localId)}
                      aria-label={`Remove ${entry.file.name}`}
                      className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-white/10 hover:text-neutral-200"
                    >
                      <svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                        <path
                          d="M3 3L11 11M11 3L3 11"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                        />
                      </svg>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Completion Summary */}
          {!isUploading && savedEntries.length > 0 && queuedCount === 0 && (
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.08] px-3.5 py-2.5 text-xs text-emerald-200">
              <p className="font-medium">
                {savedEntries.length} {savedEntries.length === 1 ? 'image' : 'images'} saved
                losslessly to gallery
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
            {queue.length === 0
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
              {savedEntries.length > 0 && queuedCount === 0 ? 'Done' : 'Close'}
            </button>
            <button
              type="button"
              disabled={isUploading || queuedCount === 0}
              onClick={() => {
                void handleUploadAll()
              }}
              className="h-8 cursor-pointer rounded-full bg-white px-4 text-xs font-medium text-black transition-colors hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isUploading
                ? 'Uploading…'
                : queuedCount > 0
                  ? `Upload ${queuedCount}`
                  : 'Upload'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
