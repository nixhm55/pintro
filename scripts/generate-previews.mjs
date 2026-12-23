import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

const FULL_DIR = path.resolve('public/wallpapers/full')
const PREVIEWS_DIR = path.resolve('public/wallpapers/previews')
const MAX_WIDTH = 2200
const WEBP_QUALITY = 88
const CONCURRENCY = 4

async function main() {
  await fs.mkdir(PREVIEWS_DIR, { recursive: true })

  const entries = await fs.readdir(FULL_DIR)
  const pngFiles = entries.filter((name) => name.toLowerCase().endsWith('.png')).sort()

  if (pngFiles.length === 0) {
    throw new Error(`No .png files found in ${FULL_DIR}`)
  }

  console.log(`Generating ${pngFiles.length} Retina WebP previews (max ${MAX_WIDTH}px, q${WEBP_QUALITY})...`)

  let totalBytes = 0
  let completed = 0
  let cursor = 0

  async function worker() {
    while (cursor < pngFiles.length) {
      const index = cursor++
      const fileName = pngFiles[index]
      const slug = fileName.slice(0, -4)
      const inputPath = path.join(FULL_DIR, fileName)
      const outputPath = path.join(PREVIEWS_DIR, `${slug}.webp`)

      await sharp(inputPath)
        .resize({ width: MAX_WIDTH, withoutEnlargement: true })
        .webp({ quality: WEBP_QUALITY, effort: 4 })
        .toFile(outputPath)

      const stat = await fs.stat(outputPath)
      totalBytes += stat.size
      completed++
      const kb = (stat.size / 1024).toFixed(1)
      console.log(`[${completed}/${pngFiles.length}] ${slug}.webp (${kb} KB)`)
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, pngFiles.length) }, () => worker()))

  const totalMb = (totalBytes / (1024 * 1024)).toFixed(2)
  console.log(`\nDone: ${completed} previews generated in public/wallpapers/previews/ (${totalMb} MB total)`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
