import { useEffect, useState } from 'react'
import type { WallpaperItem } from '../data/wallpapers'

const GENERIC_TAGS = new Set([
  'cinematic',
  'dark',
  'minimal',
  'moody',
  'atmospheric',
  'art',
  'aesthetic',
  '4k',
  'wallpaper',
  'desktop',
])

const preloadedPreviewSlugs = new Set<string>()

function getPreviewUrlBySlug(slug: string, versionQuery = ''): string {
  return `/wallpapers/previews/${encodeURIComponent(slug)}.webp${versionQuery}`
}

function extractVersionQuery(src: string): string {
  const idx = src.indexOf('?')
  return idx >= 0 ? src.slice(idx) : ''
}

export function getFullPreviewUrl(wallpaper: WallpaperItem): string {
  return getPreviewUrlBySlug(wallpaper.slug, extractVersionQuery(wallpaper.thumbSrc))
}

export function preloadWallpaperPreview(slug: string, versionQuery = ''): void {
  const key = `${slug}${versionQuery}`
  if (typeof window === 'undefined' || !slug || preloadedPreviewSlugs.has(key)) {
    return
  }
  preloadedPreviewSlugs.add(key)
  const img = new Image()
  img.decoding = 'async'
  img.src = getPreviewUrlBySlug(slug, versionQuery)
}

export interface DownloadWallpaperOptions {
  flipped?: boolean
}

export const TARGET_4K_LONG_EDGE = 3840

export interface Target4KDimensions {
  width: number
  height: number
  isUpscaled: boolean
}

export function computeTarget4KDimensions(width: number, height: number): Target4KDimensions {
  const longEdge = Math.max(width, height)
  if (!width || !height || longEdge >= TARGET_4K_LONG_EDGE) {
    return { width, height, isUpscaled: false }
  }
  const scale = TARGET_4K_LONG_EDGE / longEdge
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
    isUpscaled: true,
  }
}

export function formatFileSizeMB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export interface DisplayWallpaperMetadata {
  width: number
  height: number
  resolutionLabel: string
  aspectRatioLabel: string
  formatLabel: string
}

export function getDisplayMetadata(wallpaper: WallpaperItem): DisplayWallpaperMetadata {
  const { width, height, fileSizeBytes, fileSizeLabel, format } = wallpaper
  const longEdge = Math.max(width, height)

  if (longEdge > TARGET_4K_LONG_EDGE) {
    return {
      width,
      height,
      resolutionLabel: formatResolution(width, height),
      aspectRatioLabel: formatAspectRatio(width, height),
      formatLabel: `${format} · ${fileSizeLabel}`,
    }
  }

  if (longEdge === TARGET_4K_LONG_EDGE) {
    return {
      width,
      height,
      resolutionLabel: `${width} × ${height} · 4K`,
      aspectRatioLabel: formatAspectRatio(width, height),
      formatLabel: `${format} · ${fileSizeLabel}`,
    }
  }

  const target = computeTarget4KDimensions(width, height)
  const areaRatio = (target.width * target.height) / (width * height)
  const estimatedBytes = fileSizeBytes * Math.pow(areaRatio, 0.85)

  return {
    width: target.width,
    height: target.height,
    resolutionLabel: `${target.width} × ${target.height} · 4K`,
    aspectRatioLabel: formatAspectRatio(target.width, target.height),
    formatLabel: `PNG · ~${formatFileSizeMB(estimatedBytes)}`,
  }
}

