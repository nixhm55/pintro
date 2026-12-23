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

function getPreviewUrlBySlug(slug: string): string {
  return `/wallpapers/previews/${encodeURIComponent(slug)}.webp`
}

export function getFullPreviewUrl(wallpaper: WallpaperItem): string {
  return getPreviewUrlBySlug(wallpaper.slug)
}

export function preloadWallpaperPreview(slug: string): void {
  if (typeof window === 'undefined' || !slug || preloadedPreviewSlugs.has(slug)) {
    return
  }
  preloadedPreviewSlugs.add(slug)
  const img = new Image()
  img.decoding = 'async'
  img.src = getPreviewUrlBySlug(slug)
}

export function downloadWallpaper(wallpaper: WallpaperItem): void {
  const filename = `${wallpaper.title} - 4K.png`
  const link = document.createElement('a')
  if (import.meta.env.DEV) {
    link.href = wallpaper.fullSrc
    link.download = filename
  } else {
    link.href = `/api/wallpaper?slug=${encodeURIComponent(wallpaper.slug)}&download=1&name=${encodeURIComponent(filename)}`
  }
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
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
