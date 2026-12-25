import { SITE_CATEGORIES, type WallpaperItem } from '../data/wallpapers'

export interface SearchSuggestion {
  label: string
  kind: 'category' | 'title' | 'tag'
}

const SYNONYM_MAP: Readonly<Record<string, readonly string[]>> = {
  // Named figures & nicknames
  mj: ['michael jackson', 'king of pop', 'pop'],
  cr7: ['cristiano ronaldo', 'ronaldo', 'football'],
  ronaldo: ['cristiano ronaldo', 'cr7', 'football', 'soccer'],
  ali: ['muhammad ali', 'boxing', 'boxer'],
  davinci: ['leonardo da vinci', 'mona lisa', 'last supper'],
  'da vinci': ['leonardo da vinci', 'mona lisa', 'last supper'],
  vangogh: ['van gogh', 'vincent van gogh', 'starry night'],
  'van gogh': ['vincent van gogh', 'starry night'],
  lv: ['louis vuitton', 'luxury'],
  rl: ['ralph lauren', 'polo', 'luxury'],
  f40: ['ferrari', 'supercar', 'cars'],
  // Monochrome & color concepts
  bw: ['monochrome', 'black and white'],
  'b&w': ['monochrome', 'black and white'],
  blackandwhite: ['monochrome', 'black and white'],
  grayscale: ['monochrome', 'black and white'],
  red: ['crimson', 'scarlet', 'red'],
  crimson: ['red', 'scarlet'],
  scarlet: ['red', 'crimson'],
  gold: ['golden', 'gold'],
  golden: ['gold', 'golden'],
  fire: ['flame', 'flames', 'inferno', 'blazing', 'burning'],
  flame: ['fire', 'flames', 'inferno', 'blazing'],
  flames: ['fire', 'flame', 'inferno', 'blazing'],
  // People & gender
  girl: ['woman', 'female', 'goddess', 'portrait', 'portraits'],
  woman: ['girl', 'female', 'goddess', 'portrait', 'portraits'],
  female: ['woman', 'girl', 'goddess', 'portrait'],
  man: ['boy', 'male', 'warrior', 'knight', 'portrait', 'portraits'],
  boy: ['man', 'male', 'portrait'],
  male: ['man', 'boy', 'warrior', 'portrait'],
  // Eras, cultures & heritage
  old: ['vintage', 'retro', 'ancient', 'classic', 'classical', 'historical', 'renaissance', 'baroque'],
  vintage: ['retro', 'old', 'classic', 'historical'],
  retro: ['vintage', 'old', 'classic'],
  classic: ['classical', 'vintage', 'retro', 'old', 'masterpiece'],
  classical: ['classic', 'ancient', 'renaissance', 'baroque', 'fine art'],
  ancient: ['greek', 'roman', 'classical', 'historical', 'mythology', 'temple'],
  roman: ['ancient', 'greek', 'classical', 'warrior', 'spartan', 'historical'],
  greek: ['ancient', 'classical', 'parthenon', 'mythology', 'temple'],
  japanese: ['samurai', 'hokusai', 'ukiyo-e', 'oriental', 'asian'],
  asian: ['japanese', 'chinese', 'oriental'],
  indian: ['traditional', 'ornate', 'heritage', 'ancient'],
  medieval: ['knight', 'knights', 'crusader', 'armor', 'dark fantasy'],
  // Aesthetics & art styles
  painting: ['art', 'fine art', 'oil painting', 'fresco', 'masterpiece', 'renaissance'],
  paintings: ['art', 'fine art', 'oil painting', 'fresco', 'masterpiece'],
  art: ['fine art', 'painting', 'oil painting', 'illustration', 'sketch', 'masterpiece'],
  aesthetic: ['minimal', 'dreamcore', 'moody', 'surreal', 'ethereal', 'cinematic', 'art'],
  minimalist: ['minimal', 'clean'],
  minimal: ['minimalist', 'clean'],
  dark: ['dark fantasy', 'moody', 'night', 'shadow', 'black'],
  fantasy: ['dark fantasy', 'surreal', 'mythology', 'ethereal', 'angel'],
  movie: ['cinema', 'cinematic', 'hollywood'],
  film: ['cinema', 'cinematic', 'hollywood'],
  car: ['cars', 'supercar', 'automotive', 'ferrari'],
  cars: ['car', 'supercar', 'automotive', 'ferrari'],
  horse: ['horses', 'stallion', 'steed', 'rider', 'horseman'],
  horses: ['horse', 'stallion', 'steed', 'rider', 'horseman'],
  ocean: ['sea', 'waves', 'water'],
  sea: ['ocean', 'waves', 'water'],
  space: ['cosmic', 'stars', 'galaxy', 'night'],
  angel: ['angels', 'archangel', 'wings', 'celestial', 'fallen angel'],
  warrior: ['warriors', 'knight', 'knights', 'samurai', 'spartan', 'fighter'],
  knight: ['knights', 'crusader', 'warrior', 'armor'],
}

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function splitWords(value: string): string[] {
  return normalizeSearchText(value)
    .split(/[^a-z0-9&]+/)
    .filter(Boolean)
}

