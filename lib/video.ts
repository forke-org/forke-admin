/**
 * @fileoverview Forke Platform
 * @copyright (c) 2026 Forke Inc. (https://www.forke.space/)
 *
 * Source-Available License (Non-Commercial / Fair Source).
 * This source code is open for inspection, learning, and personal development.
 * Commercial use, hosting, or resale as a paid service without an explicit
 * commercial license from Forke Inc. is strictly prohibited.
 */

import { spawn } from 'child_process'
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'

/** Longest clip we accept. Encoding has to finish inside the proxy timeout. */
export const MAX_VIDEO_SECONDS = 90

export class VideoError extends Error {
  readonly status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

export interface ProcessedVideo {
  /** VP9/Opus WebM with every metadata tag removed. */
  webm: Buffer
  /** Clean JPEG frame, used as the web player's poster. */
  poster: Buffer
  /** The same frame with a play button drawn on it, for emails. */
  posterPlay: Buffer
}

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (err += d))
    child.on('error', (e: NodeJS.ErrnoException) =>
      reject(e.code === 'ENOENT' ? new VideoError(`${cmd} is not installed on this server`, 500) : e),
    )
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} exited ${code}: ${err.slice(-500)}`))))
  })
}

// Flags that keep ffmpeg from writing anything identifying into the output.
const STRIP = ['-map_metadata', '-1', '-map_chapters', '-1', '-fflags', '+bitexact']

/** A round, semi-transparent play button drawn at 4x and scaled down, so its edges are smooth. */
const TRI = 'lte(abs(Y-288),(408-X)*104/180)*gte(X,228)' // right-pointing triangle, centred
const RING = 'between(hypot(X-288,Y-288),262,276)' // thin white outline
const DISC = 'lte(hypot(X-288,Y-288),276)' // dark translucent disc
const WHITE = `if(${TRI}+${RING},255,0)`
const PLAY_ICON =
  'color=c=black@0:s=576x576,format=rgba,' +
  `geq=r='${WHITE}':g='${WHITE}':b='${WHITE}':a='if(${TRI},255,if(${RING},120,if(${DISC},140,0)))',` +
  'scale=144:144:flags=lanczos'

/**
 * Converts an uploaded clip to WebM, removes all metadata (location, device, dates, titles),
 * and renders two poster frames. Throws VideoError for input the user should fix.
 */
export async function processVideo(input: Buffer): Promise<ProcessedVideo> {
  const dir = await mkdtemp(join(tmpdir(), 'changelog-video-'))
  try {
    const src = join(dir, 'in')
    await writeFile(src, input)

    let duration = NaN
    try {
      const probe = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'format=duration:stream=codec_type', '-of', 'json', src])
      const info = JSON.parse(probe)
      if (!info.streams?.length) throw new VideoError('That file has no video track.')
      duration = Number(info.format?.duration)
    } catch (e) {
      if (e instanceof VideoError) throw e
      throw new VideoError('That file could not be read as a video.')
    }
    if (duration > MAX_VIDEO_SECONDS) {
      throw new VideoError(`Videos can be up to ${MAX_VIDEO_SECONDS} seconds long. This one is ${Math.round(duration)} seconds.`, 413)
    }

    const webm = join(dir, 'out.webm')
    await run('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-i', src,
      '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn', ...STRIP,
      '-vf', 'scale=w=min(1280\\,iw):h=-2:flags=lanczos,fps=fps=min(30\\,source_fps)',
      '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1', '-threads', '2',
      '-crf', '32', '-b:v', '0', '-pix_fmt', 'yuv420p',
      '-c:a', 'libopus', '-b:a', '96k', '-ac', '2',
      '-flags:v', '+bitexact', '-flags:a', '+bitexact',
      '-metadata:s:v:0', 'handler_name=', '-metadata:s:a:0', 'handler_name=',
      webm,
    ])

    // A frame a little way in avoids black fade-in frames.
    const at = Number.isFinite(duration) ? Math.min(1, duration / 2).toFixed(2) : '0'
    const poster = join(dir, 'poster.jpg')
    const posterPlay = join(dir, 'poster-play.jpg')
    await run('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-ss', at, '-i', webm, ...STRIP,
      '-filter_complex', `[0:v]scale=1200:-2:flags=lanczos,split=2[clean][base];${PLAY_ICON}[icon];[base][icon]overlay=(W-w)/2:(H-h)/2:format=auto[play]`,
      '-map', '[clean]', '-frames:v', '1', '-q:v', '3', poster,
      '-map', '[play]', '-frames:v', '1', '-q:v', '3', posterPlay,
    ])

    const [webmBuf, posterBuf, playBuf] = await Promise.all([readFile(webm), readFile(poster), readFile(posterPlay)])
    return { webm: webmBuf, poster: posterBuf, posterPlay: playBuf }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
