import {
  type MouseEvent,
  type PointerEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { Check } from 'lucide-react'
import liquidGL, { type LiquidGLLens } from '../lib/liquidGL'

export interface LiquidGlassSaveButtonProps {
  isSaved: boolean
  active: boolean
  snapshotSelector: string
  anchorSelector?: string
  zIndex?: number
  ariaLabel?: string
  className?: string
  onClick: (event: MouseEvent<HTMLButtonElement>) => void
  onPointerDown?: (event: PointerEvent<HTMLButtonElement>) => void
}

type GlassStatus = 'initializing' | 'ready' | 'fallback'

let cachedWebGL2Support: boolean | null = null

function checkWebGL2Support(): boolean {
  if (typeof window === 'undefined') return false
  if (
    (window as unknown as { __liquidGLNoWebGL__?: boolean })
      .__liquidGLNoWebGL__ === true
  ) {
    return false
  }
  if (cachedWebGL2Support !== null) return cachedWebGL2Support

  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
    cachedWebGL2Support = Boolean(gl)
  } catch {
    cachedWebGL2Support = false
  }
  return cachedWebGL2Support
}

function getGlassTint(isSaved: boolean): string {
  return isSaved ? 'rgba(255, 255, 255, 0.20)' : 'rgba(255, 255, 255, 0.08)'
}

function hideLensCanvas(lens: LiquidGLLens | null): void {
  const canvas = lens?.renderer?.canvas
  if (canvas) {
    canvas.style.transition = 'none'
    canvas.style.opacity = '0'
    canvas.style.visibility = 'hidden'
  }
}

function revealLensCanvas(lens: LiquidGLLens | null): void {
  const canvas = lens?.renderer?.canvas
  if (canvas) {
    canvas.style.visibility = 'visible'
    canvas.style.transition = 'opacity 100ms ease-out'
    canvas.style.opacity = '1'
  }
}

