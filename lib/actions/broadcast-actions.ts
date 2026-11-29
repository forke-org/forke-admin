'use server'

/**
 * @fileoverview Forke Platform - Broadcast Email Approvals
 * @copyright (c) 2026 Forke Inc. (https://www.forke.space/)
 */

import { db } from '@/lib/db'
import { broadcastApprovals, subscribers, blogs, changelogs } from '@/lib/db/schema'
import { eq, desc, and, sql } from 'drizzle-orm'
import { isAdminAuthenticated, getCurrentAdmin } from '@/lib/admin-actions'
import { logAudit } from './audit-actions'
import { sendBlogPublishedBroadcast, sendChangelogPublishedBroadcast } from '@/lib/email'
import { revalidatePath } from 'next/cache'

async function ensureAdmin() {
  if (!(await isAdminAuthenticated())) {
    throw new Error('Unauthorized')
  }
}

export interface BroadcastApprovalItem {
  id: string
  type: 'blog' | 'changelog'
  contentId: string
  title: string
  slug: string
  tag?: string | null
  excerpt?: string | null
  description?: string | null
  coverImage?: string | null
  mediaUrl?: string | null
  mediaType?: string | null
  authorName?: string | null
  readingMinutes?: number | null
  improvements?: string[] | null
  fixes?: string[] | null
  status: 'pending' | 'approved' | 'dismissed' | 'failed' | 'draft'
  broadcastId?: string | null
  sentCount?: number | null
  error?: string | null
  approvedAt?: Date | null
  approvedBy?: string | null
  createdAt: Date
}

/**
 * Ensures the broadcast_approvals table exists in PostgreSQL.
 */
