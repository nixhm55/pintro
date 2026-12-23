import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  animateGlassValue,
  Glass,
  type GlassAnimation,
  type GlassOptics,
  glassEase,
  glassValue,
} from '@samasante/liquid-glass'

const CURATED_TAGS = [
  'All',
  'Dark Fantasy',
  'Motion',
  'Dreamcore',
  'Horses',
  'Ancient',
  'Knights',
  'Samurai',
  'Warriors',
  'Portraits',
  'Monochrome',
  'Icons',
  'Cinema',
  'Luxury',
  'Cars',
  'Nature',
  'Architecture',
  'Minimal',
  'Retro',
  'Surreal',
  'Fine Art',
  'Space',
] as const

export interface TagBarProps {
  activeTag: string
  onSelectTag: (tag: string) => void
}

const TAG_GLASS_OPTICS: Partial<GlassOptics> = {
  depth: 0.65,
  curvature: 0.06,
  bend: 0.45,
  bendWidth: 0.16,
  strength: 0.14,
  dispersion: 0.22,
  frost: 0.8,
  brightness: 0.0,
  specular: 1.0,
  sheen: 0.92,
  sheenWidth: 2.0,
  sheenFalloff: 2.4,
  sheenAngle: 135,
  sheenDark: false,
  glow: 0.12,
  glowSpread: 0.22,
  glowFalloff: 2.8,
  clipToShape: true,
  softEdge: true,
  edgeShadow: '0 8px 24px -4px rgba(0, 0, 0, 0.85), 0 1px 4px rgba(0, 0, 0, 0.6)',
  edgeInsetShadow:
    'inset 0 1px 1px rgba(255, 255, 255, 0.28), inset 0 -1px 1px rgba(255, 255, 255, 0.1)',
}