function getStemVariants(token: string): string[] {
  const variants = new Set<string>([token])
  if (token.length > 4 && token.endsWith('ies')) {
    variants.add(`${token.slice(0, -3)}y`)
  } else if (token.length > 3 && token.endsWith('es')) {
    variants.add(token.slice(0, -2))
    variants.add(token.slice(0, -1))
  } else if (token.length > 3 && token.endsWith('s')) {
    variants.add(token.slice(0, -1))
  }
  return Array.from(variants)
}

function boundedLevenshtein(a: string, b: string, maxDist: number): number {
  if (a === b) return 0
  const lenA = a.length
  const lenB = b.length
  if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1

  let prev = new Array<number>(lenB + 1)
  let curr = new Array<number>(lenB + 1)

  for (let j = 0; j <= lenB; j++) prev[j] = j

  for (let i = 1; i <= lenA; i++) {
    curr[0] = i
    let rowMin = curr[0]
    const chA = a.charCodeAt(i - 1)

    for (let j = 1; j <= lenB; j++) {
      const cost = chA === b.charCodeAt(j - 1) ? 0 : 1
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
      curr[j] = val
      if (val < rowMin) rowMin = val
    }

    if (rowMin > maxDist) return maxDist + 1
    const swap = prev
    prev = curr
    curr = swap
  }

  return prev[lenB]
}

interface IndexedWallpaper {
  item: WallpaperItem
  orderIndex: number
  titleNorm: string
  titleWords: string[]
  slugArtistNorm: string
  slugArtistWords: string[]
  categoryTagsNorm: string
  categoryTagWords: string[]
  keywordNorm: string
  keywordWords: string[]
  allTextNorm: string
}

const indexCache = new WeakMap<WallpaperItem, Omit<IndexedWallpaper, 'orderIndex'>>()

function getIndexedFields(item: WallpaperItem): Omit<IndexedWallpaper, 'orderIndex'> {
  const cached = indexCache.get(item)
  if (cached) return cached

  const titleNorm = normalizeSearchText(item.title)
  const slugArtistRaw = `${item.slug.replace(/-/g, ' ')} ${item.artist ?? ''}`
  const slugArtistNorm = normalizeSearchText(slugArtistRaw)

  const categoryTagsRaw = `${item.category} ${item.tags.join(' ')}`
  const categoryTagsNorm = normalizeSearchText(categoryTagsRaw)

  const extraKeywords = [
    ...(item.keywords ?? []),
    ...(item.searchTerms ?? []),
    ...(item.dominantColors ?? []),
    ...(item.mood ?? []),
  ].join(' ')
  const keywordNorm = normalizeSearchText(extraKeywords)

  const built: Omit<IndexedWallpaper, 'orderIndex'> = {
    item,
    titleNorm,
    titleWords: splitWords(titleNorm),
    slugArtistNorm,
    slugArtistWords: splitWords(slugArtistNorm),
    categoryTagsNorm,
    categoryTagWords: splitWords(categoryTagsNorm),
    keywordNorm,
    keywordWords: splitWords(keywordNorm),
    allTextNorm: `${titleNorm} ${slugArtistNorm} ${categoryTagsNorm} ${keywordNorm}`,
  }

  indexCache.set(item, built)
  return built
}

