import { useEffect, useState } from 'react'
import { SearchBar } from './SearchBar'
import { TagBar } from './TagBar'

export interface HeaderProps {
  searchQuery: string
  activeTag: string
  showTagBar?: boolean
  onSearchChange: (value: string) => void
  onSelectTag: (tag: string) => void
  onHomeReset: () => void
}

export function Header({
  searchQuery,
  activeTag,
  showTagBar = true,
  onSearchChange,
  onSelectTag,
  onHomeReset,
}: HeaderProps) {
  const [isScrolled, setIsScrolled] = useState(false)

  useEffect(() => {
    const handleScroll = () => {
      const scrolled = window.scrollY > 4
      setIsScrolled((prev) => (prev === scrolled ? prev : scrolled))
    }

    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  return (
    <header
      className={`sticky top-0 z-40 w-full transition-colors duration-300 ${
        isScrolled
          ? 'bg-gradient-to-b from-black/70 via-black/30 to-transparent'
          : 'bg-gradient-to-b from-black/90 via-black/55 to-transparent'
      }`}
    >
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
            className="inline-flex cursor-pointer items-center rounded-lg py-1 pr-1.5 font-sans text-[21px] leading-none font-medium tracking-[-0.02em] text-white/95 transition-opacity duration-200 hover:opacity-75 focus-visible:opacity-80 outline-none"
          >
            Pr
          </button>
        </div>

        <div className="w-full">
          <SearchBar value={searchQuery} onChange={onSearchChange} />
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