export function TagBar({ activeTag, onSelectTag }: TagBarProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const buttonRefs = useRef<Map<string, HTMLButtonElement>>(new Map())

  const isVisibleRef = useRef<boolean>(false)
  const leaveTimerRef = useRef<number | null>(null)
  const animsRef = useRef<GlassAnimation[]>([])

  // Imperative 60fps @samasante/liquid-glass motion signals (zero React re-renders)
  const signals = useMemo(
    () => ({
      x: glassValue(0.05),
      w: glassValue(64),
      h: glassValue(32),
      scale: glassValue(0),
      shadow: glassValue(0),
    }),
    [],
  )

  const [hoveredTag, setHoveredTag] = useState<string | null>(null)
  const [fadeEdges, setFadeEdges] = useState<{ left: boolean; right: boolean }>({
    left: false,
    right: false,
  })

  const updateFadeEdges = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const left = el.scrollLeft > 4
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
    setFadeEdges((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right },
    )
  }, [])

  const stopAnimations = useCallback(() => {
    for (const anim of animsRef.current) {
      anim.stop()
    }
    animsRef.current = []
  }, [])

  const cancelLeaveTimer = useCallback(() => {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current)
      leaveTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return

    updateFadeEdges()
    const observer = new ResizeObserver(updateFadeEdges)
    observer.observe(el)
    window.addEventListener('resize', updateFadeEdges, { passive: true })

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', updateFadeEdges)
    }
  }, [updateFadeEdges])

  useEffect(() => {
    return () => {
      cancelLeaveTimer()
      stopAnimations()
    }
  }, [cancelLeaveTimer, stopAnimations])

  const moveLensToButton = useCallback(
    (btn: HTMLButtonElement) => {
      const track = trackRef.current
      if (!track || track.offsetWidth <= 0) return

      const targetX = (btn.offsetLeft + btn.offsetWidth / 2) / track.offsetWidth
      const targetW = btn.offsetWidth
      const targetH = btn.offsetHeight

      stopAnimations()

      if (!isVisibleRef.current) {
        // Snap lens center & size directly to the hovered button before scaling in
        signals.x.set(targetX)
        signals.w.set(targetW)
        signals.h.set(targetH)
        isVisibleRef.current = true

        animsRef.current = [
          animateGlassValue(signals.scale, 1, { duration: 0.22, ease: glassEase }),
          animateGlassValue(signals.shadow, 1, { duration: 0.18 }),
        ]
        return
      }

      // Fluid spring glide & width morph between tags
      animsRef.current = [
        animateGlassValue(signals.x, targetX, { duration: 0.34, ease: glassEase }),
        animateGlassValue(signals.w, targetW, { duration: 0.3, ease: glassEase }),
        animateGlassValue(signals.h, targetH, { duration: 0.26, ease: glassEase }),
        animateGlassValue(signals.scale, 1, { duration: 0.18, ease: glassEase }),
        animateGlassValue(signals.shadow, 1, { duration: 0.16 }),
      ]
    },
    [signals, stopAnimations],
  )

  const scheduleHideLens = useCallback(() => {
    cancelLeaveTimer()
    leaveTimerRef.current = window.setTimeout(() => {
      leaveTimerRef.current = null
      setHoveredTag(null)
      if (!isVisibleRef.current) return

      isVisibleRef.current = false
      stopAnimations()

      animsRef.current = [
        animateGlassValue(signals.scale, 0, { duration: 0.18 }),
        animateGlassValue(signals.shadow, 0, { duration: 0.15 }),
      ]
    }, 60)
  }, [cancelLeaveTimer, signals, stopAnimations])

  const handleTagEnter = useCallback(
    (tag: string) => {
      cancelLeaveTimer()
      setHoveredTag(tag)
      const btn = buttonRefs.current.get(tag)
      if (btn) {
        moveLensToButton(btn)
      }
    },
    [cancelLeaveTimer, moveLensToButton],
  )

  return (
    <div className="relative w-full">
      {/* Subtle pure-black left edge fade mask when horizontally scrolled */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 left-0 z-20 w-12 bg-gradient-to-r from-black via-black/75 to-transparent transition-opacity duration-200 sm:w-16 ${
          fadeEdges.left ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Subtle pure-black right edge fade mask when more tags overflow */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 right-0 z-20 w-14 bg-gradient-to-l from-black via-black/80 to-transparent transition-opacity duration-200 sm:w-20 ${
          fadeEdges.right ? 'opacity-100' : 'opacity-0'
        }`}
      />

      <nav
        ref={scrollRef}
        aria-label="Wallpaper categories"
        onScroll={updateFadeEdges}
        className="scrollbar-none relative w-full overflow-x-auto overflow-y-hidden py-2 pr-4 pl-0 sm:pr-6 sm:pl-2"
      >
        <div
          onPointerEnter={cancelLeaveTimer}
          onPointerLeave={scheduleHideLens}
          className="relative inline-block align-top"
        >
          <Glass
            width={signals.w}
            height={signals.h}
            radius={16}
            center={{ x: signals.x, y: 0.5 }}
            scale={signals.scale}
            pixelUnits
            optics={TAG_GLASS_OPTICS}
            unstable_lens={{
              shadowOpacity: signals.shadow,
              restShadowOpacity: 0,
              tintColor: 'rgba(10, 10, 14, 0.28)',
              tintOpacity: signals.shadow,
            }}
            style={{ position: 'absolute', inset: 0 }}
            className="pointer-events-none z-10"
          />
          <div
            ref={trackRef}
            className="relative z-20 inline-flex items-center gap-1 sm:gap-1.5"
          >
            {CURATED_TAGS.map((tag) => {
              const isActive = activeTag === tag
              const isHovered = hoveredTag === tag

              return (
                <button
                  key={tag}
                  ref={(el) => {
                    if (el) {
                      buttonRefs.current.set(tag, el)
                    } else {
                      buttonRefs.current.delete(tag)
                    }
                  }}
                  type="button"
                  aria-pressed={isActive}
                  onPointerEnter={() => handleTagEnter(tag)}
                  onFocus={() => handleTagEnter(tag)}
                  onBlur={scheduleHideLens}
                  onClick={() => onSelectTag(tag)}
                  className={`relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full px-4 py-1.5 text-[13px] font-medium tracking-[-0.01em] whitespace-nowrap transition-colors duration-200 outline-none select-none ${
                    isActive || isHovered ? 'text-white' : 'text-[#808080]'
                  }`}
                >
                  {tag}
                </button>
              )
            })}
          </div>
        </div>
      </nav>
    </div>
  )
}
