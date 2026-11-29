/**
 * @fileoverview Forke Platform
 * @copyright (c) 2026 Forke Inc. (https://www.forke.space/)
 *
 * Source-Available License (Non-Commercial / Fair Source).
 * This source code is open for inspection, learning, and personal development.
 * Commercial use, hosting, or resale as a paid service without an explicit
 * commercial license from Forke Inc. is strictly prohibited.
 */

import { NextRequest, NextResponse } from 'next/server'
import { writeFile, mkdir } from 'fs/promises'
import { join } from 'path'
import crypto from 'crypto'
import { isAdminAuthenticated } from '@/lib/admin-actions'
import { isR2Configured, uploadToR2 } from '@/lib/r2'
import { processVideo, VideoError } from '@/lib/video'

export const runtime = 'nodejs'
export const maxDuration = 120

const ALLOWED_IMAGES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'])
const ALLOWED_VIDEOS = new Set(['video/mp4', 'video/webm', 'video/quicktime', 'video/x-matroska', 'video/x-m4v'])
const MAX_BYTES = 50 * 1024 * 1024 // 50 MB max for media uploads

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mp4',
}

export async function POST(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const form = await req.formData()
  const file = form.get('file')
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'No file provided' }, { status: 400 })
  }

  const isImage = ALLOWED_IMAGES.has(file.type)
  const isVideo = ALLOWED_VIDEOS.has(file.type)

  if (!isImage && !isVideo) {
    return NextResponse.json({ error: 'Unsupported media type. Supported: WebP, PNG, JPG, GIF, MP4, MOV, MKV, WebM' }, { status: 415 })
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'File exceeds 50 MB' }, { status: 413 })
  }

  const bytes = Buffer.from(await file.arrayBuffer())
  const id = crypto.randomUUID()

  try {
    // Every video becomes WebM with its metadata (location, device, dates) stripped, plus two
    // poster frames: a clean one for the site's player and one with a play button for emails.
    const files: { name: string; body: Buffer; type: string }[] = []
    if (isVideo) {
      const video = await processVideo(bytes)
      files.push(
        { name: `${id}.webm`, body: video.webm, type: 'video/webm' },
        { name: `${id}.jpg`, body: video.poster, type: 'image/jpeg' },
        { name: `${id}-play.jpg`, body: video.posterPlay, type: 'image/jpeg' },
      )
    } else {
      files.push({ name: `${id}.${EXT[file.type] ?? 'webp'}`, body: bytes, type: file.type })
    }

    const urls: string[] = []
    if (isR2Configured()) {
      for (const f of files) urls.push(await uploadToR2(f.body, `changelogs/${f.name}`, f.type))
    } else {
      // Fallback: local disk
      const dir = join(process.cwd(), 'public', 'uploads', 'changelogs')
      await mkdir(dir, { recursive: true })
      for (const f of files) {
        await writeFile(join(dir, f.name), f.body)
        urls.push(`/uploads/changelogs/${f.name}`)
      }
    }

    return NextResponse.json({
      url: urls[0],
      posterUrl: isVideo ? urls[1] : undefined,
      mediaType: isVideo ? 'video' : 'image',
    })
  } catch (err) {
    if (err instanceof VideoError) {
      return NextResponse.json({ error: err.message }, { status: err.status })
    }
    console.error('Changelog upload handler error:', err)
    return NextResponse.json({ error: 'Upload process failed' }, { status: 500 })
  }
}
