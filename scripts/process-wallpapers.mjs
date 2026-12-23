import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

const PROJECT_ROOT = '/Users/mohammednisam/Downloads/pintro'
const SOURCE_ROOT = '/Users/mohammednisam/Downloads/wallpaper'
const THUMBS_DIR = path.join(PROJECT_ROOT, 'public/wallpapers/thumbs')
const FULL_DIR = path.join(PROJECT_ROOT, 'public/wallpapers/full')
const MANIFEST_PATH = path.join(PROJECT_ROOT, 'src/data/wallpapers.ts')
const LAYOUT_CONFIG_PATH = path.join(PROJECT_ROOT, 'src/data/layoutConfig.json')

const VALID_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp'])

const CATEGORY_MAP = {
  'azure-knight': 'Dark Fantasy',
  'baldwin-iv-1': 'Dark Fantasy',
  'baldwin-iv-2': 'Dark Fantasy',
  'cosmic-crusader': 'Dark Fantasy',
  'eagle-archer': 'Dark Fantasy',
  'emerald-blade': 'Dark Fantasy',
  'shadow-samurai': 'Dark Fantasy',
  'starlight-knight': 'Dark Fantasy',
  'warrior': 'Dark Fantasy',
  'ancient-sanctuary': 'Dark Fantasy',
  'spirit': 'Dark Fantasy',

  'blue-flame-stallion': 'Horses & Fire',
  'crimson-stallion': 'Horses & Fire',
  'ember-rider': 'Horses & Fire',
  'ghost-horse': 'Horses & Fire',
  'inferno-rider': 'Horses & Fire',
  'midnight-gallop': 'Horses & Fire',
  'blazing-steed': 'Horses & Fire',
  'phantom-rider': 'Horses & Fire',

  'batman': 'Superheroes',
  'superman-1': 'Superheroes',
  'superman-2': 'Superheroes',
  'superman-3': 'Superheroes',
  'superman-4': 'Superheroes',

  'angelina-jolie': 'Icons & Portraits',
  'che-guevara-1': 'Icons & Portraits',
  'che-guevara-2': 'Icons & Portraits',
  'christian-bale': 'Icons & Portraits',
  'michael-jackson': 'Icons & Portraits',
  'scarlet-portrait': 'Icons & Portraits',
  'blue-veil-1': 'Icons & Portraits',
  'blue-veil-2': 'Icons & Portraits',

  'muhammad-ali-1': 'Sports Legends',
  'muhammad-ali-2': 'Sports Legends',
  'ronaldo-1': 'Sports Legends',
  'ronaldo-2': 'Sports Legends',
  'ronaldo-3': 'Sports Legends',
  'ronaldo-4': 'Sports Legends',

  'louis-vuitton-1': 'Luxury & Fashion',
  'louis-vuitton-2': 'Luxury & Fashion',
  'ralph-lauren-polo-1': 'Luxury & Fashion',
  'ralph-lauren-polo-2': 'Luxury & Fashion',
  'ralph-lauren-polo-3': 'Luxury & Fashion',

  'baroque-heavens': 'Art & Architecture',
  'desert-sketch-1': 'Art & Architecture',
  'desert-sketch-2': 'Art & Architecture',
  'golden-stairway': 'Art & Architecture',
  'historical-gathering': 'Art & Architecture',
  'light-prism': 'Art & Architecture',
  'optical-illusion': 'Art & Architecture',

  'dreamcore': 'Dreamcore & Nature',
  'flower-room': 'Dreamcore & Nature',
  'mountain': 'Dreamcore & Nature',
  'desert-lions': 'Dreamcore & Nature',
  'night-owl': 'Dreamcore & Nature',
  'wild-silhouette': 'Dreamcore & Nature',
  'golden-cowboy': 'Dreamcore & Nature',

  'ferrari-f40': 'Cars & Retro',
  'macintosh': 'Cars & Retro',
  'train': 'Cars & Retro',
}

