import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import sharp from 'sharp'

const SLUG_PATTERN = /^[a-z0-9-]+$/
const PRESIGN_EXPIRES_SECONDS = 3600

function jsonResponse(payload: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  })
}

function sanitizeFilename(rawName: string | null, slug: string, isFlip: boolean): string {
  const fallback = isFlip ? `${slug} - 4K-flipped.png` : `${slug} - 4K.png`
  if (!rawName) return fallback

  const cleaned = rawName
    .replace(/[\\/\r\n"]/g, '')
    .replace(/[^\x20-\x7E]/g, '')
    .trim()

  if (!cleaned) return fallback
  return cleaned.toLowerCase().endsWith('.png') ? cleaned : `${cleaned}.png`
}

async function objectExists(s3: S3Client, bucket: string, key: string): Promise<boolean> {
  try {
    await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
    return true
  } catch {
    return false
  }
}

async function ensureFlippedObject(s3: S3Client, bucket: string, slug: string): Promise<string> {
  const flippedKey = `flipped/${slug}.png`
  if (await objectExists(s3, bucket, flippedKey)) {
    return flippedKey
  }

  const originalKey = `full/${slug}.png`
  const originalObj = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: originalKey }))
  if (!originalObj.Body) {
    throw new Error('Original wallpaper body is empty')
  }

  const originalBytes = await originalObj.Body.transformToByteArray()
  const flippedBuffer = await sharp(Buffer.from(originalBytes))
    .flop()
    .png({ compressionLevel: 6 })
    .toBuffer()

  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: flippedKey,
      Body: flippedBuffer,
      ContentType: 'image/png',
      CacheControl: 'public, max-age=31536000, immutable',
    }),
  )

  return flippedKey
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const slug = url.searchParams.get('slug')?.trim() ?? ''

  if (!slug || !SLUG_PATTERN.test(slug)) {
    return jsonResponse({ error: 'Invalid or missing wallpaper slug' }, 400)
  }

  const accessKeyId = process.env.TIGRIS_ACCESS_KEY_ID
  const secretAccessKey = process.env.TIGRIS_SECRET_ACCESS_KEY
  const bucket = process.env.TIGRIS_BUCKET
  const endpoint = process.env.TIGRIS_ENDPOINT_URL || 'https://t3.storage.dev'
  const region = process.env.TIGRIS_REGION || 'auto'

  if (!accessKeyId || !secretAccessKey || !bucket) {
    return jsonResponse({ error: 'Storage configuration missing' }, 500)
  }

  const downloadParam = url.searchParams.get('download')
  const isDownload = downloadParam === '1' || downloadParam === 'true'
  const flipParam = url.searchParams.get('flip')
  const isFlip = flipParam === '1' || flipParam === 'true'
  const isPrepareMode = url.searchParams.get('mode') === 'prepare'
  const filename = sanitizeFilename(url.searchParams.get('name'), slug, isFlip)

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

  try {
    const key = isFlip ? await ensureFlippedObject(s3, bucket, slug) : `full/${slug}.png`

    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      ...(isDownload
        ? {
            ResponseContentDisposition: `attachment; filename="${filename}"`,
            ResponseContentType: 'image/png',
          }
        : {}),
    })

    const signedUrl = await getSignedUrl(s3, command, {
      expiresIn: PRESIGN_EXPIRES_SECONDS,
    })

    if (isPrepareMode) {
      return jsonResponse({ url: signedUrl }, 200)
    }

    return new Response(null, {
      status: 302,
      headers: {
        Location: signedUrl,
        'Cache-Control': 'public, s-maxage=3000, max-age=1800',
      },
    })
  } catch {
    return jsonResponse({ error: 'Failed to generate wallpaper URL' }, 500)
  }
}