function triggerFileDownload(href: string, filename: string): void {
  const link = document.createElement('a')
  link.href = href
  link.download = filename
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

function getExtensionFromSrc(src: string): string {
  const match = src.match(/(\.[a-z0-9]+)(?:[?#].*)?$/i)
  return match ? match[1].toLowerCase() : '.png'
}

async function loadImageForCanvas(
  url: string,
): Promise<{ image: HTMLImageElement; cleanup: () => void }> {
  const response = await fetch(url, { mode: 'cors' })
  if (!response.ok) {
    throw new Error(`Failed to fetch wallpaper (${response.status})`)
  }
  const blob = await response.blob()
  const objectUrl = URL.createObjectURL(blob)

  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('Failed to decode wallpaper image'))
      img.src = objectUrl
    })
    return { image, cleanup: () => URL.revokeObjectURL(objectUrl) }
  } catch (error) {
    URL.revokeObjectURL(objectUrl)
    throw error
  }
}

async function renderCanvasPngDownload(
  sourceUrl: string,
  filename: string,
  flipped: boolean,
): Promise<boolean> {
  const { image, cleanup } = await loadImageForCanvas(sourceUrl)
  try {
    const naturalWidth = image.naturalWidth
    const naturalHeight = image.naturalHeight
    const target = computeTarget4KDimensions(naturalWidth, naturalHeight)

    const canvas = document.createElement('canvas')
    canvas.width = target.width
    canvas.height = target.height

    const ctx = canvas.getContext('2d')
    if (!ctx) return false

    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'

    if (flipped) {
      ctx.translate(target.width, 0)
      ctx.scale(-1, 1)
    }

    ctx.drawImage(image, 0, 0, target.width, target.height)

    const pngBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png')
    })
    if (!pngBlob) return false

    const downloadUrl = URL.createObjectURL(pngBlob)
    triggerFileDownload(downloadUrl, filename)
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 60_000)
    return true
  } finally {
    cleanup()
  }
}

export async function downloadWallpaper(
  wallpaper: WallpaperItem,
  options?: DownloadWallpaperOptions,
): Promise<boolean> {
  const flipped = Boolean(options?.flipped)
  const { isUpscaled } = computeTarget4KDimensions(wallpaper.width, wallpaper.height)

  // Already 4K or above-4K and not flipped: download untouched original (zero re-encoding)
  if (!flipped && !isUpscaled) {
    const ext = getExtensionFromSrc(wallpaper.fullSrc)
    const filename = `${wallpaper.title} - 4K${ext}`
    if (import.meta.env.DEV) {
      triggerFileDownload(wallpaper.fullSrc, filename)
    } else {
      const url = `/api/wallpaper?slug=${encodeURIComponent(wallpaper.slug)}&download=1&name=${encodeURIComponent(filename)}`
      triggerFileDownload(url, filename)
    }
    return true
  }

  const filename = flipped
    ? `${wallpaper.title} - 4K-flipped.png`
    : `${wallpaper.title} - 4K.png`
  const sourceUrl = import.meta.env.DEV
    ? wallpaper.fullSrc
    : `/api/wallpaper?slug=${encodeURIComponent(wallpaper.slug)}`

  try {
    return await renderCanvasPngDownload(sourceUrl, filename, flipped)
  } catch {
    // Fallback to server-side flip endpoint if cross-origin canvas fetch is blocked in prod
    if (flipped && !isUpscaled && !import.meta.env.DEV) {
      const prepareUrl = `/api/wallpaper?slug=${encodeURIComponent(wallpaper.slug)}&download=1&flip=1&name=${encodeURIComponent(filename)}&mode=prepare`
      try {
        const response = await fetch(prepareUrl)
        if (!response.ok) return false
        const payload = (await response.json()) as { url?: string }
        if (!payload.url) return false
        triggerFileDownload(payload.url, filename)
        return true
      } catch {
        return false
      }
    }
    return false
  }
}

export async function shareWallpaper(wallpaper: WallpaperItem): Promise<boolean> {
  const shareUrl = `${window.location.origin}/?w=${encodeURIComponent(wallpaper.slug)}`

  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(shareUrl)
      return true
    } catch {
      // Fallback below
    }
  }

  try {
    const textarea = document.createElement('textarea')
    textarea.value = shareUrl
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const copied = document.execCommand('copy')
    document.body.removeChild(textarea)
    return copied
  } catch {
    return false
  }
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a))
  let y = Math.abs(Math.round(b))
  while (y !== 0) {
    const t = y
    y = x % y
    x = t
  }
  return x || 1
}

