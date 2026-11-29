/**
 * @fileoverview Forke Platform
 * @copyright (c) 2026 Forke Inc. (https://www.forke.space/)
 *
 * Source-Available License (Non-Commercial / Fair Source).
 * This source code is open for inspection, learning, and personal development.
 * Commercial use, hosting, or resale as a paid service without an explicit
 * commercial license from Forke Inc. is strictly prohibited.
 */

/** True when a changelog media URL points at a video file. */
export function isVideoUrl(url: string | null | undefined): boolean {
  return !!url && /\.(webm|mp4|mov)(\?.*)?$/i.test(url)
}

/**
 * Poster images sit next to each uploaded WebM in R2: `<id>.jpg` is the clean frame for the
 * web player and `<id>-play.jpg` carries a play button for emails. Older uploads have none.
 */
export function posterFor(url: string | null | undefined, variant: 'clean' | 'play' = 'clean'): string | undefined {
  if (!url || !/\.webm(\?.*)?$/i.test(url)) return undefined
  return url.replace(/\.webm(\?.*)?$/i, variant === 'play' ? '-play.jpg' : '.jpg')
}
