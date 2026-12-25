import fs from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import path from 'node:path'
import { Readable } from 'node:stream'
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import sharp from 'sharp'
import { defineConfig, loadEnv, type Plugin } from 'vite'

const SLUG_PATTERN = /^[a-z0-9-]+$/
const PENDING_UPLOAD_PATTERN = /^pending-upload-(\d+)\.[^.]+$/i
const WALLPAPER_ID_PATTERN = /"id":\s*"wp-(\d+)"/g
const WALLPAPER_SLUG_PATTERN = /"slug":\s*"pending-upload-(\d+)"/g
const RAW_WALLPAPERS_START = 'const RAW_WALLPAPERS: readonly WallpaperItem[] = '
const RAW_WALLPAPERS_END = '\n] as const'
const ALLOWED_LOCALHOST_HOSTS = new Set(['localhost', '127.0.0.1', '::1'])
const ALLOWED_LOCALHOST_ADDRS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const ALLOWED_IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.avif',
  '.gif',
  '.tif',
  '.tiff',
])

const SITE_CATEGORIES = [
  'Dark Fantasy',
  'Art',
  'Motion',
  'Dreamcore',
  'Horses',
  'Ancient',
  'Knights',
  'Samurai',
  'Warriors',
  'Portraits',
  'Monochrome',
  'Icons',
  'Cinema',
  'Luxury',
  'Cars',
  'Nature',
  'Architecture',
  'Minimal',
  'Retro',
  'Surreal',
  'Fine Art',
  'Space',
] as const

const SITE_CATEGORY_BY_LOWER = new Map<string, string>(
  SITE_CATEGORIES.map((cat) => [cat.toLowerCase(), cat]),
)

type SupportedWallpaperFormat = 'PNG' | 'JPG' | 'JPEG' | 'WEBP' | 'AVIF' | 'GIF' | 'TIFF'

interface CatalogWallpaperRecord {
  id: string
  slug: string
  title: string
  priority: 1 | 2
  category: string
  thumbSrc: string
  fullSrc: string
  width: number
  height: number
  aspectRatio: number
  fileSizeBytes: number
  fileSizeLabel: string
  format: SupportedWallpaperFormat
  tags: string[]
  keywords?: string[]
  searchTerms?: string[]
  artist?: string
  dominantColors?: string[]
  mood?: string[]
}

interface AnalyzedImageMetadata {
  title: string
  slug: string
  categories: string[]
  keywords: string[]
  dominantColors: string[]
  mood: string[]
  artist?: string
}

interface UploadMetadataInput {
  title?: string
  slug?: string
  categories?: string[]
  keywords?: string[]
  dominantColors?: string[]
  mood?: string[]
  artist?: string
}

interface UploadFileResult {
  originalName: string
  ok: boolean
  savedFilename?: string
  item?: CatalogWallpaperRecord
  tigrisSynced?: boolean
  error?: string
}

let catalogMutationQueue: Promise<void> = Promise.resolve()

function enqueueCatalogTask<T>(task: () => Promise<T>): Promise<T> {
  const next = catalogMutationQueue.then(task, task)
  catalogMutationQueue = next.then(
    () => undefined,
    () => undefined,
  )
  return next
}

function getDevEnv(): Record<string, string | undefined> {
  return { ...loadEnv('development', process.cwd(), ''), ...process.env }
}

function getTigrisClient(): { client: S3Client; bucket: string } | null {
  const env = getDevEnv()
  const accessKeyId = env.TIGRIS_ACCESS_KEY_ID?.trim()
  const secretAccessKey = env.TIGRIS_SECRET_ACCESS_KEY?.trim()
  const endpoint = env.TIGRIS_ENDPOINT_URL?.trim()
  const bucket = env.TIGRIS_BUCKET?.trim()
  const region = env.TIGRIS_REGION?.trim() || 'auto'

  if (!accessKeyId || !secretAccessKey || !endpoint || !bucket) {
    return null
  }

  return {
    bucket,
    client: new S3Client({
      region,
      endpoint,
      forcePathStyle: false,
      credentials: { accessKeyId, secretAccessKey },
    }),
  }
}

function getContentTypeForExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.webp':
      return 'image/webp'
    case '.avif':
      return 'image/avif'
    case '.gif':
      return 'image/gif'
    case '.tif':
    case '.tiff':
      return 'image/tiff'
    default:
      return 'image/png'
  }
}

async function uploadToTigris(key: string, body: Buffer, ext: string): Promise<boolean> {
  const tigris = getTigrisClient()
  if (!tigris) return false

  await tigris.client.send(
    new PutObjectCommand({
      Bucket: tigris.bucket,
      Key: key,
      Body: body,
      ContentType: getContentTypeForExt(ext),
      CacheControl: 'public, max-age=31536000, immutable',
    }),
  )
  return true
}

async function deleteFromTigris(keys: readonly string[]): Promise<boolean> {
  const tigris = getTigrisClient()
  if (!tigris) return false

  const uniqueKeys = Array.from(new Set(keys.filter(Boolean)))
  await Promise.all(
    uniqueKeys.map(async (key) => {
      try {
        await tigris.client.send(
          new DeleteObjectCommand({
            Bucket: tigris.bucket,
            Key: key,
          }),
        )
      } catch (err) {
        const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata
          ?.httpStatusCode
        if (status !== 404) {
          throw err
        }
      }
    }),
  )
  return true
}

function extractHostWithoutPort(rawHost: string | undefined): string {
  if (!rawHost) return ''
  const trimmed = rawHost.trim().toLowerCase()
  if (trimmed.startsWith('[')) {
    const closeIdx = trimmed.indexOf(']')
    return closeIdx > 1 ? trimmed.slice(1, closeIdx) : ''
  }
  const colonIdx = trimmed.indexOf(':')
  return colonIdx >= 0 ? trimmed.slice(0, colonIdx) : trimmed
}

function isLocalhostRequest(req: IncomingMessage): boolean {
  if (process.env.NODE_ENV === 'production') return false
  const hostname = extractHostWithoutPort(req.headers.host)
  if (!ALLOWED_LOCALHOST_HOSTS.has(hostname)) return false
  const remoteAddress = req.socket?.remoteAddress
  if (remoteAddress && !ALLOWED_LOCALHOST_ADDRS.has(remoteAddress)) {
    return false
  }
  return true
}