const TAG_MAP = {
  'azure-knight': ['knight', 'azure', 'blue', 'armor', 'dark fantasy', 'warrior', 'medieval', 'cinematic'],
  'baldwin-iv-1': ['baldwin', 'king baldwin', 'crusader', 'knight', 'mask', 'kingdom of heaven', 'historical', 'cinematic', 'portrait'],
  'baroque-heavens': ['baroque', 'painting', 'renaissance', 'clouds', 'sky', 'classical', 'art', 'angels', 'fine art'],
  'blue-flame-stallion': ['horse', 'stallion', 'blue', 'fire', 'flame', 'dark fantasy', 'animal', 'glow', 'cinematic'],
  'blue-veil-1': ['blue', 'veil', 'ethereal', 'portrait', 'atmospheric', 'minimal', 'cinematic', 'moody'],
  'cosmic-crusader': ['crusader', 'knight', 'cosmic', 'space', 'stars', 'galaxy', 'dark fantasy', 'warrior'],
  'crimson-stallion': ['horse', 'stallion', 'crimson', 'red', 'dark', 'animal', 'cinematic', 'moody'],
  'desert-sketch-1': ['desert', 'sketch', 'drawing', 'illustration', 'sand', 'dunes', 'minimal', 'art', 'monochrome'],
  'eagle-archer': ['eagle', 'archer', 'bow', 'warrior', 'fantasy', 'bird', 'cinematic', 'dark fantasy'],
  'ember-rider': ['rider', 'horse', 'ember', 'fire', 'sparks', 'dark fantasy', 'orange', 'cinematic'],
  'emerald-blade': ['emerald', 'green', 'sword', 'blade', 'warrior', 'dark fantasy', 'cinematic'],
  'ghost-horse': ['ghost', 'horse', 'ethereal', 'white', 'dark', 'fog', 'mist', 'fantasy', 'monochrome'],
  'golden-cowboy': ['cowboy', 'western', 'gold', 'golden', 'silhouette', 'cinematic', 'desert', 'sunset'],
  'inferno-rider': ['inferno', 'fire', 'flame', 'rider', 'horse', 'dark fantasy', 'red', 'orange', 'cinematic'],
  'light-prism': ['light', 'prism', 'abstract', 'minimal', 'rainbow', 'spectrum', 'refraction', 'dark', 'clean'],
  'midnight-gallop': ['horse', 'gallop', 'midnight', 'night', 'dark', 'moonlight', 'cinematic', 'animal'],
  'shadow-samurai': ['samurai', 'shadow', 'katana', 'japanese', 'warrior', 'dark', 'minimal', 'monochrome', 'cinematic'],
  'superman-3': ['superman', 'superhero', 'dc', 'hero', 'cape', 'cinematic', 'dark', 'comic'],
  'wild-silhouette': ['silhouette', 'wild', 'nature', 'minimal', 'dark', 'monochrome', 'atmospheric'],
  'ancient-sanctuary': ['ancient', 'sanctuary', 'temple', 'ruins', 'architecture', 'fantasy', 'atmospheric', 'cinematic'],
  'angelina-jolie': ['angelina jolie', 'portrait', 'celebrity', 'actress', 'cinema', 'hollywood', 'monochrome'],
  'baldwin-iv-2': ['baldwin', 'king baldwin', 'crusader', 'knight', 'mask', 'historical', 'cinematic', 'portrait'],
  'batman': ['batman', 'superhero', 'dc', 'gotham', 'dark knight', 'dark', 'cinematic', 'comic'],
  'blazing-steed': ['horse', 'steed', 'fire', 'flame', 'blazing', 'dark fantasy', 'cinematic', 'animal'],
  'blue-veil-2': ['blue', 'veil', 'ethereal', 'portrait', 'atmospheric', 'minimal', 'cinematic', 'moody'],
  'che-guevara-1': ['che guevara', 'portrait', 'historical', 'iconic', 'monochrome', 'vintage', 'retro'],
  'che-guevara-2': ['che guevara', 'portrait', 'historical', 'iconic', 'monochrome', 'vintage', 'retro'],
  'christian-bale': ['christian bale', 'portrait', 'actor', 'cinema', 'hollywood', 'american psycho', 'batman', 'moody'],
  'desert-lions': ['lion', 'lions', 'desert', 'wildlife', 'animal', 'sand', 'cinematic', 'nature'],
  'desert-sketch-2': ['desert', 'sketch', 'drawing', 'illustration', 'sand', 'dunes', 'minimal', 'art'],
  'dreamcore': ['dreamcore', 'liminal', 'surreal', 'nostalgia', 'ethereal', 'dream', 'aesthetic', 'weirdcore'],
  'ferrari-f40': ['ferrari', 'f40', 'car', 'supercar', 'automotive', 'retro', 'red', 'italian', 'luxury'],
  'flower-room': ['flower', 'floral', 'room', 'interior', 'surreal', 'dreamcore', 'botanical', 'aesthetic'],
  'golden-stairway': ['stairway', 'stairs', 'gold', 'golden', 'architecture', 'liminal', 'minimal', 'cinematic'],
  'historical-gathering': ['historical', 'painting', 'classical', 'art', 'crowd', 'fine art', 'vintage'],
  'louis-vuitton-1': ['louis vuitton', 'luxury', 'fashion', 'monogram', 'brand', 'minimal', 'aesthetic'],
  'louis-vuitton-2': ['louis vuitton', 'luxury', 'fashion', 'monogram', 'brand', 'minimal', 'aesthetic'],
  'macintosh': ['macintosh', 'apple', 'retro', 'computer', 'vintage', 'tech', 'minimal', 'classic'],
  'michael-jackson': ['michael jackson', 'music', 'pop', 'icon', 'portrait', 'stage', 'legend', 'retro'],
  'mountain': ['mountain', 'landscape', 'nature', 'peak', 'minimal', 'scenic', 'atmospheric'],
  'muhammad-ali-1': ['muhammad ali', 'boxing', 'boxer', 'sports', 'legend', 'portrait', 'monochrome', 'vintage'],
  'muhammad-ali-2': ['muhammad ali', 'boxing', 'boxer', 'sports', 'legend', 'portrait', 'monochrome', 'vintage'],
  'night-owl': ['owl', 'night', 'bird', 'dark', 'wildlife', 'animal', 'moonlight', 'atmospheric'],
  'optical-illusion': ['optical illusion', 'abstract', 'geometric', 'minimal', 'pattern', 'monochrome', 'psychedelic'],
  'phantom-rider': ['phantom', 'rider', 'horse', 'ghost', 'dark fantasy', 'cinematic', 'moody'],
  'ralph-lauren-polo-1': ['ralph lauren', 'polo', 'luxury', 'fashion', 'classic', 'preppy', 'brand', 'aesthetic'],
  'ralph-lauren-polo-2': ['ralph lauren', 'polo', 'luxury', 'fashion', 'classic', 'preppy', 'brand', 'aesthetic'],
  'ralph-lauren-polo-3': ['ralph lauren', 'polo', 'luxury', 'fashion', 'classic', 'preppy', 'brand', 'aesthetic'],
  'ronaldo-1': ['ronaldo', 'cristiano ronaldo', 'cr7', 'football', 'soccer', 'sports', 'athlete', 'portrait'],
  'ronaldo-2': ['ronaldo', 'cristiano ronaldo', 'cr7', 'football', 'soccer', 'sports', 'athlete', 'portrait'],
  'ronaldo-3': ['ronaldo', 'cristiano ronaldo', 'cr7', 'football', 'soccer', 'sports', 'athlete', 'portrait'],
  'ronaldo-4': ['ronaldo', 'cristiano ronaldo', 'cr7', 'football', 'soccer', 'sports', 'athlete', 'portrait'],
  'scarlet-portrait': ['scarlet', 'red', 'portrait', 'cinematic', 'moody', 'art', 'dramatic'],
  'spirit': ['spirit', 'ethereal', 'abstract', 'fantasy', 'minimal', 'dark', 'atmospheric'],
  'starlight-knight': ['knight', 'starlight', 'stars', 'space', 'dark fantasy', 'warrior', 'armor', 'cinematic'],
  'superman-1': ['superman', 'superhero', 'dc', 'hero', 'cape', 'cinematic', 'comic'],
  'superman-2': ['superman', 'superhero', 'dc', 'hero', 'cape', 'cinematic', 'comic'],
  'superman-4': ['superman', 'superhero', 'dc', 'hero', 'cape', 'cinematic', 'comic'],
  'train': ['train', 'railway', 'locomotive', 'travel', 'cinematic', 'vintage', 'atmospheric'],
  'warrior': ['warrior', 'fighter', 'dark fantasy', 'armor', 'cinematic', 'epic', 'dark'],
}