export async function ensureBroadcastApprovalsTable() {
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS public.broadcast_approvals (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        type TEXT NOT NULL,
        content_id UUID NOT NULL,
        title TEXT NOT NULL,
        slug TEXT NOT NULL,
        tag TEXT,
        excerpt TEXT,
        description TEXT,
        cover_image TEXT,
        media_url TEXT,
        media_type TEXT DEFAULT 'none',
        author_name TEXT,
        reading_minutes INTEGER,
        improvements JSONB DEFAULT '[]'::jsonb,
        fixes JSONB DEFAULT '[]'::jsonb,
        status TEXT NOT NULL DEFAULT 'pending',
        broadcast_id TEXT,
        sent_count INTEGER DEFAULT 0,
        error TEXT,
        approved_at TIMESTAMP WITH TIME ZONE,
        approved_by TEXT,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_broadcast_approvals_status ON public.broadcast_approvals (status);
      CREATE INDEX IF NOT EXISTS idx_broadcast_approvals_content_id ON public.broadcast_approvals (content_id);
    `)
  } catch (err) {
    console.error('Failed to ensure broadcast_approvals table:', err)
  }
}

/**
 * Helper to determine whether a blog or changelog is an "old" / historical item.
 * An item is old if:
 * 1. It is not the latest item of its type (newer items exist in the database)
 * 2. It was already published in the past (historical publication, e.g. published > 5 minutes ago)
 */
async function isContentOld(type: 'blog' | 'changelog', contentId: string, referenceTime: Date = new Date(), ignoreAge = false): Promise<boolean> {
  // "Old" is judged relative to when the approval was requested, not to now,
  // so a pending approval does not silently expire 5 minutes after publishing.
  const ref = referenceTime.getTime()
  try {
    if (type === 'blog') {
      const [latestBlog] = await db
        .select({ id: blogs.id, createdAt: blogs.createdAt, publishedAt: blogs.publishedAt })
        .from(blogs)
        .orderBy(desc(blogs.createdAt))
        .limit(1)

      // If there is a newer blog, this one is definitely an old blog
      if (latestBlog && latestBlog.id !== contentId) {
        return true
      }

      const [currentBlog] = await db
        .select({ id: blogs.id, createdAt: blogs.createdAt, publishedAt: blogs.publishedAt })
        .from(blogs)
        .where(eq(blogs.id, contentId))
        .limit(1)

      if (!currentBlog) return true

      // If currentBlog was already published in the past (publishedAt is older than 5 minutes)
      if (currentBlog.publishedAt && !ignoreAge) {
        const elapsed = ref - new Date(currentBlog.publishedAt).getTime()
        if (elapsed > 5 * 60 * 1000) {
          return true
        }
      }
    } else {
      // changelog
      const [latestChangelog] = await db
        .select({ id: changelogs.id, createdAt: changelogs.createdAt, publishedAt: changelogs.publishedAt })
        .from(changelogs)
        .orderBy(desc(changelogs.createdAt))
        .limit(1)

      // If there is a newer changelog, this one is definitely an old changelog
      if (latestChangelog && latestChangelog.id !== contentId) {
        return true
      }

      const [currentChangelog] = await db
        .select({ id: changelogs.id, createdAt: changelogs.createdAt, publishedAt: changelogs.publishedAt })
        .from(changelogs)
        .where(eq(changelogs.id, contentId))
        .limit(1)

      if (!currentChangelog) return true

      // If created more than 5 minutes ago, it's an existing/historical changelog being toggled
      const elapsed = ref - new Date(currentChangelog.createdAt).getTime()
      if (elapsed > 5 * 60 * 1000 && !ignoreAge) {
        return true
      }
    }
  } catch (err) {
    console.error('Error checking isContentOld:', err)
  }
  return false
}

/**
 * Fetch all pending broadcast approvals along with total audience count.
 */
export async function getPendingBroadcastApprovalsAction(): Promise<{
  success: boolean
  approvals: BroadcastApprovalItem[]
  subscriberCount: number
  error?: string
}> {
  try {
    await ensureAdmin()
    await ensureBroadcastApprovalsTable()

    const [approvalRows, subRows] = await Promise.all([
      db
        .select()
        .from(broadcastApprovals)
        .where(sql`${broadcastApprovals.status} IN ('pending', 'failed')`)
        .orderBy(desc(broadcastApprovals.createdAt)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(subscribers)
        .where(sql`${subscribers.status} = 'active' AND (${subscribers.pausedUntil} IS NULL OR ${subscribers.pausedUntil} <= now())`),
    ])

    const subscriberCount = subRows[0]?.count || 0

    // Drop approvals whose content was deleted or has since been replaced by a newer post.
    // Whether the content was fresh enough to ask was already decided when the approval was
    // created (a draft may be published long after it was written), so age isn't checked again.
    const validApprovals: BroadcastApprovalItem[] = []
    for (const item of approvalRows) {
      const isOld = await isContentOld(item.type as any, item.contentId, item.createdAt, true)
      if (isOld) {
        // Silently dismiss stale approval for old content so it leaves the queue
        await db
          .update(broadcastApprovals)
          .set({ status: 'dismissed', updatedAt: new Date() })
          .where(eq(broadcastApprovals.id, item.id))
          .catch(() => {})
        continue
      }
      validApprovals.push(item as BroadcastApprovalItem)
    }

    return {
      success: true,
      approvals: validApprovals,
      subscriberCount,
    }
  } catch (err) {
    console.error('Failed to fetch broadcast approvals:', err)
    return {
      success: false,
      approvals: [],
      subscriberCount: 0,
      error: err instanceof Error ? err.message : 'Failed to fetch broadcast approvals',
    }
  }
}

/**
 * Create a new broadcast approval request (deduplicated per contentId).
 */
export async function createBroadcastApprovalAction(data: {
  type: 'blog' | 'changelog'
  contentId: string
  title: string
  slug: string
  tag?: string | null
  excerpt?: string | null
  description?: string | null
  coverImage?: string | null
  mediaUrl?: string | null
  mediaType?: 'none' | 'image' | 'video'
  authorName?: string | null
  readingMinutes?: number | null
  improvements?: string[] | null
  fixes?: string[] | null
  /** The item just went from draft to published, so how long ago it was created doesn't matter. */
  justPublished?: boolean
}): Promise<{ success: boolean; id?: string }> {
  try {
    await ensureAdmin()
    await ensureBroadcastApprovalsTable()

    // Deduplicate: check if an active pending, approved, or dismissed entry exists for this content
    const existing = await db
      .select({ id: broadcastApprovals.id, status: broadcastApprovals.status })
      .from(broadcastApprovals)
      .where(
        and(
          eq(broadcastApprovals.contentId, data.contentId),
          sql`${broadcastApprovals.status} IN ('pending', 'approved', 'dismissed')`
        )
      )
      .limit(1)

    if (existing.length > 0) {
      // Already has a pending request, already sent, or already dismissed
      return { success: true, id: existing[0].id }
    }

    // Guard: Never create broadcast approvals for old/historical blogs or changelogs
    if (await isContentOld(data.type, data.contentId, new Date(), data.justPublished === true)) {
      return { success: true }
    }

    const [inserted] = await db
      .insert(broadcastApprovals)
      .values({
        type: data.type,
        contentId: data.contentId,
        title: data.title.trim(),
        slug: data.slug.trim(),
        tag: data.tag?.trim() || null,
        excerpt: data.excerpt?.trim() || null,
        description: data.description?.trim() || null,
        coverImage: data.coverImage?.trim() || null,
        mediaUrl: data.mediaUrl?.trim() || null,
        mediaType: data.mediaType || 'none',
        authorName: data.authorName?.trim() || null,
        readingMinutes: data.readingMinutes || null,
        improvements: data.improvements?.filter(Boolean) || [],
        fixes: data.fixes?.filter(Boolean) || [],
        status: 'pending',
      })
      .returning({ id: broadcastApprovals.id })

    await logAudit({
      category: 'content',
      action: 'broadcast.approval_requested',
      target: `${data.type.toUpperCase()}: ${data.title}`,
      metadata: { contentId: data.contentId, type: data.type },
    })

    revalidatePath('/admin')
    return { success: true, id: inserted.id }
  } catch (err) {
    console.error('Failed to create broadcast approval:', err)
    return { success: false }
  }
}

/**
 * Synchronize an existing broadcast approval record when the underlying content (changelog or blog)
 * is updated, drafted/made private, or re-published.
 */
export async function syncBroadcastApprovalOnUpdateAction(data: {
  type: 'blog' | 'changelog'
  contentId: string
  title: string
  slug: string
  tag?: string | null
  excerpt?: string | null
  description?: string | null
  coverImage?: string | null
  mediaUrl?: string | null
  mediaType?: 'none' | 'image' | 'video'
  authorName?: string | null
  readingMinutes?: number | null
  improvements?: string[] | null
  fixes?: string[] | null
  isPublished: boolean
  /** True when this save moved the item from draft to published. A draft can sit for days
   *  before it's published, so its age must not make it count as an old item. */
  justPublished?: boolean
}): Promise<{ success: boolean; status?: string }> {
  try {
    await ensureAdmin()
    await ensureBroadcastApprovalsTable()

    // Find any existing approval record for this content
    const existing = await db
      .select({ id: broadcastApprovals.id, status: broadcastApprovals.status })
      .from(broadcastApprovals)
      .where(eq(broadcastApprovals.contentId, data.contentId))
      .limit(1)

    if (existing.length > 0) {
      const record = existing[0]

      // If the email was already approved or dismissed, NEVER revert or change its status to pending!
      if (record.status === 'approved' || record.status === 'dismissed') {
        // Sync any updated metadata, preserving approved/dismissed status
        await db
          .update(broadcastApprovals)
          .set({
            title: data.title.trim(),
            slug: data.slug.trim(),
            tag: data.tag?.trim() || null,
            excerpt: data.excerpt?.trim() || null,
            description: data.description?.trim() || null,
            coverImage: data.coverImage?.trim() || null,
            mediaUrl: data.mediaUrl?.trim() || null,
            mediaType: data.mediaType || 'none',
            authorName: data.authorName?.trim() || null,
            readingMinutes: data.readingMinutes || null,
            improvements: data.improvements?.filter(Boolean) || [],
            fixes: data.fixes?.filter(Boolean) || [],
            updatedAt: new Date(),
          })
          .where(eq(broadcastApprovals.id, record.id))
        return { success: true, status: record.status }
      }

      // If content is an old item, do NOT transition to pending on republish/save.
      // A record that is only parked in 'draft' was created while the item was fresh,
      // so unpublish + republish must bring it back regardless of when it was first published.
      const isOld = await isContentOld(data.type, data.contentId, new Date(), record.status === 'draft' || data.justPublished === true)
      if (isOld) {
        const nextStatus = record.status === 'pending' ? 'dismissed' : record.status
        await db
          .update(broadcastApprovals)
          .set({
            title: data.title.trim(),
            slug: data.slug.trim(),
            status: nextStatus,
            updatedAt: new Date(),
          })
          .where(eq(broadcastApprovals.id, record.id))
        revalidatePath('/admin')
        return { success: true, status: nextStatus }
      }

      // Fresh/latest content: toggle between pending and draft
      const targetStatus = data.isPublished ? 'pending' : 'draft'

      await db
        .update(broadcastApprovals)
        .set({
          title: data.title.trim(),
          slug: data.slug.trim(),
          tag: data.tag?.trim() || null,
          excerpt: data.excerpt?.trim() || null,
          description: data.description?.trim() || null,
          coverImage: data.coverImage?.trim() || null,
          mediaUrl: data.mediaUrl?.trim() || null,
          mediaType: data.mediaType || 'none',
          authorName: data.authorName?.trim() || null,
          readingMinutes: data.readingMinutes || null,
          improvements: data.improvements?.filter(Boolean) || [],
          fixes: data.fixes?.filter(Boolean) || [],
          status: targetStatus,
          updatedAt: new Date(),
        })
        .where(eq(broadcastApprovals.id, record.id))

      revalidatePath('/admin')
      return { success: true, status: targetStatus }
    } else {
      // No existing record.
      // If it is an old item, NEVER create a broadcast approval request!
      const isOld = await isContentOld(data.type, data.contentId, new Date(), data.justPublished === true)
      if (isOld) {
        return { success: true, status: 'dismissed' }
      }

      // If fresh content is now published, create a pending approval request.
      if (data.isPublished) {
        return await createBroadcastApprovalAction(data)
      }
      return { success: true, status: 'draft' }
    }
  } catch (err) {
    console.error('Failed to sync broadcast approval on update:', err)
    return { success: false }
  }
}

/**
 * Update the publish state in broadcast approvals (e.g. when an item is drafted or re-published).
 */
export async function setBroadcastApprovalPublishStateAction(params: {
  contentId: string
  isPublished: boolean
}): Promise<{ success: boolean }> {
  try {
    await ensureAdmin()
    await ensureBroadcastApprovalsTable()

    const existing = await db
      .select({ id: broadcastApprovals.id, status: broadcastApprovals.status, type: broadcastApprovals.type })
      .from(broadcastApprovals)
      .where(eq(broadcastApprovals.contentId, params.contentId))
      .limit(1)

    if (existing.length > 0 && existing[0].status !== 'approved' && existing[0].status !== 'dismissed') {
      const isOld = await isContentOld(existing[0].type as any, params.contentId, new Date(), existing[0].status === 'draft')
      if (isOld) {
        return { success: true }
      }
      const nextStatus = params.isPublished ? 'pending' : 'draft'
      await db
        .update(broadcastApprovals)
        .set({
          status: nextStatus,
          updatedAt: new Date(),
        })
        .where(eq(broadcastApprovals.id, existing[0].id))

      revalidatePath('/admin')
    }
    return { success: true }
  } catch (err) {
    console.error('Failed to set broadcast approval publish state:', err)
    return { success: false }
  }
}

/**
 * Remove any broadcast approval associated with a deleted item.
 */
export async function deleteBroadcastApprovalByContentIdAction(contentId: string): Promise<void> {
  await ensureAdmin()
  try {
    await db.delete(broadcastApprovals).where(eq(broadcastApprovals.contentId, contentId))
  } catch (err) {
    console.error('Failed to delete broadcast approval by contentId:', err)
  }
}

/**
 * Helper to dispatch broadcast to subscribers in the background.
 */
async function executeBroadcastDispatch(id: string, row: typeof broadcastApprovals.$inferSelect) {
  try {
    let broadcastResult: { success: boolean; sentCount: number; broadcastId?: string; error?: string }

    if (row.type === 'blog') {
      broadcastResult = await sendBlogPublishedBroadcast({
        id: row.contentId,
        title: row.title,
        slug: row.slug,
        excerpt: row.excerpt,
        coverImage: row.coverImage,
        authorName: row.authorName,
        readingMinutes: row.readingMinutes,
      })
    } else {
      broadcastResult = await sendChangelogPublishedBroadcast({
        id: row.contentId,
        title: row.title,
        slug: row.slug,
        tag: row.tag || 'FEATURE',
        description: row.description || '',
        improvements: (row.improvements as string[]) || [],
        fixes: (row.fixes as string[]) || [],
        mediaUrl: row.mediaUrl,
        mediaType: (row.mediaType as any) || 'none',
      })
    }

    if (broadcastResult.success) {
      await db
        .update(broadcastApprovals)
        .set({
          status: 'approved',
          broadcastId: broadcastResult.broadcastId || null,
          sentCount: broadcastResult.sentCount || 0,
          error: null,
          updatedAt: new Date(),
        })
        .where(eq(broadcastApprovals.id, id))

      await logAudit({
        category: 'content',
        action: 'broadcast.dispatched',
        target: `${row.type.toUpperCase()}: ${row.title}`,
        metadata: {
          sentCount: broadcastResult.sentCount,
          broadcastId: broadcastResult.broadcastId,
        },
      })
    } else {
      await db
        .update(broadcastApprovals)
        .set({
          status: 'failed',
          error: broadcastResult.error || 'Failed to dispatch broadcast via Forke Mail',
          updatedAt: new Date(),
        })
        .where(eq(broadcastApprovals.id, id))

      await logAudit({
        category: 'system',
        action: 'broadcast.failed',
        target: `${row.type.toUpperCase()}: ${row.title}`,
        metadata: { error: broadcastResult.error },
      })
    }
  } catch (bgErr) {
    console.error('Background broadcast dispatch error:', bgErr)
    await db
      .update(broadcastApprovals)
      .set({
        status: 'failed',
        error: bgErr instanceof Error ? bgErr.message : 'Unknown background dispatch error',
        updatedAt: new Date(),
      })
      .where(eq(broadcastApprovals.id, id))
  }
}

/**
 * Approve a broadcast request and trigger the bulk email to Forke Mail audience.
 */
export async function approveBroadcastAction(id: string): Promise<{
  success: boolean
  sentCount?: number
  broadcastId?: string
  error?: string
}> {
  try {
    await ensureAdmin()
    const admin = await getCurrentAdmin()

    const [row] = await db
      .select()
      .from(broadcastApprovals)
      .where(eq(broadcastApprovals.id, id))
      .limit(1)

    if (!row) {
      return { success: false, error: 'Approval request not found.' }
    }

    if (row.status === 'approved') {
      return { success: false, error: 'This broadcast has already been approved and sent.' }
    }

    // Immediately mark as approved in database so state is saved
    await db
      .update(broadcastApprovals)
      .set({
        status: 'approved',
        approvedAt: new Date(),
        approvedBy: admin?.email || admin?.name || 'Admin',
        error: null,
        updatedAt: new Date(),
      })
      .where(eq(broadcastApprovals.id, id))

    await logAudit({
      category: 'content',
      action: 'broadcast.approved',
      target: `${row.type.toUpperCase()}: ${row.title}`,
      metadata: { status: 'queued_background', contentId: row.contentId },
    })

    revalidatePath('/admin')

    // Run dispatch asynchronously in the background so the user is never blocked,
    // and work continues uninterrupted even if the user closes the tab or leaves the page.
    ;(async () => {
      await executeBroadcastDispatch(id, row)
    })().catch((err) => {
      console.error('Fatal background broadcast runner error:', err)
    })

    return { success: true }
  } catch (err) {
    console.error('Failed to approve broadcast:', err)
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unknown approval error',
    }
  }
}

/**
 * Retry a failed broadcast dispatch.
 */
export async function retryBroadcastAction(id: string): Promise<{
  success: boolean
  error?: string
}> {
  try {
    await ensureAdmin()
    const admin = await getCurrentAdmin()

    const [row] = await db
      .select()
      .from(broadcastApprovals)
      .where(eq(broadcastApprovals.id, id))
      .limit(1)

    if (!row) {
      return { success: false, error: 'Broadcast approval item not found.' }
    }

    if (row.status === 'approved' && !row.error) {
      return { success: false, error: 'This broadcast has already been sent successfully.' }
    }

    // Reset error and mark as approved in database so background retry can run
    await db
      .update(broadcastApprovals)
      .set({
        status: 'approved',
        error: null,
        approvedAt: new Date(),
        approvedBy: admin?.email || admin?.name || row.approvedBy || 'Admin',
        updatedAt: new Date(),
      })
      .where(eq(broadcastApprovals.id, id))

    await logAudit({
      category: 'content',
      action: 'broadcast.retry_requested',
      target: `${row.type.toUpperCase()}: ${row.title}`,
      metadata: { contentId: row.contentId },
    })

    revalidatePath('/admin')

    // Run dispatch asynchronously in background
    ;(async () => {
      await executeBroadcastDispatch(id, row)
    })().catch((err) => {
      console.error('Fatal background broadcast retry runner error:', err)
    })

    return { success: true }
  } catch (err) {
    console.error('Failed to retry broadcast:', err)
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unknown retry error',
    }
  }
}

/**
 * Dismiss / reject a broadcast approval request without sending an email.
 */
export async function dismissBroadcastAction(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    await ensureAdmin()
    const [row] = await db
      .select({ id: broadcastApprovals.id, title: broadcastApprovals.title, type: broadcastApprovals.type })
      .from(broadcastApprovals)
      .where(eq(broadcastApprovals.id, id))
      .limit(1)

    if (!row) {
      return { success: false, error: 'Approval request not found.' }
    }

    await db
      .update(broadcastApprovals)
      .set({
        status: 'dismissed',
        updatedAt: new Date(),
      })
      .where(eq(broadcastApprovals.id, id))

    await logAudit({
      category: 'content',
      action: 'broadcast.dismissed',
      target: `${row.type.toUpperCase()}: ${row.title}`,
    })

    revalidatePath('/admin')
    return { success: true }
  } catch (err) {
    console.error('Failed to dismiss broadcast:', err)
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to dismiss broadcast',
    }
  }
}

/**
 * Generate the exact email HTML preview for an approval or changelog.
 */
export async function getBroadcastEmailPreviewHtmlAction(params: {
  type: 'blog' | 'changelog'
  title: string
  slug?: string
  tag?: string
  description?: string
  excerpt?: string
  improvements?: string[]
  fixes?: string[]
  mediaUrl?: string | null
  mediaType?: 'none' | 'image' | 'video'
  authorName?: string | null
  readingMinutes?: number | null
  coverImage?: string | null
  isPublished?: boolean
}): Promise<{ success: boolean; html: string; subject: string; isPublished?: boolean; error?: string }> {
  try {
    await ensureAdmin()
    const { buildBlogEmail, buildChangelogEmail, getRecentPostsForEmail } = await import('@/lib/email')
    const isDraft = params.isPublished === false
    const subjectPrefix = isDraft ? '[Draft Preview] ' : ''
    const baseUrl = 'https://www.forke.space'
    const recentPosts = await getRecentPostsForEmail(params.type === 'blog' ? params.slug : undefined)

    if (params.type === 'blog') {
      const blogUrl = params.slug ? `${baseUrl}/blogs/${params.slug}` : `${baseUrl}/blogs`
      const html = buildBlogEmail({
        title: params.title,
        url: blogUrl,
        excerpt: params.excerpt || params.description || '',
        coverImage: params.coverImage || params.mediaUrl || undefined,
        authorName: params.authorName || 'The Forke Team',
        readingMinutes: params.readingMinutes || 3,
        recentPosts,
        unsubscribe: true,
        isDraft,
      })
      return {
        success: true,
        html,
        subject: `${subjectPrefix}New on Forke: ${params.title}`,
        isPublished: params.isPublished,
      }
    } else {
      const changelogUrl = params.slug
        ? `${baseUrl}/changelog#${params.slug}`
        : `${baseUrl}/changelog`

      const html = buildChangelogEmail({
        title: params.title,
        slug: params.slug || '',
        tag: params.tag || 'FEATURE',
        description: params.description || params.excerpt || '',
        improvements: params.improvements || [],
        fixes: params.fixes || [],
        mediaUrl: params.mediaUrl || undefined,
        mediaType: params.mediaType || 'none',
        url: changelogUrl,
        recentPosts,
        unsubscribe: true,
        isDraft,
      })
      return {
        success: true,
        html,
        subject: `${subjectPrefix}New in Forke: ${params.title}`,
        isPublished: params.isPublished,
      }
    }
  } catch (err: any) {
    console.error('Failed to generate broadcast email preview:', err)
    return {
      success: false,
      html: '',
      subject: '',
      error: err.message || 'Failed to generate preview',
    }
  }
}

