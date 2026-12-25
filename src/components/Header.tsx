import type { SearchSuggestion } from '../utils/searchEngine'
import { SearchBar } from './SearchBar'
import { TagBar } from './TagBar'

export interface HeaderProps {
  searchQuery: string
  activeTag: string
  showTagBar?: boolean
  suggestions?: readonly SearchSuggestion[]
  onSearchChange: (value: string) => void
  onSelectSuggestion?: (suggestion: SearchSuggestion) => void
  onSelectTag: (tag: string) => void
  onHomeReset: () => void
}

export function Header({
  searchQuery,
  activeTag,
  showTagBar = true,
  suggestions = [],
  onSearchChange,
  onSelectSuggestion,
  onSelectTag,
  onHomeReset,
}: HeaderProps) {
  return (
    <header className="relative z-40 w-full bg-gradient-to-b from-black/90 via-black/55 to-transparent">
      <div
        className={`mx-auto grid w-full grid-cols-[auto_1fr] items-center gap-3 px-4 pt-4 sm:grid-cols-[1fr_minmax(0,540px)_1fr] sm:px-6 sm:pt-5 ${
          showTagBar ? 'pb-2' : 'pb-3'
        }`}
      >
        <div className="flex items-center justify-start">
          <button
            type="button"
            onClick={onHomeReset}
            aria-label="Pintro Home"
            style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
            className="inline-flex h-11 cursor-pointer select-none items-center rounded-lg pr-1.5 text-[30px] leading-none font-normal tracking-[-0.03em] text-white antialiased transition-opacity duration-200 outline-none hover:opacity-85 sm:text-[34px]"
          >
            Pr
          </button>
        </div>

        <div className="w-full">
          <SearchBar
            value={searchQuery}
            onChange={onSearchChange}
            suggestions={suggestions}
            onSelectSuggestion={onSelectSuggestion}
          />
        </div>

        <div className="hidden sm:block" aria-hidden="true" />
      </div>

      {showTagBar && (
        <div className="pb-2">
          <TagBar activeTag={activeTag} onSelectTag={onSelectTag} />
        </div>
      )}
    </header>
  )
}