export function LiquidGlassSaveButton({
  isSaved,
  active,
  snapshotSelector,
  anchorSelector,
  zIndex = 20,
  ariaLabel,
  className = '',
  onClick,
  onPointerDown,
}: LiquidGlassSaveButtonProps) {
  const reactId = useId()
  const targetId = `pintro-lg-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const lensRef = useRef<LiquidGLLens | null>(null)
  const initialSavedRef = useRef(isSaved)
  const webglSupported = checkWebGL2Support()
  const [status, setStatus] = useState<GlassStatus>(() =>
    webglSupported ? 'initializing' : 'fallback',
  )

  useEffect(() => {
    initialSavedRef.current = isSaved
  }, [isSaved])

  useEffect(() => {
    const button = buttonRef.current

    if (!active || typeof window === 'undefined' || !webglSupported) {
      if (button && webglSupported) {
        button.style.transition = 'none'
        button.style.opacity = '0'
        button.style.visibility = 'hidden'
      }
      return
    }

    let cancelled = false
    let initTimeoutId: number | null = null
    let revealRafId: number | null = null

    if (button) {
      button.style.transition = 'none'
      button.style.opacity = '0'
      button.style.visibility = 'hidden'
    }

    const destroyLens = () => {
      if (initTimeoutId !== null) {
        window.clearTimeout(initTimeoutId)
        initTimeoutId = null
      }
      if (revealRafId !== null) {
        window.cancelAnimationFrame(revealRafId)
        revealRafId = null
      }
      if (lensRef.current) {
        hideLensCanvas(lensRef.current)
        try {
          lensRef.current.destroy()
        } catch {
          // Ignore teardown errors
        }
        lensRef.current = null
      }
    }

    const failToFallback = () => {
      destroyLens()
      if (!cancelled) {
        if (buttonRef.current) {
          buttonRef.current.style.visibility = 'visible'
          buttonRef.current.style.opacity = '1'
        }
        setStatus('fallback')
      }
    }

    const targetSelector = `[data-liquid-save-target="${targetId}"]`
    const targetNode = document.querySelector(targetSelector)
    const snapshotNode = document.querySelector(snapshotSelector)
    if (!targetNode || !snapshotNode) {
      failToFallback()
      return
    }

    try {
      const result = liquidGL({
        engine: 'webgl2',
        target: targetSelector,
        snapshot: snapshotSelector,
        anchor: anchorSelector,
        resolution: 1.5,
        zIndex,
        content: false,
        refraction: 0.04,
        aberration: 0,
        bevelDepth: 0.13,
        bevelWidth: 0.26,
        frost: 0.35,
        magnify: 1.05,
        shadow: false,
        specular: false,
        interaction: 'fluid',
        interactionStrength: 0.4,
        interactionRadius: 0.38,
        interactionViscosity: 0.62,
        reveal: 'none',
        manualReveal: true,
        tint: getGlassTint(initialSavedRef.current),
        on: {
          init(instance) {
            if (initTimeoutId !== null) {
              window.clearTimeout(initTimeoutId)
              initTimeoutId = null
            }

            if (
              cancelled ||
              !instance.renderer ||
              instance.renderer._backendFailed ||
              !instance.renderer.hasTexture
            ) {
              try {
                instance.destroy()
              } catch {
                // Ignore
              }
              if (lensRef.current === instance) {
                lensRef.current = null
              }
              if (!cancelled) {
                failToFallback()
              }
              return
            }

            // Flip canvas visibility to visible while opacity is still 0, then force a synchronous
            // textured WebGL2 draw pass so Safari never presents an uncomposited white IOSurface frame.
            const canvas = instance.renderer.canvas
            if (canvas) {
              canvas.style.transition = 'none'
              canvas.style.opacity = '0'
              canvas.style.visibility = 'visible'
            }
            try {
              instance.renderer._renderSignature = null
              instance.renderer.render?.()
            } catch {
              // Ignore
            }

            revealRafId = window.requestAnimationFrame(() => {
              revealRafId = null
              if (cancelled) return
              revealLensCanvas(instance)
              setStatus('ready')
            })
          },
        },
      })

      const lens = Array.isArray(result) ? result[0] : result
      hideLensCanvas(lens ?? null)

      if (
        cancelled ||
        !lens ||
        !lens.renderer ||
        lens.renderer._backendFailed
      ) {
        try {
          lens?.destroy()
        } catch {
          // Ignore
        }
        if (!cancelled) {
          failToFallback()
        }
        return
      }

      lensRef.current = lens

      initTimeoutId = window.setTimeout(() => {
        initTimeoutId = null
        if (cancelled) return
        const current = lensRef.current
        if (
          !current ||
          !current.renderer ||
          current.renderer._backendFailed ||
          !current.renderer.hasTexture
        ) {
          failToFallback()
        }
      }, 3000)
    } catch {
      failToFallback()
    }

    return () => {
      cancelled = true
      destroyLens()
      if (button && webglSupported) {
        button.style.transition = 'none'
        button.style.opacity = '0'
        button.style.visibility = 'hidden'
      }
      setStatus(webglSupported ? 'initializing' : 'fallback')
    }
  }, [active, anchorSelector, snapshotSelector, targetId, webglSupported, zIndex])

  useEffect(() => {
    if (!active || status !== 'ready' || !lensRef.current) return
    try {
      lensRef.current.setTint(getGlassTint(isSaved))
    } catch {
      // Ignore runtime tint errors
    }
  }, [active, isSaved, status])

  const isFallback = status === 'fallback'
  const isReady = active && status === 'ready'

  const fallbackClasses = isSaved
    ? 'border border-white/15 bg-[#1a1a1a]/90 text-white backdrop-blur-md hover:bg-[#262626]'
    : 'border border-white/25 bg-white/[0.12] text-white backdrop-blur-md hover:border-white/40'

  const initializingClasses =
    'border border-transparent bg-transparent text-transparent shadow-none'

  const glassClasses = isSaved
    ? 'border border-white/40 bg-white/[0.12] text-white shadow-[0_6px_18px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.38),inset_0_-1px_0_rgba(255,255,255,0.10)] hover:border-white/55'
    : 'border border-white/25 bg-transparent text-white shadow-[0_6px_18px_rgba(0,0,0,0.22),inset_0_1px_0_rgba(255,255,255,0.30),inset_0_-1px_0_rgba(255,255,255,0.08)] hover:border-white/40'

  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={ariaLabel}
      aria-pressed={isSaved}
      onPointerDown={onPointerDown}
      onClick={onClick}
      style={
        isFallback
          ? undefined
          : isReady
            ? {
                zIndex,
                opacity: 1,
                visibility: 'visible',
                transition: 'opacity 100ms ease-out',
              }
            : {
                zIndex,
                opacity: 0,
                visibility: 'hidden',
                transition: 'none',
              }
      }
      className={`relative flex h-8 cursor-pointer items-center justify-center rounded-full px-3.5 text-xs font-medium ${
        isFallback
          ? `transition-colors ${fallbackClasses}`
          : isReady
            ? glassClasses
            : initializingClasses
      } ${className}`}
    >
      <span
        data-liquid-save-target={targetId}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full"
      />
      <span
        data-liquid-ignore=""
        className="relative z-[3] inline-flex items-center gap-1"
        style={
          !isFallback
            ? { textShadow: '0 1px 2px rgba(0, 0, 0, 0.45)' }
            : undefined
        }
      >
        {isSaved && <Check size={12} strokeWidth={2.5} />}
        <span>{isSaved ? 'Saved' : 'Save'}</span>
      </span>
    </button>
  )
}
