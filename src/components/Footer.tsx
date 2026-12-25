import { useEffect, useState } from 'react'
import { X } from 'lucide-react'

type InfoModalKey = 'about' | 'license' | 'privacy' | 'terms'

interface InfoModalContent {
  title: string
  subtitle: string
  paragraphs: readonly string[]
}

export interface FooterProps {
  showUpper?: boolean
}

const INFO_LINKS: readonly { label: string; key: InfoModalKey }[] = [
  { label: 'About Pintro', key: 'about' },
  { label: '4K License', key: 'license' },
  { label: 'Privacy', key: 'privacy' },
  { label: 'Terms', key: 'terms' },
]

const INFO_CONTENT: Record<InfoModalKey, InfoModalContent> = {
  about: {
    title: 'About Pintro',
    subtitle: 'Independent 4K Visual Archive · Est. 2026',
    paragraphs: [
      'Pintro is an independent, curated 4K visual archive founded in 2026 by nixhm. Every piece in the collection is selected for tonal depth, composition, and clarity across modern high-DPI displays.',
      'Built for minimal desktop and mobile setups, Pintro pairs instant high-resolution previews with original, uncompressed lossless PNG downloads in a distraction-free interface.',
    ],
  },
  license: {
    title: '4K License',
    subtitle: 'Personal Customization & Usage Rights',
    paragraphs: [
      'All wallpapers available on Pintro are free to download and use for personal desktop, laptop, tablet, and mobile customization.',
      'Commercial redistribution, mirroring, or resale of these files as wallpaper packs, stock bundles, or paid digital assets is not permitted without prior written permission.',
    ],
  },
  privacy: {
    title: 'Privacy',
    subtitle: 'Zero Trackers · Local-First Preferences',
    paragraphs: [
      'Pintro requires no account or login and uses zero third-party advertising trackers, behavioral analytics, or cross-site cookies.',
      'Your saved and hidden wallpaper preferences are stored strictly locally inside your browser via localStorage and never leave your device.',
    ],
  },
  terms: {
    title: 'Terms',
    subtitle: 'Archive Access & Download Terms',
    paragraphs: [
      'By accessing and downloading wallpapers from the Pintro archive, you agree to use all media in accordance with the 4K License for personal, non-commercial setups.',
      'The archive is provided as-is without warranty. Automated scraping, bulk hotlinking, or abuse of download endpoints is prohibited to keep delivery fast and reliable for everyone.',
    ],
  },
}

export function Footer({ showUpper = true }: FooterProps) {
  const [activeModal, setActiveModal] = useState<InfoModalKey | null>(null)

  useEffect(() => {
    if (!activeModal) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActiveModal(null)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeModal])

  const modalContent = activeModal ? INFO_CONTENT[activeModal] : null

  return (
    <>
      <footer className="mt-2 w-full bg-black sm:mt-4">
        <div
          className={`mx-auto w-full px-4 pb-8 sm:px-6 ${
            showUpper ? 'pt-6 sm:pt-7' : 'pt-2 sm:pt-3'
          }`}
        >
          {showUpper && (
            <div className="flex flex-col justify-between gap-6 pb-5 md:flex-row md:items-end md:gap-10">
              {/* Left: Brand Identity & Single-Line Tagline */}
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <span className="text-[18px] font-semibold tracking-[-0.03em] text-white">
                    Pintro
                  </span>
                  <span className="rounded-full border border-white/[0.1] px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-white/45">
                    EST. 2026
                  </span>
                </div>
                <p className="mt-2.5 text-[13px] leading-relaxed text-white/45 md:whitespace-nowrap">
                  A curated 4K wallpaper archive crafted for minimal desktops.
                </p>
              </div>

              {/* Right: Horizontal Information Links aligned with bottom baseline */}
              <nav
                aria-label="Footer information"
                className="flex shrink-0 flex-wrap items-center justify-start gap-x-8 gap-y-2 md:justify-end md:gap-x-10 lg:gap-x-12"
              >
                {INFO_LINKS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setActiveModal(item.key)}
                    className="cursor-pointer whitespace-nowrap text-[13px] leading-relaxed text-white/55 transition-colors duration-200 hover:text-white"
                  >
                    {item.label}
                  </button>
                ))}
              </nav>
            </div>
          )}

          {/* Bottom Legal & Colophon Bar (True 3-Column Dead-Center Grid on Desktop) */}
          <div className="flex flex-col items-center gap-3 border-t border-white/[0.06] pt-5 text-center text-[12px] text-white/40 md:grid md:grid-cols-[1fr_auto_1fr] md:items-center md:gap-4 md:text-left">
            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 md:justify-start md:justify-self-start">
              <span>© 2026 Pintro. All rights reserved.</span>
              <span aria-hidden="true" className="text-white/20">
                ·
              </span>
              <span>Since 2026</span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center md:justify-self-center">
              <span>4K Archive</span>
              <span aria-hidden="true" className="text-white/20">
                ·
              </span>
              <span>Curated by nixhm</span>
            </div>

            <a
              href="mailto:nixhm@pintro.art"
              className="inline-flex cursor-pointer items-center justify-center gap-x-2 text-[12px] text-white/40 transition-colors duration-200 hover:text-white/90 md:justify-self-end"
            >
              <span>Contact</span>
              <span aria-hidden="true" className="text-white/20">
                ·
              </span>
              <span>nixhm@pintro.art</span>
            </a>
          </div>
        </div>
      </footer>

      {modalContent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pintro-info-modal-title"
          onClick={() => setActiveModal(null)}
          className="macos-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="macos-frosted-modal w-full max-w-[440px] rounded-[20px] p-6 sm:p-7"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3
                  id="pintro-info-modal-title"
                  className="text-[16px] font-semibold tracking-[-0.02em] text-white"
                >
                  {modalContent.title}
                </h3>
                <p className="mt-1 text-[12px] text-white/50">{modalContent.subtitle}</p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setActiveModal(null)}
                className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/[0.10] bg-white/[0.08] text-white/75 transition-colors hover:bg-white/[0.16] hover:text-white"
              >
                <X size={14} strokeWidth={1.75} />
              </button>
            </div>

            <div className="mt-4 space-y-3 border-t border-white/[0.10] pt-4 text-[13px] leading-relaxed text-white/75">
              {modalContent.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
