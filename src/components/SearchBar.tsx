import { type KeyboardEvent, useRef } from 'react'
import { Search } from 'lucide-react'

export interface SearchBarProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  ariaLabel?: string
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
      <label className="group mx-auto flex h-11 w-full max-w-[540px] cursor-text items-center gap-3 rounded-full border border-white/[0.15] bg-[#000000] px-4 transition-colors duration-200 focus-within:border-white/[0.28]">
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
  )
}