async function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  return JSON.parse(raw) as T
}

function formatFileSizeLabel(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function toKebabSlug(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72)
}

function titleFromFilename(filename: string): string {
  const stem = path.basename(filename, path.extname(filename))
  const cleaned = stem
    .replace(/[_-]+/g, ' ')
    .replace(/\b(clean|copy|final|edit|edited|wallpaper|4k|uhd)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return 'Untitled Wallpaper'
  return cleaned
    .split(' ')
    .map((word) => (word.length > 0 ? word[0].toUpperCase() + word.slice(1) : ''))
    .join(' ')
}

function sanitizeCategories(rawCategories: unknown): string[] {
  if (!Array.isArray(rawCategories)) return []
  const valid = new Set<string>()
  for (const entry of rawCategories) {
    if (typeof entry !== 'string') continue
    const canonical = SITE_CATEGORY_BY_LOWER.get(entry.trim().toLowerCase())
    if (canonical) valid.add(canonical)
  }
  return Array.from(valid)
}

function sanitizeStringArray(raw: unknown, maxItems: number): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const entry of raw) {
    if (typeof entry !== 'string') continue
    const cleaned = entry.trim().toLowerCase()
    if (!cleaned || seen.has(cleaned)) continue
    seen.add(cleaned)
    out.push(cleaned)
    if (out.length >= maxItems) break
  }
  return out
}

function resolvePrimaryWallpaperCategory(categories: readonly string[]): string {
  const lower = new Set(categories.map((c) => c.toLowerCase()))
  if (lower.has('art') || lower.has('fine art') || lower.has('architecture')) {
    return 'Art & Architecture'
  }
  if (lower.has('dark fantasy') || lower.has('knights') || lower.has('samurai') || lower.has('warriors')) {
    return 'Dark Fantasy'
  }
  if (lower.has('horses')) return 'Horses & Riders'
  if (lower.has('cars')) return 'Cars'
  if (lower.has('luxury')) return 'Luxury & Fashion'
  if (lower.has('portraits') || lower.has('icons')) return 'Icons & Portraits'
  if (lower.has('dreamcore') || lower.has('nature') || lower.has('surreal') || lower.has('space')) {
    return 'Dreamcore & Nature'
  }
  if (lower.has('retro')) return 'Retro & Classics'
  return 'Uncategorized'
}

function deduplicateSlug(baseSlug: string, usedSlugs: ReadonlySet<string>): string {
  const cleanBase = toKebabSlug(baseSlug) || 'wallpaper'
  if (!usedSlugs.has(cleanBase)) return cleanBase
  let suffix = 2
  while (usedSlugs.has(`${cleanBase}-${suffix}`)) {
    suffix += 1
  }
  return `${cleanBase}-${suffix}`
}

function estimateColorNamesFromRgb(r: number, g: number, b: number): string[] {
  const colors = new Set<string>()
  const brightness = (r * 299 + g * 587 + b * 114) / 1000
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const sat = max === 0 ? 0 : (max - min) / max

  if (brightness < 65) colors.add('dark')
  if (brightness < 40) colors.add('black')
  if (brightness > 205 && sat < 0.2) colors.add('white')
  if (sat < 0.14 && brightness >= 40 && brightness <= 205) colors.add('monochrome')
  if (r > g + 35 && r > b + 35) colors.add('red')
  if (r > 170 && g > 120 && b < 90) colors.add('gold')
  if (b > r + 30 && b > g + 15) colors.add('blue')
  if (g > r + 25 && g > b + 25) colors.add('green')
  if (r > 130 && b > 130 && g < 110) colors.add('purple')
  return Array.from(colors)
}

function buildVisionAnalysisPrompt(): string {
  return [
    'You are an expert museum curator and Pinterest visual search indexer for Pintro, a minimalist 4K desktop wallpaper archive.',
    'Deeply analyze the provided image and return ONLY a single valid JSON object (no markdown fences, no commentary) with this exact schema:',
    '{',
    '  "title": "Clean, evocative, accurate human-readable title (identify exact celebrities, historical figures, artworks, films, cars, or landmarks when recognizable)",',
    '  "slug": "lowercase-kebab-case-slug-from-title",',
    '  "categories": ["Choose ALL matching categories strictly from this exact list only: ' +
      SITE_CATEGORIES.join(', ') +
      '"],',
    '  "keywords": ["25 to 45 rich, accurate lowercase search terms covering ALL relevant dimensions: (1) Named entities/celebrities/characters/artists + common nicknames like mj/cr7 when relevant, (2) Culture/origin/historical era like roman/greek/indian/japanese/renaissance/baroque/old/vintage/retro/ancient/modern, (3) People & subject type like girl/woman/female/boy/man/male/portrait/silhouette/warrior/knight/samurai/horse/car/landscape, (4) Aesthetic/vibe/art style like aesthetic/dark aesthetic/minimalist/cinematic/moody/ethereal/surreal/dreamcore/dark fantasy/fine art/oil painting/sketch/monochrome/black and white/luxury, (5) Objects/setting/lighting/colors like desert/ocean/mountain/night/sunset/fire/gold/crimson/red/blue/black/fog/neon"],',
    '  "dominantColors": ["2 to 5 lowercase color names"],',
    '  "mood": ["2 to 4 lowercase mood words"],',
    '  "artist": "Optional creator/artist name if known fine art, otherwise empty string"',
    '}',
    'Rules:',
    '- NEVER invent categories outside the exact allowed list.',
    '- Be genuinely accurate to what is visually depicted in the image.',
    '- Return valid JSON only.',
  ].join('\n')
}

function extractJsonObject(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim()
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  const start = unfenced.indexOf('{')
  const end = unfenced.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Vision model did not return a JSON object')
  }
  return JSON.parse(unfenced.slice(start, end + 1)) as Record<string, unknown>
}

