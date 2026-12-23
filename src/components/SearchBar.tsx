import { type KeyboardEvent, useRef } from 'react'
import { Glass, type GlassOptics } from '@samasante/liquid-glass'
import { Search } from 'lucide-react'

export interface SearchBarProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  ariaLabel?: string
}

const SEARCH_GLASS_OPTICS: Partial<GlassOptics> = {
  depth: 0.72,
  curvature: 0.08,
  bend: 0.48,
  bendWidth: 0.16,
  strength: 0.2,
  dispersion: 0.26,
  frost: 0.8,
  saturate: 1.85,
  brightness: 0.0,
  specular: 1.0,
  sheen: 0.94,
  sheenWidth: 2.0,
  sheenFalloff: 2.4,
  sheenAngle: 135,
  sheenDark: false,
  glow: 0.12,
  glowSpread: 0.22,
  glowFalloff: 2.8,
  clipToShape: true,
  softEdge: true,
  edgeShadow: '0 10px 28px -6px rgba(0, 0, 0, 0.85), 0 2px 6px rgba(0, 0, 0, 0.6)',
  edgeInsetShadow:
    'inset 0 1px 1px rgba(255, 255, 255, 0.24), inset 0 -1px 1px rgba(255, 255, 255, 0.08)',
}

export function SearchBar({
  value,
  onChange,
  placeholder = 'Search Pintro',
  ariaLabel = 'Search wallpapers',
}: SearchBarProps) {
  const inputRef = useRef<HTMLInputElement>(null)

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      inputRef.current?.blur()
    }
  }

  return (
    <div role="search" aria-label={ariaLabel} className="w-full">
      <div className="search-glass-shell relative isolate mx-auto h-11 w-full max-w-[540px] rounded-full">
        <Glass
          radius={22}
          optics={SEARCH_GLASS_OPTICS}
          overlay={<div className="search-glass-surface" />}
          style={{ position: 'absolute', inset: 0, borderRadius: 22 }}
          className="pointer-events-none z-0"
        />
        <label className="group relative z-10 flex h-full w-full cursor-text items-center gap-3 rounded-full px-4">
          <Search
            size={17}
            strokeWidth={1.75}
            aria-hidden="true"
            className="shrink-0 text-[#8a8a8a] transition-colors duration-200 group-hover:text-neutral-200 group-focus-within:text-white"
          />
          <input
            ref={inputRef}
            type="text"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            aria-label={ariaLabel}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            className="w-full bg-transparent text-sm text-white placeholder:text-[#8a8a8a] outline-none"
          />
        </label>
      </div>
    </div>
  )
}