export function formatAspectRatio(width: number, height: number): string {
  if (!width || !height) return '16:9'
  const divisor = gcd(width, height)
  const w = Math.round(width / divisor)
  const h = Math.round(height / divisor)
  if (w <= 32 && h <= 32) {
    return `${w}:${h}`
  }
  const ratio = width / height
  if (Math.abs(ratio - 16 / 9) < 0.03) return '16:9'
  if (Math.abs(ratio - 16 / 10) < 0.03) return '16:10'
  if (Math.abs(ratio - 21 / 9) < 0.04) return '21:9'
  if (Math.abs(ratio - 3 / 2) < 0.03) return '3:2'
  if (Math.abs(ratio - 4 / 3) < 0.03) return '4:3'
  return `${ratio.toFixed(2)}:1`
}

export function formatResolution(width: number, height: number): string {
  const base = `${width} × ${height}`
  if (width >= 3840 || height >= 2160) return `${base} · 4K`
  if (width >= 2560 || height >= 1440) return `${base} · 2K`
  return base
}

function getColumnCountForWidth(width: number): number {
  if (width >= 1280) return 5
  if (width >= 1024) return 4
  if (width >= 640) return 3
  return 2
}

export function useColumnCount(): number {
  const [columns, setColumns] = useState<number>(() =>
    typeof window === 'undefined' ? 5 : getColumnCountForWidth(window.innerWidth),
  )

  useEffect(() => {
    let rafId: number | null = null
    const update = () => {
      rafId = null
      const next = getColumnCountForWidth(window.innerWidth)
      setColumns((prev) => (prev === next ? prev : next))
    }
    const handleResize = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(update)
      }
    }
    window.addEventListener('resize', handleResize, { passive: true })
    return () => {
      window.removeEventListener('resize', handleResize)
      if (rafId !== null) window.cancelAnimationFrame(rafId)
    }
  }, [])

  return columns
}

export function getRelatedWallpapers(
  target: WallpaperItem,
  pool: readonly WallpaperItem[],
): WallpaperItem[] {
  const targetStrongTags = new Set(
    target.tags
      .map((t) => t.toLowerCase())
      .filter((t) => !GENERIC_TAGS.has(t)),
  )

  const targetAllTags = new Set(target.tags.map((t) => t.toLowerCase()))

  const sameCategoryMatches: Array<{ item: WallpaperItem; overlap: number; index: number }> = []
  const secondaryTagMatches: Array<{ item: WallpaperItem; overlap: number; index: number }> = []

  for (let i = 0; i < pool.length; i++) {
    const item = pool[i]
    if (item.id === target.id) continue

    if (item.category === target.category) {
      let overlap = 0
      for (const tag of item.tags) {
        if (targetAllTags.has(tag.toLowerCase())) overlap++
      }
      sameCategoryMatches.push({ item, overlap, index: i })
    } else {
      let strongOverlap = 0
      for (const tag of item.tags) {
        if (targetStrongTags.has(tag.toLowerCase())) strongOverlap++
      }
      if (strongOverlap >= 2) {
        secondaryTagMatches.push({ item, overlap: strongOverlap, index: i })
      }
    }
  }

  sameCategoryMatches.sort((a, b) => b.overlap - a.overlap || a.index - b.index)

  if (sameCategoryMatches.length >= 3 || secondaryTagMatches.length === 0) {
    return sameCategoryMatches.map((entry) => entry.item)
  }

  secondaryTagMatches.sort((a, b) => b.overlap - a.overlap || a.index - b.index)
  return [
    ...sameCategoryMatches.map((entry) => entry.item),
    ...secondaryTagMatches.map((entry) => entry.item),
  ]
}