async function analyzeWithGemini(
  apiKey: string,
  base64Jpeg: string,
): Promise<Record<string, unknown>> {
  const endpoint =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent'
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: buildVisionAnalysisPrompt() },
            {
              inlineData: {
                mimeType: 'image/jpeg',
                data: base64Jpeg,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.25,
        responseMimeType: 'application/json',
      },
    }),
  })

  if (!response.ok) {
    const errText = await response.text().catch(() => '')
    throw new Error(`Gemini Vision API error (${response.status}): ${errText.slice(0, 180)}`)
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> }
    }>
  }
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? ''
  return extractJsonObject(text)
}

async function analyzeWithOpenAI(
  apiKey: string,
  base64Jpeg: string,
): Promise<Record<string, unknown>> {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      temperature: 0.25,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: buildVisionAnalysisPrompt() },
            {
              type: 'image_url',
              image_url: {
                url: `data:image/jpeg;base64,${base64Jpeg}`,
                detail: 'low',
              },
            },
          ],
        },
      ],
    }),
  })

  if (!response.ok) {
    const errText = await response.text().catch(() => '')
    throw new Error(`OpenAI Vision API error (${response.status}): ${errText.slice(0, 180)}`)
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const text = data.choices?.[0]?.message?.content ?? ''
  return extractJsonObject(text)
}

function resolveExtensionAndFormat(
  originalName: string,
  sharpFormat: string | undefined,
): { ext: string; format: SupportedWallpaperFormat } | null {
  const rawExt = path.extname(originalName).toLowerCase()
  const extFromName = ALLOWED_IMAGE_EXTENSIONS.has(rawExt) ? rawExt : null

  const mapSharpToExt: Record<string, { ext: string; format: SupportedWallpaperFormat }> = {
    png: { ext: '.png', format: 'PNG' },
    jpeg: { ext: '.jpg', format: 'JPG' },
    jpg: { ext: '.jpg', format: 'JPG' },
    webp: { ext: '.webp', format: 'WEBP' },
    avif: { ext: '.avif', format: 'AVIF' },
    gif: { ext: '.gif', format: 'GIF' },
    tiff: { ext: '.tiff', format: 'TIFF' },
  }

  const detected = sharpFormat ? mapSharpToExt[sharpFormat.toLowerCase()] : undefined
  if (!detected) return null

  const finalExt = extFromName ?? detected.ext
  const extToFormat: Record<string, SupportedWallpaperFormat> = {
    '.png': 'PNG',
    '.jpg': 'JPG',
    '.jpeg': 'JPEG',
    '.webp': 'WEBP',
    '.avif': 'AVIF',
    '.gif': 'GIF',
    '.tif': 'TIFF',
    '.tiff': 'TIFF',
  }

  return {
    ext: finalExt,
    format: extToFormat[finalExt] ?? detected.format,
  }
}

function assertPathWithinDir(baseDir: string, targetPath: string): void {
  const resolvedBase = path.resolve(baseDir)
  const resolvedTarget = path.resolve(targetPath)
  if (!resolvedTarget.startsWith(`${resolvedBase}${path.sep}`)) {
    throw new Error('Unsafe target path detected')
  }
}

