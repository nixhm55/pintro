import fs from 'node:fs/promises'
import path from 'node:path'
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'

const FULL_DIR = path.resolve(process.cwd(), 'public/wallpapers/full')
const CONCURRENCY = 4

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

async function main() {
  const accessKeyId = process.env.TIGRIS_ACCESS_KEY_ID
  const secretAccessKey = process.env.TIGRIS_SECRET_ACCESS_KEY
  const endpoint = process.env.TIGRIS_ENDPOINT_URL || 'https://t3.storage.dev'
  const bucket = process.env.TIGRIS_BUCKET || 'pintro'
  const region = process.env.TIGRIS_REGION || 'auto'

  if (!accessKeyId || !secretAccessKey) {
    console.error(
      'Missing Tigris credentials in .env.local. Set TIGRIS_ACCESS_KEY_ID and TIGRIS_SECRET_ACCESS_KEY.',
    )
    process.exit(1)
  }

  const s3 = new S3Client({
    region,
    endpoint,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  })

  const entries = await fs.readdir(FULL_DIR, { withFileTypes: true })
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.png'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))

  if (files.length === 0) {
    console.error(`No .png files found in ${FULL_DIR}`)
    process.exit(1)
  }

  console.log(`Syncing ${files.length} original 4K PNG files to Tigris bucket "${bucket}"...`)

  let uploadedCount = 0
  let skippedCount = 0
  let totalUploadedBytes = 0
  let totalBytes = 0
  let completed = 0
  let nextIndex = 0

  async function worker() {
    while (nextIndex < files.length) {
      const idx = nextIndex++
      const fileName = files[idx]
      const filePath = path.join(FULL_DIR, fileName)
      const key = `full/${fileName}`
      const stat = await fs.stat(filePath)
      totalBytes += stat.size

      let existsWithSameSize = false
      try {
        const head = await s3.send(
          new HeadObjectCommand({
            Bucket: bucket,
            Key: key,
          }),
        )
        if (head.ContentLength === stat.size) {
          existsWithSameSize = true
        }
      } catch (error) {
        const statusCode = error?.$metadata?.httpStatusCode
        const errorName = error?.name
        if (statusCode !== 404 && errorName !== 'NotFound' && errorName !== 'NoSuchKey') {
          throw error
        }
      }

      if (existsWithSameSize) {
        skippedCount++
        completed++
        console.log(
          `[${completed}/${files.length}] Skipped (already synced): ${key} (${formatBytes(stat.size)})`,
        )
        continue
      }

      const body = await fs.readFile(filePath)
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: 'image/png',
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      )

      uploadedCount++
      totalUploadedBytes += stat.size
      completed++
      console.log(`[${completed}/${files.length}] Uploaded: ${key} (${formatBytes(stat.size)})`)
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, files.length) }, () => worker()),
  )

  console.log('\n--- Tigris Sync Complete ---')
  console.log(`Bucket:   ${bucket}`)
  console.log(`Total:    ${files.length} files (${formatBytes(totalBytes)})`)
  console.log(`Uploaded: ${uploadedCount} files (${formatBytes(totalUploadedBytes)})`)
  console.log(`Skipped:  ${skippedCount} files`)
}

main().catch((error) => {
  console.error('Tigris upload failed:', error)
  process.exit(1)
})