function slugify(text) {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

async function listImages(folderPath) {
  const entries = await fs.readdir(folderPath, { withFileTypes: true })
  return entries
    .filter((entry) => {
      if (!entry.isFile()) return false
      const name = entry.name
      if (name === '.DS_Store' || name === 'Icon\r' || name.startsWith('._') || name.startsWith('.')) {
        return false
      }
      const ext = path.extname(name).toLowerCase()
      return VALID_EXTENSIONS.has(ext)
    })
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length)
  let nextIndex = 0

  async function runWorker() {
    while (nextIndex < items.length) {
      const current = nextIndex++
      results[current] = await worker(items[current], current)
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker())
  await Promise.all(workers)
  return results
}

async function main() {
  await fs.mkdir(THUMBS_DIR, { recursive: true })
  await fs.mkdir(FULL_DIR, { recursive: true })
  await fs.mkdir(path.dirname(MANIFEST_PATH), { recursive: true })

  const folder1Files = await listImages(path.join(SOURCE_ROOT, '1'))
  const folder2Files = await listImages(path.join(SOURCE_ROOT, '2'))

  const usedSlugs = new Set()
  const jobs = [
    ...folder1Files.map((fileName) => ({
      priority: 1,
      fileName,
      sourcePath: path.join(SOURCE_ROOT, '1', fileName),
    })),
    ...folder2Files.map((fileName) => ({
      priority: 2,
      fileName,
      sourcePath: path.join(SOURCE_ROOT, '2', fileName),
    })),
  ].map((job) => {
    const title = path.basename(job.fileName, path.extname(job.fileName)).trim()
    const baseSlug = slugify(title)
    let slug = baseSlug
    let suffix = 2
    while (usedSlugs.has(slug)) {
      slug = `${baseSlug}-${suffix++}`
    }
    usedSlugs.add(slug)
    return { ...job, title, slug }
  })

  const manifestItems = await runPool(jobs, 4, async (job, idx) => {
    const thumbPath = path.join(THUMBS_DIR, `${job.slug}.webp`)
    const fullPath = path.join(FULL_DIR, `${job.slug}.webp`)

    const metadata = await sharp(job.sourcePath).metadata()
    const width = metadata.width ?? 3840
    const height = metadata.height ?? 2160

    const [, fullInfo] = await Promise.all([
      sharp(job.sourcePath)
        .resize({ width: 960, withoutEnlargement: true })
        .webp({ quality: 82, effort: 5 })
        .toFile(thumbPath),
      sharp(job.sourcePath)
        .webp({ lossless: true, effort: 4 })
        .toFile(fullPath),
    ])

    const defaultTags = job.title
      .toLowerCase()
      .split(/\s+/)
      .filter((token) => token.length > 1 && !/^\d+$/.test(token))
    const tags = TAG_MAP[job.slug] ?? [...new Set([...defaultTags, '4k', 'wallpaper', 'desktop'])]
    const category = CATEGORY_MAP[job.slug] ?? 'Art & Architecture'

    return {
      id: `wp-${String(idx + 1).padStart(3, '0')}`,
      slug: job.slug,
      title: job.title,
      priority: job.priority,
      category,
      thumbSrc: `/wallpapers/thumbs/${job.slug}.webp`,
      fullSrc: `/wallpapers/full/${job.slug}.webp`,
      width,
      height,
      aspectRatio: Number((width / height).toFixed(4)),
      fileSizeBytes: fullInfo.size,
      fileSizeLabel: formatBytes(fullInfo.size),
      format: 'WebP Lossless',
      tags,
    }
  })

  try {
    await fs.access(LAYOUT_CONFIG_PATH)
  } catch {
    await fs.writeFile(
      LAYOUT_CONFIG_PATH,
      `${JSON.stringify({ locked: false, order: manifestItems.map((i) => i.id) }, null, 2)}\n`,
      'utf8',
    )
  }

  const tsContent = `// Auto-generated by scripts/process-wallpapers.mjs — do not edit manually.
import layoutConfig from './layoutConfig.json'

export type WallpaperCategory =
  | 'Dark Fantasy'
  | 'Horses & Fire'
  | 'Superheroes'
  | 'Icons & Portraits'
  | 'Sports Legends'
  | 'Luxury & Fashion'
  | 'Art & Architecture'
  | 'Dreamcore & Nature'
  | 'Cars & Retro'

export interface WallpaperItem {
  id: string
  slug: string
  title: string
  priority: 1 | 2
  category: WallpaperCategory
  thumbSrc: string
  fullSrc: string
  width: number
  height: number
  aspectRatio: number
  fileSizeBytes: number
  fileSizeLabel: string
  format: 'WebP Lossless'
  tags: readonly string[]
}

export interface LayoutConfig {
  locked: boolean
  order: readonly string[]
}

export const INITIAL_LAYOUT_CONFIG: LayoutConfig = layoutConfig as LayoutConfig

const RAW_WALLPAPERS: readonly WallpaperItem[] = ${JSON.stringify(manifestItems, null, 2)} as const

export function sortWallpapersByOrder(
  items: readonly WallpaperItem[],
  order: readonly string[],
): WallpaperItem[] {
  const byId = new Map<string, WallpaperItem>()
  for (const item of items) {
    byId.set(item.id, item)
  }

  const ordered: WallpaperItem[] = []
  const seen = new Set<string>()

  for (const id of order) {
    const found = byId.get(id)
    if (found && !seen.has(id)) {
      ordered.push(found)
      seen.add(id)
    }
  }

  for (const item of items) {
    if (!seen.has(item.id)) {
      ordered.push(item)
    }
  }

  return ordered
}

export const WALLPAPERS: readonly WallpaperItem[] = sortWallpapersByOrder(
  RAW_WALLPAPERS,
  INITIAL_LAYOUT_CONFIG.order,
)
`

  await fs.writeFile(MANIFEST_PATH, tsContent, 'utf8')
  console.log(`Generated manifest for ${manifestItems.length} wallpapers.`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