function sanitizeDownloadFilename(rawName: string | null, slug: string, isFlip: boolean): string {
  const fallback = isFlip ? `${slug} - 4K-flipped.png` : `${slug} - 4K.png`
  if (!rawName) return fallback

  const cleaned = rawName
    .replace(/[\\/\r\n"]/g, '')
    .replace(/[^\x20-\x7E]/g, '')
    .trim()

  if (!cleaned) return fallback
  return cleaned.toLowerCase().endsWith('.png') ? cleaned : `${cleaned}.png`
}

async function resolveFullWallpaperPath(fullDir: string, slug: string): Promise<string> {
  const pngPath = path.resolve(fullDir, `${slug}.png`)
  try {
    await fs.access(pngPath)
    return pngPath
  } catch {
    // Check other lossless image extensions for locally uploaded files
  }

  for (const ext of ALLOWED_IMAGE_EXTENSIONS) {
    if (ext === '.png') continue
    const candidate = path.resolve(fullDir, `${slug}${ext}`)
    try {
      await fs.access(candidate)
      return candidate
    } catch {
      // Continue scanning
    }
  }

  throw new Error('Wallpaper not found')
}

async function safeUnlink(targetPath: string): Promise<void> {
  try {
    await fs.unlink(targetPath)
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
      throw err
    }
  }
}

async function deleteLocalWallpaperAssets(
  slug: string,
  fullSrc: string,
): Promise<string[]> {
  const fullDir = path.resolve(process.cwd(), 'public/wallpapers/full')
  const thumbsDir = path.resolve(process.cwd(), 'public/wallpapers/thumbs')
  const previewsDir = path.resolve(process.cwd(), 'public/wallpapers/previews')

  const deletedFullBasenames = new Set<string>()
  const knownBasename = path.basename(fullSrc.split('?')[0] ?? '')
  if (knownBasename) {
    deletedFullBasenames.add(knownBasename)
    const p = path.resolve(fullDir, knownBasename)
    assertPathWithinDir(fullDir, p)
    await safeUnlink(p)
  }

  for (const ext of ALLOWED_IMAGE_EXTENSIONS) {
    const candidateName = `${slug}${ext}`
    const candidatePath = path.resolve(fullDir, candidateName)
    assertPathWithinDir(fullDir, candidatePath)
    try {
      await fs.access(candidatePath)
      deletedFullBasenames.add(candidateName)
      await safeUnlink(candidatePath)
    } catch {
      // Not present
    }
  }

  const thumbPath = path.resolve(thumbsDir, `${slug}.webp`)
  const previewPath = path.resolve(previewsDir, `${slug}.webp`)
  assertPathWithinDir(thumbsDir, thumbPath)
  assertPathWithinDir(previewsDir, previewPath)
  await Promise.all([safeUnlink(thumbPath), safeUnlink(previewPath)])

  return Array.from(deletedFullBasenames)
}

async function readCatalogWallpapers(wallpapersTsPath: string): Promise<{
  prefix: string
  suffix: string
  items: CatalogWallpaperRecord[]
}> {
  const content = await fs.readFile(wallpapersTsPath, 'utf8')
  const startIdx = content.indexOf(RAW_WALLPAPERS_START)
  const endIdx = content.lastIndexOf(RAW_WALLPAPERS_END)
  if (startIdx === -1 || endIdx === -1) {
    throw new Error('Could not locate RAW_WALLPAPERS block in src/data/wallpapers.ts')
  }

  const jsonSlice = content.slice(startIdx + RAW_WALLPAPERS_START.length, endIdx + 2)
  const items = JSON.parse(jsonSlice) as CatalogWallpaperRecord[]
  return {
    prefix: content.slice(0, startIdx + RAW_WALLPAPERS_START.length),
    suffix: content.slice(endIdx + RAW_WALLPAPERS_END.length),
    items,
  }
}

async function writeCatalogWallpapers(
  wallpapersTsPath: string,
  prefix: string,
  suffix: string,
  items: readonly CatalogWallpaperRecord[],
): Promise<void> {
  const nextContent = `${prefix}${JSON.stringify(items, null, 2)} as const${suffix}`
  await fs.writeFile(wallpapersTsPath, nextContent, 'utf8')
}

async function getNextSequenceCounters(
  fullDir: string,
  wallpapersTsContent: string,
): Promise<{ nextUploadNum: number; nextWpIdNum: number }> {
  let maxUploadNum = 0
  let maxWpIdNum = 0

  try {
    const entries = await fs.readdir(fullDir)
    for (const entry of entries) {
      const match = entry.match(PENDING_UPLOAD_PATTERN)
      if (match) {
        const parsed = Number.parseInt(match[1], 10)
        if (Number.isFinite(parsed) && parsed > maxUploadNum) {
          maxUploadNum = parsed
        }
      }
    }
  } catch {
    // Directory will be created below
  }

  for (const match of wallpapersTsContent.matchAll(WALLPAPER_SLUG_PATTERN)) {
    const parsed = Number.parseInt(match[1], 10)
    if (Number.isFinite(parsed) && parsed > maxUploadNum) {
      maxUploadNum = parsed
    }
  }

  for (const match of wallpapersTsContent.matchAll(WALLPAPER_ID_PATTERN)) {
    const parsed = Number.parseInt(match[1], 10)
    if (Number.isFinite(parsed) && parsed > maxWpIdNum) {
      maxWpIdNum = parsed
    }
  }

  return {
    nextUploadNum: maxUploadNum + 1,
    nextWpIdNum: maxWpIdNum + 1,
  }
}

async function appendWallpapersToCatalog(
  wallpapersTsPath: string,
  layoutConfigPath: string,
  newItems: readonly CatalogWallpaperRecord[],
): Promise<void> {
  if (newItems.length === 0) return

  const { prefix, suffix, items } = await readCatalogWallpapers(wallpapersTsPath)
  await writeCatalogWallpapers(wallpapersTsPath, prefix, suffix, [...items, ...newItems])

  const rawLayout = await fs.readFile(layoutConfigPath, 'utf8')
  const parsedLayout = JSON.parse(rawLayout) as { locked: boolean; order: string[] }
  const existingOrder = Array.isArray(parsedLayout.order) ? parsedLayout.order : []
  const existingSet = new Set(existingOrder)
  const appendedIds = newItems.map((item) => item.id).filter((id) => !existingSet.has(id))

  const nextLayout = {
    locked: typeof parsedLayout.locked === 'boolean' ? parsedLayout.locked : true,
    order: [...existingOrder, ...appendedIds],
  }
  await fs.writeFile(layoutConfigPath, `${JSON.stringify(nextLayout, null, 2)}\n`, 'utf8')
}

function pintroDevMiddlewarePlugin(): Plugin {
  return {
    name: 'pintro-dev-middleware',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/wallpaper', (req, res, next) => {
        if (req.method !== 'GET') {
          next()
          return
        }

        void (async () => {
          try {
            const url = new URL(req.url ?? '', 'http://localhost')
            const slug = url.searchParams.get('slug')?.trim() ?? ''
            if (!slug || !SLUG_PATTERN.test(slug)) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'Invalid or missing wallpaper slug' }))
              return
            }

            const flipParam = url.searchParams.get('flip')
            const isFlip = flipParam === '1' || flipParam === 'true'
            const downloadParam = url.searchParams.get('download')
            const isDownload = downloadParam === '1' || downloadParam === 'true'
            const isPrepareMode = url.searchParams.get('mode') === 'prepare'
            const filename = sanitizeDownloadFilename(url.searchParams.get('name'), slug, isFlip)

            const fullDir = path.resolve(process.cwd(), 'public/wallpapers/full')
            const fullPath = await resolveFullWallpaperPath(fullDir, slug)

            if (isPrepareMode) {
              const nextParams = new URLSearchParams(url.searchParams)
              nextParams.delete('mode')
              res.statusCode = 200
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ url: `/api/wallpaper?${nextParams.toString()}` }))
              return
            }

            const buffer = isFlip
              ? await sharp(fullPath).flop().png({ compressionLevel: 6 }).toBuffer()
              : await fs.readFile(fullPath)

            res.statusCode = 200
            res.setHeader('Content-Type', 'image/png')
            res.setHeader('Content-Length', String(buffer.length))
            if (isDownload) {
              res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
            }
            res.end(buffer)
          } catch {
            res.statusCode = 404
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: 'Wallpaper not found' }))
          }
        })()
      })

      server.middlewares.use('/__pintro/analyze-image', (req, res, next) => {
        if (req.method !== 'POST') {
          next()
          return
        }

        if (!isLocalhostRequest(req)) {
          res.statusCode = 403
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ ok: false, error: 'Restricted to localhost development only' }))
          return
        }

        const contentType = req.headers['content-type'] ?? ''
        if (!contentType.toLowerCase().includes('multipart/form-data')) {
          res.statusCode = 400
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ ok: false, error: 'Expected multipart/form-data payload' }))
          return
        }

        void (async () => {
          try {
            const webStream = Readable.toWeb(req) as ReadableStream<Uint8Array>
            const requestInit: RequestInit & { duplex: 'half' } = {
              method: 'POST',
              headers: { 'content-type': contentType },
              body: webStream,
              duplex: 'half',
            }
            const formData = await new Request(
              'http://localhost/__pintro/analyze-image',
              requestInit,
            ).formData()
            const fileEntry = formData.get('file')

            if (!(fileEntry instanceof File)) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: false, error: 'No image file received' }))
              return
            }

            const rawBuffer = Buffer.from(await fileEntry.arrayBuffer())
            if (rawBuffer.length === 0) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: false, error: 'File is empty' }))
              return
            }

            const wallpapersTsPath = path.resolve(process.cwd(), 'src/data/wallpapers.ts')
            const { items } = await readCatalogWallpapers(wallpapersTsPath)
            const existingSlugs = new Set(items.map((item) => item.slug))

            const previewBuffer = await sharp(rawBuffer, { limitInputPixels: false })
              .rotate()
              .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
              .jpeg({ quality: 78 })
              .toBuffer()

            const env = getDevEnv()
            const geminiKey = env.GEMINI_API_KEY?.trim()
            const openaiKey = env.OPENAI_API_KEY?.trim()

            if (!geminiKey && !openaiKey) {
              const stats = await sharp(previewBuffer).stats()
              const domColors = estimateColorNamesFromRgb(
                stats.dominant.r,
                stats.dominant.g,
                stats.dominant.b,
              )
              const fallbackTitle = titleFromFilename(fileEntry.name || 'wallpaper')
              const fallbackSlug = deduplicateSlug(fallbackTitle, existingSlugs)
              const fallbackAnalysis: AnalyzedImageMetadata = {
                title: fallbackTitle,
                slug: fallbackSlug,
                categories: domColors.includes('monochrome') ? ['Monochrome'] : [],
                keywords: Array.from(
                  new Set([
                    ...fallbackTitle.toLowerCase().split(/\s+/).filter((w) => w.length > 2),
                    ...domColors,
                    'wallpaper',
                    '4k',
                  ]),
                ),
                dominantColors: domColors,
                mood: domColors.includes('dark') ? ['moody', 'dark'] : ['atmospheric'],
              }

              res.statusCode = 200
              res.setHeader('Content-Type', 'application/json')
              res.end(
                JSON.stringify({
                  ok: true,
                  provider: 'fallback',
                  missingApiKey: true,
                  analysis: fallbackAnalysis,
                }),
              )
              return
            }

            const base64Jpeg = previewBuffer.toString('base64')
            const provider = geminiKey ? 'gemini' : 'openai'
            const rawResult = geminiKey
              ? await analyzeWithGemini(geminiKey, base64Jpeg)
              : await analyzeWithOpenAI(openaiKey as string, base64Jpeg)

            const rawTitle =
              typeof rawResult.title === 'string' && rawResult.title.trim().length > 0
                ? rawResult.title.trim()
                : titleFromFilename(fileEntry.name || 'wallpaper')
            const rawSlug =
              typeof rawResult.slug === 'string' && rawResult.slug.trim().length > 0
                ? rawResult.slug.trim()
                : rawTitle

            const analysis: AnalyzedImageMetadata = {
              title: rawTitle,
              slug: deduplicateSlug(rawSlug, existingSlugs),
              categories: sanitizeCategories(rawResult.categories),
              keywords: sanitizeStringArray(rawResult.keywords, 45),
              dominantColors: sanitizeStringArray(rawResult.dominantColors, 6),
              mood: sanitizeStringArray(rawResult.mood, 6),
              artist:
                typeof rawResult.artist === 'string' && rawResult.artist.trim().length > 0
                  ? rawResult.artist.trim()
                  : undefined,
            }

            res.statusCode = 200
            res.setHeader('Content-Type', 'application/json')
            res.end(
              JSON.stringify({
                ok: true,
                provider,
                missingApiKey: false,
                analysis,
              }),
            )
          } catch (error) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(
              JSON.stringify({
                ok: false,
                error: error instanceof Error ? error.message : 'Image analysis failed',
              }),
            )
          }
        })()
      })

      server.middlewares.use('/__pintro/upload', (req, res, next) => {
        if (req.method !== 'POST') {
          next()
          return
        }

        if (!isLocalhostRequest(req)) {
          res.statusCode = 403
          res.setHeader('Content-Type', 'application/json')
          res.end(
            JSON.stringify({
              ok: false,
              error: 'Upload endpoint is restricted to localhost development only',
            }),
          )
          return
        }

        const contentType = req.headers['content-type'] ?? ''
        if (!contentType.toLowerCase().includes('multipart/form-data')) {
          res.statusCode = 400
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ ok: false, error: 'Expected multipart/form-data payload' }))
          return
        }

        void (async () => {
          try {
            const webStream = Readable.toWeb(req) as ReadableStream<Uint8Array>
            const requestInit: RequestInit & { duplex: 'half' } = {
              method: 'POST',
              headers: { 'content-type': contentType },
              body: webStream,
              duplex: 'half',
            }
            const formData = await new Request('http://localhost/__pintro/upload', requestInit).formData()

            const incomingFiles: File[] = []
            for (const entry of [...formData.getAll('files'), ...formData.getAll('file')]) {
              if (entry instanceof File) {
                incomingFiles.push(entry)
              }
            }

            let parsedMetadata: UploadMetadataInput | null = null
            const rawMetadataField = formData.get('metadata')
            if (typeof rawMetadataField === 'string' && rawMetadataField.trim().length > 0) {
              try {
                parsedMetadata = JSON.parse(rawMetadataField) as UploadMetadataInput
              } catch {
                parsedMetadata = null
              }
            }

            if (incomingFiles.length === 0) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: false, error: 'No image files received' }))
              return
            }

            const { items, results } = await enqueueCatalogTask(async () => {
              const fullDir = path.resolve(process.cwd(), 'public/wallpapers/full')
              const thumbsDir = path.resolve(process.cwd(), 'public/wallpapers/thumbs')
              const previewsDir = path.resolve(process.cwd(), 'public/wallpapers/previews')
              const wallpapersTsPath = path.resolve(process.cwd(), 'src/data/wallpapers.ts')
              const layoutConfigPath = path.resolve(process.cwd(), 'src/data/layoutConfig.json')

              await Promise.all([
                fs.mkdir(fullDir, { recursive: true }),
                fs.mkdir(thumbsDir, { recursive: true }),
                fs.mkdir(previewsDir, { recursive: true }),
              ])

              const wallpapersTsContent = await fs.readFile(wallpapersTsPath, 'utf8')
              const { items: existingCatalog } = await readCatalogWallpapers(wallpapersTsPath)
              const usedSlugs = new Set(existingCatalog.map((item) => item.slug))
              let { nextUploadNum, nextWpIdNum } = await getNextSequenceCounters(
                fullDir,
                wallpapersTsContent,
              )

              const uploadedItems: CatalogWallpaperRecord[] = []
              const fileResults: UploadFileResult[] = []

              for (let idx = 0; idx < incomingFiles.length; idx++) {
                const file = incomingFiles[idx]
                const meta = incomingFiles.length === 1 ? parsedMetadata : null
                const originalName = path.basename(file.name || 'image')
                try {
                  const rawBuffer = Buffer.from(await file.arrayBuffer())
                  if (rawBuffer.length === 0) {
                    fileResults.push({
                      originalName,
                      ok: false,
                      error: 'File is empty',
                    })
                    continue
                  }

                  const metadata = await sharp(rawBuffer, { limitInputPixels: false }).metadata()
                  if (!metadata.width || !metadata.height) {
                    fileResults.push({
                      originalName,
                      ok: false,
                      error: 'Unsupported or unreadable image dimensions',
                    })
                    continue
                  }

                  const extAndFormat = resolveExtensionAndFormat(originalName, metadata.format)
                  if (!extAndFormat) {
                    fileResults.push({
                      originalName,
                      ok: false,
                      error: `Unsupported image format (${metadata.format ?? 'unknown'})`,
                    })
                    continue
                  }

                  const isRotated90 =
                    metadata.orientation !== undefined &&
                    metadata.orientation >= 5 &&
                    metadata.orientation <= 8
                  const nativeWidth = isRotated90 ? metadata.height : metadata.width
                  const nativeHeight = isRotated90 ? metadata.width : metadata.height

                  const requestedSlug = meta?.slug?.trim() ? toKebabSlug(meta.slug) : ''
                  const slug = requestedSlug
                    ? deduplicateSlug(requestedSlug, usedSlugs)
                    : `pending-upload-${String(nextUploadNum).padStart(3, '0')}`
                  usedSlugs.add(slug)

                  const id = `wp-${String(nextWpIdNum).padStart(3, '0')}`
                  const savedFilename = `${slug}${extAndFormat.ext}`
                  const title = meta?.title?.trim() ? meta.title.trim() : slug

                  const validCategories = sanitizeCategories(meta?.categories)
                  const cleanKeywords = sanitizeStringArray(meta?.keywords, 45)
                  const cleanColors = sanitizeStringArray(meta?.dominantColors, 6)
                  const cleanMood = sanitizeStringArray(meta?.mood, 6)
                  const cleanArtist = meta?.artist?.trim() || undefined

                  const mergedTags = Array.from(
                    new Set([
                      ...validCategories.map((c) => c.toLowerCase()),
                      ...cleanKeywords,
                    ]),
                  )

                  const fullTargetPath = path.resolve(fullDir, savedFilename)
                  const thumbTargetPath = path.resolve(thumbsDir, `${slug}.webp`)
                  const previewTargetPath = path.resolve(previewsDir, `${slug}.webp`)

                  assertPathWithinDir(fullDir, fullTargetPath)
                  assertPathWithinDir(thumbsDir, thumbTargetPath)
                  assertPathWithinDir(previewsDir, previewTargetPath)

                  // Write exact untouched raw bytes for 100% lossless preservation
                  await fs.writeFile(fullTargetPath, rawBuffer)

                  // Generate lightweight display derivatives without modifying the original file
                  await Promise.all([
                    sharp(rawBuffer, { limitInputPixels: false })
                      .rotate()
                      .resize({ width: 960, withoutEnlargement: true })
                      .webp({ quality: 82, effort: 5 })
                      .toFile(thumbTargetPath),
                    sharp(rawBuffer, { limitInputPixels: false })
                      .rotate()
                      .resize({ width: 2200, withoutEnlargement: true })
                      .webp({ quality: 88, effort: 4 })
                      .toFile(previewTargetPath),
                  ])

                  const tigrisSynced = await uploadToTigris(
                    `full/${savedFilename}`,
                    rawBuffer,
                    extAndFormat.ext,
                  )

                  const record: CatalogWallpaperRecord = {
                    id,
                    slug,
                    title,
                    priority: 2,
                    category: resolvePrimaryWallpaperCategory(validCategories),
                    thumbSrc: `/wallpapers/thumbs/${slug}.webp`,
                    fullSrc: `/wallpapers/full/${savedFilename}`,
                    width: nativeWidth,
                    height: nativeHeight,
                    aspectRatio: Number((nativeWidth / nativeHeight).toFixed(4)),
                    fileSizeBytes: rawBuffer.length,
                    fileSizeLabel: formatFileSizeLabel(rawBuffer.length),
                    format: extAndFormat.format,
                    tags: mergedTags,
                    ...(cleanKeywords.length > 0 ? { keywords: cleanKeywords } : {}),
                    ...(cleanArtist ? { artist: cleanArtist } : {}),
                    ...(cleanColors.length > 0 ? { dominantColors: cleanColors } : {}),
                    ...(cleanMood.length > 0 ? { mood: cleanMood } : {}),
                  }

                  uploadedItems.push(record)
                  fileResults.push({
                    originalName,
                    ok: true,
                    savedFilename,
                    item: record,
                    tigrisSynced,
                  })

                  if (!requestedSlug) {
                    nextUploadNum += 1
                  }
                  nextWpIdNum += 1
                } catch (fileError) {
                  fileResults.push({
                    originalName,
                    ok: false,
                    error:
                      fileError instanceof Error
                        ? fileError.message
                        : 'Invalid or corrupted image file',
                  })
                }
              }

              if (uploadedItems.length > 0) {
                await appendWallpapersToCatalog(wallpapersTsPath, layoutConfigPath, uploadedItems)
              }

              return { items: uploadedItems, results: fileResults }
            })

            res.statusCode = items.length > 0 ? 200 : 400
            res.setHeader('Content-Type', 'application/json')
            res.end(
              JSON.stringify({
                ok: items.length > 0,
                items,
                results,
              }),
            )
          } catch (error) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(
              JSON.stringify({
                ok: false,
                error: error instanceof Error ? error.message : 'Upload failed',
              }),
            )
          }
        })()
      })

      server.middlewares.use('/__pintro/delete', (req, res, next) => {
        if (req.method !== 'POST') {
          next()
          return
        }

        if (!isLocalhostRequest(req)) {
          res.statusCode = 403
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ ok: false, error: 'Restricted to localhost development only' }))
          return
        }

        void (async () => {
          try {
            const parsed = await readJsonBody<{ ids?: unknown }>(req)
            if (
              !Array.isArray(parsed.ids) ||
              parsed.ids.length === 0 ||
              !parsed.ids.every((id): id is string => typeof id === 'string' && id.trim().length > 0)
            ) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: false, error: 'Expected non-empty ids array' }))
              return
            }

            const idsToDelete = new Set(parsed.ids)

            const result = await enqueueCatalogTask(async () => {
              const wallpapersTsPath = path.resolve(process.cwd(), 'src/data/wallpapers.ts')
              const layoutConfigPath = path.resolve(process.cwd(), 'src/data/layoutConfig.json')
              const { prefix, suffix, items } = await readCatalogWallpapers(wallpapersTsPath)

              const targets = items.filter((item) => idsToDelete.has(item.id))
              if (targets.length === 0) {
                return { deletedIds: [] as string[], tigrisSynced: false }
              }

              const tigrisKeys: string[] = []
              for (const target of targets) {
                const deletedFullNames = await deleteLocalWallpaperAssets(target.slug, target.fullSrc)
                for (const name of deletedFullNames) {
                  tigrisKeys.push(`full/${name}`)
                }
                tigrisKeys.push(`full/${target.slug}.png`, `flipped/${target.slug}.png`)
              }

              const tigrisSynced = await deleteFromTigris(tigrisKeys)

              const remainingItems = items.filter((item) => !idsToDelete.has(item.id))
              await writeCatalogWallpapers(wallpapersTsPath, prefix, suffix, remainingItems)

              const rawLayout = await fs.readFile(layoutConfigPath, 'utf8')
              const parsedLayout = JSON.parse(rawLayout) as { locked: boolean; order: string[] }
              const nextOrder = (Array.isArray(parsedLayout.order) ? parsedLayout.order : []).filter(
                (id) => !idsToDelete.has(id),
              )
              await fs.writeFile(
                layoutConfigPath,
                `${JSON.stringify({ locked: parsedLayout.locked, order: nextOrder }, null, 2)}\n`,
                'utf8',
              )

              return {
                deletedIds: targets.map((t) => t.id),
                tigrisSynced,
              }
            })

            res.statusCode = 200
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ ok: true, ...result }))
          } catch (error) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(
              JSON.stringify({
                ok: false,
                error: error instanceof Error ? error.message : 'Delete failed',
              }),
            )
          }
        })()
      })

      server.middlewares.use('/__pintro/replace', (req, res, next) => {
        if (req.method !== 'POST') {
          next()
          return
        }

        if (!isLocalhostRequest(req)) {
          res.statusCode = 403
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ ok: false, error: 'Restricted to localhost development only' }))
          return
        }

        const contentType = req.headers['content-type'] ?? ''
        if (!contentType.toLowerCase().includes('multipart/form-data')) {
          res.statusCode = 400
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ ok: false, error: 'Expected multipart/form-data payload' }))
          return
        }

        void (async () => {
          try {
            const webStream = Readable.toWeb(req) as ReadableStream<Uint8Array>
            const requestInit: RequestInit & { duplex: 'half' } = {
              method: 'POST',
              headers: { 'content-type': contentType },
              body: webStream,
              duplex: 'half',
            }
            const formData = await new Request('http://localhost/__pintro/replace', requestInit).formData()
            const targetId = String(formData.get('id') ?? '').trim()
            const fileEntry = formData.get('file')

            if (!targetId || !(fileEntry instanceof File)) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: false, error: 'Expected id and replacement file' }))
              return
            }

            const result = await enqueueCatalogTask(async () => {
              const fullDir = path.resolve(process.cwd(), 'public/wallpapers/full')
              const thumbsDir = path.resolve(process.cwd(), 'public/wallpapers/thumbs')
              const previewsDir = path.resolve(process.cwd(), 'public/wallpapers/previews')
              const wallpapersTsPath = path.resolve(process.cwd(), 'src/data/wallpapers.ts')

              const { prefix, suffix, items } = await readCatalogWallpapers(wallpapersTsPath)
              const targetIdx = items.findIndex((item) => item.id === targetId)
              if (targetIdx === -1) {
                throw new Error('Target wallpaper not found')
              }

              const existing = items[targetIdx]
              const rawBuffer = Buffer.from(await fileEntry.arrayBuffer())
              if (rawBuffer.length === 0) {
                throw new Error('Replacement file is empty')
              }

              const metadata = await sharp(rawBuffer, { limitInputPixels: false }).metadata()
              if (!metadata.width || !metadata.height) {
                throw new Error('Unsupported or unreadable image dimensions')
              }

              const originalName = path.basename(fileEntry.name || 'image.png')
              const extAndFormat = resolveExtensionAndFormat(originalName, metadata.format)
              if (!extAndFormat) {
                throw new Error(`Unsupported image format (${metadata.format ?? 'unknown'})`)
              }

              const isRotated90 =
                metadata.orientation !== undefined &&
                metadata.orientation >= 5 &&
                metadata.orientation <= 8
              const nativeWidth = isRotated90 ? metadata.height : metadata.width
              const nativeHeight = isRotated90 ? metadata.width : metadata.height

              // 1. Delete old local assets and old Tigris objects (including flipped cache)
              const deletedFullNames = await deleteLocalWallpaperAssets(existing.slug, existing.fullSrc)
              const tigrisDeleteKeys = [
                ...deletedFullNames.map((name) => `full/${name}`),
                `full/${existing.slug}.png`,
                `flipped/${existing.slug}.png`,
              ]
              await deleteFromTigris(tigrisDeleteKeys)

              // 2. Write untouched raw bytes under the PRESERVED slug + regenerate WebP thumb & preview
              const savedFilename = `${existing.slug}${extAndFormat.ext}`
              const fullTargetPath = path.resolve(fullDir, savedFilename)
              const thumbTargetPath = path.resolve(thumbsDir, `${existing.slug}.webp`)
              const previewTargetPath = path.resolve(previewsDir, `${existing.slug}.webp`)

              assertPathWithinDir(fullDir, fullTargetPath)
              assertPathWithinDir(thumbsDir, thumbTargetPath)
              assertPathWithinDir(previewsDir, previewTargetPath)

              await fs.writeFile(fullTargetPath, rawBuffer)
              await Promise.all([
                sharp(rawBuffer, { limitInputPixels: false })
                  .rotate()
                  .resize({ width: 960, withoutEnlargement: true })
                  .webp({ quality: 82, effort: 5 })
                  .toFile(thumbTargetPath),
                sharp(rawBuffer, { limitInputPixels: false })
                  .rotate()
                  .resize({ width: 2200, withoutEnlargement: true })
                  .webp({ quality: 88, effort: 4 })
                  .toFile(previewTargetPath),
              ])

              // 3. Upload fresh full asset to Tigris under preserved clean filename
              const tigrisSynced = await uploadToTigris(
                `full/${savedFilename}`,
                rawBuffer,
                extAndFormat.ext,
              )

              // 4. Preserve 100% of old metadata (id, title, slug, priority, category, tags,
              // keywords, searchTerms, artist, dominantColors, mood, and grid position) while
              // updating only asset dimensions, file size, format, fullSrc, and cache-busted thumbSrc
              const versionTag = Date.now()
              const updatedItem: CatalogWallpaperRecord = {
                ...existing,
                thumbSrc: `/wallpapers/thumbs/${existing.slug}.webp?v=${versionTag}`,
                fullSrc: `/wallpapers/full/${savedFilename}`,
                width: nativeWidth,
                height: nativeHeight,
                aspectRatio: Number((nativeWidth / nativeHeight).toFixed(4)),
                fileSizeBytes: rawBuffer.length,
                fileSizeLabel: formatFileSizeLabel(rawBuffer.length),
                format: extAndFormat.format,
              }

              const nextItems = [...items]
              nextItems[targetIdx] = updatedItem
              await writeCatalogWallpapers(wallpapersTsPath, prefix, suffix, nextItems)

              return { item: updatedItem, tigrisSynced }
            })

            res.statusCode = 200
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ ok: true, ...result }))
          } catch (error) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(
              JSON.stringify({
                ok: false,
                error: error instanceof Error ? error.message : 'Replace failed',
              }),
            )
          }
        })()
      })

      server.middlewares.use('/__pintro/category-membership', (req, res, next) => {
        if (req.method !== 'POST') {
          next()
          return
        }

        if (!isLocalhostRequest(req)) {
          res.statusCode = 403
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ ok: false, error: 'Restricted to localhost development only' }))
          return
        }

        void (async () => {
          try {
            const parsed = await readJsonBody<{
              category?: unknown
              action?: unknown
              ids?: unknown
            }>(req)

            const rawCategory = typeof parsed.category === 'string' ? parsed.category.trim() : ''
            const normalizedCategory = rawCategory.toLowerCase()
            const action = parsed.action === 'add' || parsed.action === 'remove' ? parsed.action : null

            if (
              !normalizedCategory ||
              normalizedCategory === 'all' ||
              !action ||
              !Array.isArray(parsed.ids) ||
              parsed.ids.length === 0 ||
              !parsed.ids.every((id): id is string => typeof id === 'string' && id.trim().length > 0)
            ) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: false, error: 'Invalid category membership payload' }))
              return
            }

            const targetIds = new Set(parsed.ids)

            const updatedItems = await enqueueCatalogTask(async () => {
              const wallpapersTsPath = path.resolve(process.cwd(), 'src/data/wallpapers.ts')
              const { prefix, suffix, items } = await readCatalogWallpapers(wallpapersTsPath)

              const changed: CatalogWallpaperRecord[] = []
              const nextItems = items.map((item) => {
                if (!targetIds.has(item.id)) return item

                if (action === 'add') {
                  const alreadyHas = item.tags.some(
                    (tag) => tag.trim().toLowerCase() === normalizedCategory,
                  )
                  if (alreadyHas) return item
                  const nextItem: CatalogWallpaperRecord = {
                    ...item,
                    tags: [...item.tags, normalizedCategory],
                  }
                  changed.push(nextItem)
                  return nextItem
                }

                const nextTags = item.tags.filter(
                  (tag) => tag.trim().toLowerCase() !== normalizedCategory,
                )
                if (nextTags.length === item.tags.length) return item
                const nextItem: CatalogWallpaperRecord = {
                  ...item,
                  tags: nextTags,
                }
                changed.push(nextItem)
                return nextItem
              })

              if (changed.length > 0) {
                await writeCatalogWallpapers(wallpapersTsPath, prefix, suffix, nextItems)
              }

              return changed
            })

            res.statusCode = 200
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ ok: true, updatedItems }))
          } catch (error) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(
              JSON.stringify({
                ok: false,
                error: error instanceof Error ? error.message : 'Category update failed',
              }),
            )
          }
        })()
      })

      server.middlewares.use('/__pintro/fix-layout', (req, res, next) => {
        if (req.method !== 'POST') {
          next()
          return
        }

        if (!isLocalhostRequest(req)) {
          res.statusCode = 403
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ ok: false, error: 'Restricted to localhost development only' }))
          return
        }

        void (async () => {
          try {
            const parsed = await readJsonBody<{
              order?: unknown
              locked?: unknown
            }>(req)

            if (
              !Array.isArray(parsed.order) ||
              !parsed.order.every((id) => typeof id === 'string') ||
              typeof parsed.locked !== 'boolean'
            ) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: false, error: 'Invalid payload' }))
              return
            }

            const targetPath = path.resolve(process.cwd(), 'src/data/layoutConfig.json')
            const payload = {
              locked: parsed.locked,
              order: parsed.order,
            }

            await fs.writeFile(targetPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')

            res.statusCode = 200
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ ok: true }))
          } catch (error) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(
              JSON.stringify({
                ok: false,
                error: error instanceof Error ? error.message : 'Failed to save layout',
              }),
            )
          }
        })()
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), pintroDevMiddlewarePlugin()],
})
