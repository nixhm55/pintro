import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

const SLUG_PATTERN = /^[a-z0-9-]+$/
const PRESIGN_EXPIRES_SECONDS = 3600

function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  })
}

function sanitizeFilename(rawName: string | null, slug: string): string {
  const fallback = `${slug} - 4K.png`
  if (!rawName) return fallback

  const cleaned = rawName
    .replace(/[\\/\r\n"]/g, '')
    .replace(/[^\x20-\x7E]/g, '')
    .trim()

  if (!cleaned) return fallback
  return cleaned.toLowerCase().endsWith('.png') ? cleaned : `${cleaned}.png`
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const slug = url.searchParams.get('slug')?.trim() ?? ''

  if (!slug || !SLUG_PATTERN.test(slug)) {
    return jsonError('Invalid or missing wallpaper slug', 400)
  }

  const accessKeyId = process.env.TIGRIS_ACCESS_KEY_ID
  const secretAccessKey = process.env.TIGRIS_SECRET_ACCESS_KEY
  const bucket = process.env.TIGRIS_BUCKET
  const endpoint = process.env.TIGRIS_ENDPOINT_URL || 'https://t3.storage.dev'
  const region = process.env.TIGRIS_REGION || 'auto'

  if (!accessKeyId || !secretAccessKey || !bucket) {
    return jsonError('Storage configuration missing', 500)
  }

  const downloadParam = url.searchParams.get('download')
  const isDownload = downloadParam === '1' || downloadParam === 'true'
  const filename = sanitizeFilename(url.searchParams.get('name'), slug)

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
    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: `full/${slug}.png`,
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

    return new Response(null, {
      status: 302,
      headers: {
        Location: signedUrl,
        'Cache-Control': 'public, s-maxage=3000, max-age=1800',
      },
    })
  } catch {
    return jsonError('Failed to generate wallpaper URL', 500)
  }
}