function matchWordList(
  token: string,
  words: readonly string[],
  exactWeight: number,
  prefixWeight: number,
  fuzzyWeight: number,
): number {
  let best = 0
  const maxFuzzyDist = token.length >= 7 ? 2 : token.length >= 4 ? 1 : 0

  for (const word of words) {
    if (word === token) {
      return exactWeight
    }
    if (token.length >= 2 && word.startsWith(token)) {
      if (prefixWeight > best) best = prefixWeight
      continue
    }
    if (maxFuzzyDist > 0 && word.length >= 3) {
      const dist = boundedLevenshtein(token, word, maxFuzzyDist)
      if (dist <= maxFuzzyDist) {
        const score = dist === 1 ? fuzzyWeight : Math.round(fuzzyWeight * 0.72)
        if (score > best) best = score
      }
    }
  }

  return best
}

function scoreSingleToken(token: string, doc: Omit<IndexedWallpaper, 'orderIndex'>): number {
  const variants = getStemVariants(token)
  let best = 0

  for (const variant of variants) {
    const titleScore = matchWordList(variant, doc.titleWords, 90, 62, 38)
    if (titleScore > best) best = titleScore

    const slugArtistScore = matchWordList(variant, doc.slugArtistWords, 72, 48, 30)
    if (slugArtistScore > best) best = slugArtistScore

    const tagScore = matchWordList(variant, doc.categoryTagWords, 60, 42, 26)
    if (tagScore > best) best = tagScore

    if (doc.keywordWords.length > 0) {
      const kwScore = matchWordList(variant, doc.keywordWords, 52, 36, 22)
      if (kwScore > best) best = kwScore
    }
  }

  // Synonym & concept expansion if direct match is weak or absent
  if (best < 40) {
    const synonyms = SYNONYM_MAP[token]
    if (synonyms) {
      for (const syn of synonyms) {
        if (syn.includes(' ')) {
          if (doc.allTextNorm.includes(syn)) {
            best = Math.max(best, doc.titleNorm.includes(syn) ? 68 : 38)
          }
        } else {
          const synTitle = matchWordList(syn, doc.titleWords, 56, 36, 0)
          const synTag = matchWordList(syn, doc.categoryTagWords, 36, 24, 0)
          const synKw =
            doc.keywordWords.length > 0 ? matchWordList(syn, doc.keywordWords, 32, 22, 0) : 0
          best = Math.max(best, synTitle, synTag, synKw)
        }
      }
    }
  }

  return best
}

