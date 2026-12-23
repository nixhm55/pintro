import fs from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import path from 'node:path'
import { Readable } from 'node:stream'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import sharp from 'sharp'
import { defineConfig, type Plugin } from 'vite'

const SLUG_PATTERN = /^[a-z0-9-]+$/
const PENDING_UPLOAD_PATTERN = /^pending-upload-(\d+)\.[^.]+$/i
const WALLPAPER_ID_PATTERN = /"id":\s*"wp-(\d+)"/g
const WALLPAPER_SLUG_PATTERN = /"slug":\s*"pending-upload-(\d+)"/g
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

type SupportedWallpaperFormat = 'PNG' | 'JPG' | 'JPEG' | 'WEBP' | 'AVIF' | 'GIF' | 'TIFF'

interface UploadedWallpaperRecord {
  id: string
  slug: string
  title: string
  priority: 1 | 2
  category: 'Uncategorized'
  thumbSrc: string
  fullSrc: string
  width: number
  height: number
  aspectRatio: number
  fileSizeBytes: number
  fileSizeLabel: string
  format: SupportedWallpaperFormat
  tags: string[]
}

interface UploadFileResult {
  originalName: string
  ok: boolean
  savedFilename?: string
  item?: UploadedWallpaperRecord
  error?: string
}

let uploadQueue: Promise<void> = Promise.resolve()

function enqueueUploadTask<T>(task: () => Promise<T>): Promise<T> {
  const next = uploadQueue.then(task, task)
  uploadQueue = next.then(
    () => undefined,
    () => undefined,
  )
  return next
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

function formatFileSizeLabel(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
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
  newItems: readonly UploadedWallpaperRecord[],
): Promise<void> {
  if (newItems.length === 0) return

  const currentTs = await fs.readFile(wallpapersTsPath, 'utf8')
  const marker = '\n] as const'
  const markerIndex = currentTs.lastIndexOf(marker)
  if (markerIndex === -1) {
    throw new Error('Could not locate RAW_WALLPAPERS closing marker in src/data/wallpapers.ts')
  }

  const serializedEntries = newItems
    .map((item) =>
      JSON.stringify(item, null, 2)
        .split('\n')
        .map((line) => `  ${line}`)
        .join('\n'),
    )
    .join(',\n')

  const beforeMarker = currentTs.slice(0, markerIndex).trimEnd()
  const needsComma = !beforeMarker.endsWith('[') && !beforeMarker.endsWith(',')
  const updatedTs = `${beforeMarker}${needsComma ? ',' : ''}\n${serializedEntries}${currentTs.slice(markerIndex)}`
  await fs.writeFile(wallpapersTsPath, updatedTs, 'utf8')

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

            if (incomingFiles.length === 0) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: false, error: 'No image files received' }))
              return
            }

            const { items, results } = await enqueueUploadTask(async () => {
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
              let { nextUploadNum, nextWpIdNum } = await getNextSequenceCounters(
                fullDir,
                wallpapersTsContent,
              )

              const uploadedItems: UploadedWallpaperRecord[] = []
              const fileResults: UploadFileResult[] = []

              for (const file of incomingFiles) {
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

                  const slug = `pending-upload-${String(nextUploadNum).padStart(3, '0')}`
                  const id = `wp-${String(nextWpIdNum).padStart(3, '0')}`
                  const savedFilename = `${slug}${extAndFormat.ext}`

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

                  const record: UploadedWallpaperRecord = {
                    id,
                    slug,
                    title: slug,
                    priority: 2,
                    category: 'Uncategorized',
                    thumbSrc: `/wallpapers/thumbs/${slug}.webp`,
                    fullSrc: `/wallpapers/full/${savedFilename}`,
                    width: nativeWidth,
                    height: nativeHeight,
                    aspectRatio: Number((nativeWidth / nativeHeight).toFixed(4)),
                    fileSizeBytes: rawBuffer.length,
                    fileSizeLabel: formatFileSizeLabel(rawBuffer.length),
                    format: extAndFormat.format,
                    tags: [],
                  }

                  uploadedItems.push(record)
                  fileResults.push({
                    originalName,
                    ok: true,
                    savedFilename,
                    item: record,
                  })

                  nextUploadNum += 1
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

      server.middlewares.use('/__pintro/fix-layout', (req, res, next) => {
        if (req.method !== 'POST') {
          next()
          return
        }

        const chunks: Buffer[] = []
        req.on('data', (chunk: Buffer) => {
          chunks.push(chunk)
        })

        req.on('end', () => {
          void (async () => {
            try {
              const raw = Buffer.concat(chunks).toString('utf8')
              const parsed = JSON.parse(raw) as {
                order?: unknown
                locked?: unknown
              }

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
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), pintroDevMiddlewarePlugin()],
})
