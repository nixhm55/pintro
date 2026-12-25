import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import type { SearchSuggestion } from '../utils/searchEngine'

export interface SearchBarProps {
  value: string
  onChange: (value: string) => void
  suggestions?: readonly SearchSuggestion[]
  onSelectSuggestion?: (suggestion: SearchSuggestion) => void
  placeholder?: string
  ariaLabel?: string
}

export function SearchBar({
  value,
  onChange,
  suggestions = [],
  onSelectSuggestion,
  placeholder = 'Search Pintro',
  ariaLabel = 'Search wallpapers',
}: SearchBarProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [isFocused, setIsFocused] = useState(false)
  const [highlightedIdx, setHighlightedIdx] = useState(-1)

  const showSuggestions = isFocused && value.trim().length >= 2 && suggestions.length > 0
  const activeHighlightedIdx = highlightedIdx < suggestions.length ? highlightedIdx : -1

  useEffect(() => {
    if (!isFocused) return
    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsFocused(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown, true)
    return () => document.removeEventListener('pointerdown', handlePointerDown, true)
  }, [isFocused])

  const commitSuggestion = (suggestion: SearchSuggestion) => {
    if (onSelectSuggestion) {
      onSelectSuggestion(suggestion)
    } else {
      onChange(suggestion.label)
    }
    setIsFocused(false)
    setHighlightedIdx(-1)
    inputRef.current?.blur()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setIsFocused(false)
      setHighlightedIdx(-1)
      inputRef.current?.blur()
      return
    }

    if (!showSuggestions) return

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setHighlightedIdx((prev) => (prev + 1) % suggestions.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlightedIdx((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1))
    } else if (
      event.key === 'Enter' &&
      activeHighlightedIdx >= 0 &&
      activeHighlightedIdx < suggestions.length
    ) {
      event.preventDefault()
      commitSuggestion(suggestions[activeHighlightedIdx])
    }
  }

  return (
    <div ref={containerRef} role="search" aria-label={ariaLabel} className="relative mx-auto w-full max-w-[540px]">
      <label className="group flex h-11 w-full cursor-text items-center gap-3 rounded-full border border-white/[0.15] bg-[#000000] px-4 transition-colors duration-200 focus-within:border-white/[0.28]">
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
          onFocus={() => setIsFocused(true)}
          onChange={(event) => {
            onChange(event.target.value)
            setHighlightedIdx(-1)
            setIsFocused(true)
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-expanded={showSuggestions}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          className="w-full bg-transparent text-sm text-white placeholder:text-[#8a8a8a] outline-none"
        />
      </label>

      {showSuggestions && (
        <ul
          role="listbox"
          className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-white/[0.10] bg-[#121212]/95 py-1.5 shadow-2xl backdrop-blur-xl"
        >
          {suggestions.map((item, idx) => {
            const isHighlighted = idx === activeHighlightedIdx
            return (
              <li key={`${item.kind}-${item.label}`} role="option" aria-selected={isHighlighted}>
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setHighlightedIdx(idx)}
                  onClick={() => commitSuggestion(item)}
                  className={`flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2 text-left text-[13px] transition-colors ${
                    isHighlighted
                      ? 'bg-white/[0.08] text-white'
                      : 'text-neutral-200 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5 truncate">
                    <Search size={13} strokeWidth={1.75} className="shrink-0 text-neutral-500" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.kind === 'category' && (
                    <span className="shrink-0 text-[10px] font-medium uppercase tracking-[0.08em] text-neutral-500">
                      Category
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