export function searchWallpapers(
  wallpapers: readonly WallpaperItem[],
  rawQuery: string,
): WallpaperItem[] {
  const normalizedQuery = normalizeSearchText(rawQuery)
  if (!normalizedQuery) return [...wallpapers]

  const tokens = splitWords(normalizedQuery)
  if (tokens.length === 0) return [...wallpapers]

  // Check whole-phrase synonym expansion (e.g. "b&w", "da vinci", "van gogh")
  const phraseSynonyms = SYNONYM_MAP[normalizedQuery] ?? []

  const scored: Array<{
    item: WallpaperItem
    score: number
    matchedTokens: number
    orderIndex: number
  }> = []

  for (let i = 0; i < wallpapers.length; i++) {
    const item = wallpapers[i]
    const doc = getIndexedFields(item)

    let totalScore = 0
    let matchedTokens = 0

    // High-signal phrase bonuses
    if (doc.titleNorm === normalizedQuery) {
      totalScore += 260
    } else if (doc.titleNorm.startsWith(normalizedQuery)) {
      totalScore += 160
    } else if (doc.titleNorm.includes(normalizedQuery)) {
      totalScore += 110
    } else if (doc.categoryTagsNorm.includes(normalizedQuery)) {
      totalScore += 75
    } else if (doc.keywordNorm.includes(normalizedQuery)) {
      totalScore += 60
    }

    for (const syn of phraseSynonyms) {
      if (doc.allTextNorm.includes(syn)) {
        totalScore += doc.titleNorm.includes(syn) ? 130 : 70
      }
    }

    for (const token of tokens) {
      const tokenScore = scoreSingleToken(token, doc)
      if (tokenScore > 0) {
        matchedTokens += 1
        totalScore += tokenScore
      }
    }

    if (matchedTokens === 0 && totalScore === 0) continue

    // Multi-token coverage bonus: items matching all tokens always rank highest
    if (matchedTokens === tokens.length) {
      totalScore += 140 + matchedTokens * 25
    }

    scored.push({
      item,
      score: totalScore,
      matchedTokens,
      orderIndex: i,
    })
  }

  // Strict precision for 1-2 word queries; graceful partial fallback only if 3+ word query has 0 full matches
  const fullMatches = scored.filter((entry) => entry.matchedTokens === tokens.length || entry.score >= 120)
  const finalPool =
    fullMatches.length > 0
      ? fullMatches
      : tokens.length >= 3
        ? scored.filter((entry) => entry.matchedTokens >= tokens.length - 1)
        : []

  finalPool.sort(
    (a, b) =>
      b.matchedTokens - a.matchedTokens ||
      b.score - a.score ||
      a.orderIndex - b.orderIndex,
  )

  return finalPool.map((entry) => entry.item)
}

export function getSearchSuggestions(
  wallpapers: readonly WallpaperItem[],
  rawQuery: string,
  limit = 6,
): SearchSuggestion[] {
  const q = normalizeSearchText(rawQuery)
  if (q.length < 2) return []

  const candidates = new Map<string, { label: string; kind: SearchSuggestion['kind']; score: number }>()

  const consider = (label: string, kind: SearchSuggestion['kind'], baseBoost: number) => {
    const norm = normalizeSearchText(label)
    if (!norm || norm === q) return

    let matchScore = 0
    if (norm.startsWith(q)) {
      matchScore = 100 + baseBoost
    } else if (norm.includes(q)) {
      matchScore = 65 + baseBoost
    } else if (q.length >= 4 && !q.includes(' ')) {
      const words = splitWords(norm)
      for (const word of words) {
        if (word.startsWith(q)) {
          matchScore = Math.max(matchScore, 80 + baseBoost)
        } else if (boundedLevenshtein(q, word, 1) <= 1) {
          matchScore = Math.max(matchScore, 45 + baseBoost)
        }
      }
    }

    if (matchScore === 0) return
    const existing = candidates.get(norm)
    if (!existing || matchScore > existing.score) {
      candidates.set(norm, { label, kind, score: matchScore })
    }
  }

  for (const cat of SITE_CATEGORIES) {
    consider(cat, 'category', 25)
  }

  const tagCounts = new Map<string, number>()
  for (const item of wallpapers) {
    consider(item.title, 'title', 18)
    for (const tag of item.tags) {
      const normTag = normalizeSearchText(tag)
      tagCounts.set(normTag, (tagCounts.get(normTag) ?? 0) + 1)
    }
    for (const kw of item.keywords ?? []) {
      const normKw = normalizeSearchText(kw)
      tagCounts.set(normKw, (tagCounts.get(normKw) ?? 0) + 1)
    }
  }

  for (const [tag, count] of tagCounts.entries()) {
    consider(tag, 'tag', Math.min(15, count))
  }

  return Array.from(candidates.values())
    .sort((a, b) => b.score - a.score || a.label.length - b.label.length)
    .slice(0, limit)
    .map(({ label, kind }) => ({ label, kind }))
}
