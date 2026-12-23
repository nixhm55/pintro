import { useEffect, useState } from 'react'
import { SearchBar } from './SearchBar'
import { TagBar } from './TagBar'

export interface HeaderProps {
  searchQuery: string
  activeTag: string
  onSearchChange: (value: string) => void
  onSelectTag: (tag: string) => void
  onHomeReset: () => void
}

function PrMonogram() {
  return (
    <svg
      width="32"
      height="26"
      viewBox="0 0 36 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="block h-[26px] w-auto text-white"
    >
      {/* Geometric editorial Capital P */}
      <path
        d="M2.5 24.5V3.5H12.2C16.95 3.5 20.1 6.25 20.1 10.6C20.1 14.95 16.95 17.7 12.2 17.7H7.3V24.5H2.5ZM7.3 13.75H11.85C14.1 13.75 15.35 12.55 15.35 10.6C15.35 8.65 14.1 7.45 11.85 7.45H7.3V13.75Z"
        fill="currentColor"
      />
      {/* Sculptural tight-kerned lowercase r */}
      <path
        d="M22.2 24.5V10.1H26.6V12.85C27.55 10.75 29.4 9.7 31.8 9.7C32.45 9.7 33.05 9.8 33.5 9.95V14.35C32.9 14.15 32.25 14.05 31.45 14.05C28.65 14.05 26.85 15.55 26.85 18.65V24.5H22.2Z"
        fill="currentColor"
      />
    </svg>
  )
}

export function Header({
  searchQuery,
  activeTag,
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
      <div className="mx-auto grid w-full grid-cols-[auto_1fr] items-center gap-3 px-4 pt-4 pb-2 sm:grid-cols-[1fr_minmax(0,540px)_1fr] sm:px-6 sm:pt-5">
        <div className="flex items-center justify-start">
          <button
            type="button"
            onClick={onHomeReset}
            aria-label="Pintro Home"
            className="inline-flex cursor-pointer items-center rounded-lg py-1 pr-1.5 transition-opacity duration-200 hover:opacity-75 focus-visible:opacity-80 outline-none"
          >
            <PrMonogram />
          </button>
        </div>

        <div className="w-full">
          <SearchBar value={searchQuery} onChange={onSearchChange} />
        </div>

        <div className="hidden sm:block" aria-hidden="true" />
      </div>

      <div className="pb-2">
        <TagBar activeTag={activeTag} onSelectTag={onSelectTag} />
      </div>
    </header>
  )
}
