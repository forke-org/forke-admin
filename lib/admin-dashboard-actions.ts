'use server'

/**
 * @fileoverview Forke Platform
 * @copyright (c) 2026 Forke Inc. (https://www.forke.space/)
 *
 * Source-Available License (Non-Commercial / Fair Source).
 * This source code is open for inspection, learning, and personal development.
 * Commercial use, hosting, or resale as a paid service without an explicit
 * commercial license from Forke Inc. is strictly prohibited.
 */

import { db } from './db'
import { users, owners, subscribers, admins, developers, accounts } from './db/schema'
import { removeSubscriberFromForkeMail } from './email'
import { eq, and, desc, sql } from 'drizzle-orm'
import { sendAdminInvitation, sendOwnerApprovedEmail, sendOwnerDeclinedEmail, sendOwnerBannedEmail, sendDeveloperBannedEmail } from './email'
import { isAdminAuthenticated, getCurrentAdmin } from './admin-actions'
import { logAudit } from './actions/audit-actions'
import { revalidatePath } from 'next/cache'
import crypto from 'crypto'
import bcrypt from 'bcryptjs'
import { resolveAvatarUrl } from './utils/avatar'

async function ensureAdmin() {
  if (!await isAdminAuthenticated()) {
    throw new Error('Unauthorized')
  }
}

export async function getPendingOwners() {
  await ensureAdmin()
  const rows = await db.select({
    user: users,
    owner: owners
  })
    .from(users)
    .innerJoin(owners, eq(users.id, owners.id))
    .where(eq(users.isApproved, false))

  return rows.map((r) => ({
    ...r,
    user: {
      ...r.user,
      image: resolveAvatarUrl(r.user.image)
    }
  }))
}

export async function getApprovedOwners() {
  await ensureAdmin()
  const rows = await db.select({
    user: users,
    owner: owners
  })
    .from(users)
    .innerJoin(owners, eq(users.id, owners.id))
    .where(eq(users.isApproved, true))

  return rows.map((r) => ({
    ...r,
    user: {
      ...r.user,
      image: resolveAvatarUrl(r.user.image)
    }
  }))
}

export async function getDevelopers() {
  await ensureAdmin()
  const rows = await db
    .select({
      id: developers.id,
      githubId: developers.githubId,
      username: developers.username,
      forkeUsername: users.username,
      accessToken: developers.accessToken,
      createdAt: developers.createdAt,
      userId: users.id,
      name: users.name,
      email: users.email,
      image: users.image,
      isBanned: users.isBanned,
    })
    .from(developers)
    .leftJoin(
      users,
      eq(developers.userId, users.id)
    )
    .orderBy(desc(developers.createdAt))

  return rows.map((r) => ({
    ...r,
    image: resolveAvatarUrl(r.image)
  }))
}

export async function approveOwner(userId: string) {
  await ensureAdmin()
  const [u, o] = await Promise.all([
    db.query.users.findFirst({ where: eq(users.id, userId), columns: { name: true, email: true } }),
    db.query.owners.findFirst({ where: eq(owners.id, userId), columns: { firstName: true, contactEmail: true } }),
  ])
  await db.update(users).set({ isApproved: true }).where(eq(users.id, userId))
  await logAudit({ category: 'owner', action: 'owner.approved', target: u?.name || u?.email || userId })

  // Notify the owner (fail-soft: never block the approval on email failure)
  const toEmail = o?.contactEmail || u?.email
  if (toEmail) {
    await sendOwnerApprovedEmail(toEmail, o?.firstName || u?.name || 'there')
  }

  revalidatePath('/admin')
  return { success: true }
}

export async function declineOwner(userId: string, reason: string) {
  await ensureAdmin()
  const cleanReason = (reason || '').trim()
  if (!cleanReason) {
    return { success: false, error: 'A decline reason is required.' }
  }
  const [u, o] = await Promise.all([
    db.query.users.findFirst({ where: eq(users.id, userId), columns: { name: true, email: true } }),
    db.query.owners.findFirst({ where: eq(owners.id, userId), columns: { firstName: true, contactEmail: true } }),
  ])

  // Notify BEFORE deletion (the user row is about to be removed)
  const toEmail = o?.contactEmail || u?.email
  if (toEmail) {
    await sendOwnerDeclinedEmail(toEmail, o?.firstName || u?.name || 'there', cleanReason)
  }

  // This will cascade delete from owners table due to FK
  await db.delete(users).where(eq(users.id, userId))
  // Audit log keeps the reason, the only durable record once the user is gone
  await logAudit({ category: 'owner', action: 'owner.declined', target: `${u?.name || u?.email || userId}: ${cleanReason}` })
  revalidatePath('/admin')
  return { success: true }
}

export async function toggleOwnerBan(userId: string, shouldBan: boolean) {
  await ensureAdmin()
  const [u, o] = await Promise.all([
    db.query.users.findFirst({ where: eq(users.id, userId), columns: { name: true, email: true } }),
    db.query.owners.findFirst({ where: eq(owners.id, userId), columns: { firstName: true, contactEmail: true } }),
  ])
  await db.update(users).set({ isBanned: shouldBan }).where(eq(users.id, userId))
  await logAudit({
    category: 'owner',
    action: shouldBan ? 'owner.banned' : 'owner.unbanned',
    target: u?.name || u?.email || userId,
  })

  // On ban, email the owner the unban-request link (fail-soft)
  if (shouldBan) {
    const toEmail = o?.contactEmail || u?.email
    if (toEmail) {
      await sendOwnerBannedEmail(toEmail, o?.firstName || u?.name || 'there')
    }
  }

  revalidatePath('/admin')
  return { success: true }
}

export async function toggleDeveloperBan(userId: string, shouldBan: boolean) {
  await ensureAdmin()
  const u = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { name: true, username: true, email: true } })
  await db.update(users).set({ isBanned: shouldBan }).where(eq(users.id, userId))
  await logAudit({
    category: 'user',
    action: shouldBan ? 'developer.banned' : 'developer.unbanned',
    target: u?.username ? `@${u.username}` : u?.name || u?.email || userId,
  })

  // On ban, email the developer the unban-request link (fail-soft)
  if (shouldBan && u?.email) {
    await sendDeveloperBannedEmail(u.email, u.name || 'there')
  }

  revalidatePath('/admin')
  return { success: true }
}

export async function deleteDeveloper(userId: string) {
  await ensureAdmin()
  const u = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { name: true, username: true, email: true } })
  if (!u) return { success: false, error: 'Developer not found' }
  try {
    await db.delete(users).where(eq(users.id, userId))
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Could not delete developer' }
  }
  await logAudit({ category: 'user', action: 'developer.deleted', target: u.username ? `@${u.username}` : u.name || u.email || userId })
  revalidatePath('/admin')
  return { success: true }
}

import {
  isWaitlistEnabled,
  setWaitlistEnabled,
  getWaitlistBypassPassword,
  setWaitlistBypassPassword
} from './db/settings'

export async function getWaitlistConfig() {
  await ensureAdmin()
  const [enabled, bypassPassword] = await Promise.all([
    isWaitlistEnabled(),
    getWaitlistBypassPassword(),
  ])
  return { enabled, bypassPassword }
}

export async function updateWaitlistConfig(enabled: boolean, bypassPassword?: string) {
  await ensureAdmin()
  await setWaitlistEnabled(enabled)
  if (enabled && bypassPassword !== undefined) {
    await setWaitlistBypassPassword(bypassPassword)
  }
  await logAudit({ category: 'system', action: enabled ? 'waitlist.enabled' : 'waitlist.disabled', target: 'Waitlist gate' })
  revalidatePath('/admin')
  return { success: true }
}

export async function getSubscribers() {
  await ensureAdmin()
  try {
    const data = await db.select().from(subscribers).orderBy(desc(subscribers.createdAt))
    return { success: true, data }
  } catch (error) {
    console.error('Failed to get subscribers:', error)
    return { success: false, error: 'Database query failed' }
  }
}

export async function deleteSubscriber(id: string) {
  await ensureAdmin()
  try {
    const sub = await db.query.subscribers.findFirst({ where: eq(subscribers.id, id), columns: { email: true } })
    await db.delete(subscribers).where(eq(subscribers.id, id))
    // Also drop them from Forke Mail, otherwise they would keep getting broadcasts.
    const removedFromMail = sub?.email ? await removeSubscriberFromForkeMail(sub.email) : true
    await logAudit({ category: 'system', action: 'subscriber.deleted', target: sub?.email || id, metadata: { removedFromForkeMail: removedFromMail } })
    revalidatePath('/admin')
    return { success: true }
  } catch (error) {
    console.error('Failed to delete subscriber:', error)
    return { success: false, error: 'Database deletion failed' }
  }
}

export async function getCurrentAdminAction() {
  await ensureAdmin()
  const admin = await getCurrentAdmin()
  return admin ? { success: true, admin } : { success: false, error: 'Not logged in' }
}

export async function getAdmins() {
  await ensureAdmin()
  const current = await getCurrentAdmin()
  if (!current || current.role !== 'super_admin') {
    return { success: false, error: 'Only Super Admins can access administrative records.' }
  }
  try {
    const list = await db.select().from(admins).orderBy(desc(admins.createdAt))
    // Redact password hash for transport
    const sanitized = list.map(({ passwordHash, ...rest }) => rest)
    return { success: true, data: sanitized }
  } catch (error) {
    console.error('Failed to get admins:', error)
    return { success: false, error: 'Failed to retrieve administrative records' }
  }
}

export async function inviteAdmin(
  name: string,
  email: string,
  role: 'super_admin' | 'admin',
  alternativeEmail?: string
) {
  await ensureAdmin()

  const current = await getCurrentAdmin()
  if (!current || current.role !== 'super_admin') {
    return { success: false, error: 'Only Super Admins can invite new administrators.' }
  }

  try {
    const existing = await db
      .select()
      .from(admins)
      .where(eq(admins.email, email.trim().toLowerCase()))
      .limit(1)
      .then((rows) => rows[0])

    if (existing) {
      return { success: false, error: 'An admin with this email already exists.' }
    }

    const inviteToken = crypto.randomUUID()
    const inviteExpiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7) // 7 days

    await db.insert(admins).values({
      email: email.trim().toLowerCase(),
      name: name.trim(),
      role,
      alternativeEmail: alternativeEmail?.trim() || null,
      inviteToken,
      inviteExpiresAt,
    })

    const baseUrl = process.env.AUTH_URL || 'https://www.forke.space'
    const inviteLink = `${baseUrl}/admin/setup?token=${inviteToken}`

    const emailSent = await sendAdminInvitation(email.trim().toLowerCase(), name.trim(), inviteLink)

    if (!emailSent) {
      console.warn('Admin record created, but invitation email failed to send.')
    }

    await logAudit({ category: 'admin', action: 'admin.invited', target: `${name.trim()} (${role})` })
    revalidatePath('/admin')
    return { success: true }
  } catch (error) {
    console.error('Failed to invite admin:', error)
    return { success: false, error: 'Database transaction failed.' }
  }
}

export async function deleteAdmin(id: string) {
  await ensureAdmin()

  const current = await getCurrentAdmin()
  if (!current || current.role !== 'super_admin') {
    return { success: false, error: 'Only Super Admins possess system deletion overrides.' }
  }

  if (current.id === id) {
    return { success: false, error: 'System restriction: You cannot delete your own session.' }
  }

  try {
    const target = await db.query.admins.findFirst({ where: eq(admins.id, id), columns: { name: true, email: true } })
    await db.delete(admins).where(eq(admins.id, id))
    await logAudit({ category: 'admin', action: 'admin.deleted', target: target?.name || target?.email || id })
    revalidatePath('/admin')
    return { success: true }
  } catch (error) {
    console.error('Failed to delete admin:', error)
    return { success: false, error: 'Administrative deletion override failed.' }
  }
}

export async function updateAdminProfile(name: string, username: string, alternativeEmail?: string) {
  await ensureAdmin()
  const current = await getCurrentAdmin()
  if (!current) {
    return { success: false, error: 'Session expired.' }
  }

  const cleanUsername = username.trim().toLowerCase()
  if (!cleanUsername) {
    return { success: false, error: 'Username is required.' }
  }

  // Regex to validate username format (alphanumeric and underscores, starting with letter, length 3-30)
  const usernameRegex = /^[a-zA-Z][a-zA-Z0-9_]{2,29}$/
  if (!usernameRegex.test(cleanUsername)) {
    return {
      success: false,
      error: 'Username must start with a letter, be 3-30 characters long, and contain only letters, numbers, or underscores.'
    }
  }

  try {
    const existing = await db
      .select()
      .from(admins)
      .where(eq(admins.username, cleanUsername))
      .limit(1)
      .then((rows) => rows[0])

    if (existing && existing.id !== current.id) {
      return { success: false, error: 'Username is already taken by another administrator.' }
    }

    await db
      .update(admins)
      .set({
        name: name.trim(),
        username: cleanUsername,
        alternativeEmail: alternativeEmail?.trim() || null,
      })
      .where(eq(admins.id, current.id))

    // Log the profile update action
    await logAudit({
      category: 'admin',
      action: 'admin.profile_updated',
      target: `${name.trim()} (@${cleanUsername})`
    })

    revalidatePath('/admin')
    return { success: true }
  } catch (error) {
    console.error('Failed to update admin profile:', error)
    return { success: false, error: 'Profile transaction update failed.' }
  }
}

export async function validateInviteToken(token: string) {
  try {
    const admin = await db
      .select()
      .from(admins)
      .where(eq(admins.inviteToken, token))
      .limit(1)
      .then((rows) => rows[0])

    if (!admin) {
      return { success: false, error: 'Invalid invitation token.' }
    }

    if (admin.inviteExpiresAt && new Date() > admin.inviteExpiresAt) {
      return { success: false, error: 'This invitation token has expired.' }
    }

    return { success: true, email: admin.email, name: admin.name }
  } catch (error) {
    console.error('Failed to validate invite token:', error)
    return { success: false, error: 'Verification transaction failed.' }
  }
}

export async function setupAdminCredentials(token: string, username: string, passwordPlain: string) {
  try {
    const admin = await db
      .select()
      .from(admins)
      .where(eq(admins.inviteToken, token))
      .limit(1)
      .then((rows) => rows[0])

    if (!admin) {
      return { success: false, error: 'Invalid invitation token.' }
    }

    if (admin.inviteExpiresAt && new Date() > admin.inviteExpiresAt) {
      return { success: false, error: 'This invitation token has expired.' }
    }

    const existing = await db
      .select()
      .from(admins)
      .where(eq(admins.username, username.trim().toLowerCase()))
      .limit(1)
      .then((rows) => rows[0])

    if (existing && existing.id !== admin.id) {
      return { success: false, error: 'Username is already taken by another administrator.' }
    }

    const hash = await bcrypt.hash(passwordPlain, 10)
    await db
      .update(admins)
      .set({
        username: username.trim().toLowerCase(),
        passwordHash: hash,
        inviteToken: null,
        inviteExpiresAt: null,
      })
      .where(eq(admins.id, admin.id))

    return { success: true }
  } catch (error) {
    console.error('Failed to complete onboarding setup:', error)
    return { success: false, error: 'Setup transaction failed.' }
  }
}

export async function toggleAdminDisabledAction(targetAdminId: string, isDisabled: boolean) {
  await ensureAdmin()
  const current = await getCurrentAdmin()
  if (!current || current.role !== 'super_admin') {
    return { success: false, error: 'Only Super Admins can toggle administrator status.' }
  }
  if (current.id === targetAdminId) {
    return { success: false, error: 'System restriction: You cannot disable your own administrative account.' }
  }
  try {
    const target = await db.query.admins.findFirst({ where: eq(admins.id, targetAdminId), columns: { name: true } })
    await db
      .update(admins)
      .set({ isDisabled })
      .where(eq(admins.id, targetAdminId))
    await logAudit({ category: 'admin', action: isDisabled ? 'admin.disabled' : 'admin.enabled', target: target?.name || targetAdminId })
    revalidatePath('/admin')
    return { success: true }
  } catch (error) {
    console.error('Failed to toggle admin status:', error)
    return { success: false, error: 'Database transaction failed.' }
  }
}

export async function updateAdminRoleAction(targetAdminId: string, newRole: 'super_admin' | 'admin') {
  await ensureAdmin()
  const current = await getCurrentAdmin()
  if (!current || current.role !== 'super_admin') {
    return { success: false, error: 'Only Super Admins can change administrator roles.' }
  }
  if (current.id === targetAdminId) {
    return { success: false, error: 'System restriction: You cannot change your own access level.' }
  }
  if (newRole !== 'super_admin' && newRole !== 'admin') {
    return { success: false, error: 'Invalid role specified.' }
  }
  try {
    const target = await db.query.admins.findFirst({ where: eq(admins.id, targetAdminId), columns: { name: true, role: true } })
    if (!target) {
      return { success: false, error: 'Administrator not found.' }
    }
    // Prevent demoting the last remaining super admin
    if (target.role === 'super_admin' && newRole === 'admin') {
      const superAdminCount = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(admins)
        .where(eq(admins.role, 'super_admin'))
        .then((rows) => rows[0]?.count ?? 0)
      if (superAdminCount <= 1) {
        return { success: false, error: 'Cannot demote the last remaining Super Admin.' }
      }
    }
    await db
      .update(admins)
      .set({ role: newRole })
      .where(eq(admins.id, targetAdminId))
    await logAudit({
      category: 'admin',
      action: 'admin.role_changed',
      target: `${target.name || targetAdminId} → ${newRole === 'super_admin' ? 'Super Admin' : 'Admin'}`,
    })
    revalidatePath('/admin')
    return { success: true }
  } catch (error) {
    console.error('Failed to update admin role:', error)
    return { success: false, error: 'Database transaction failed.' }
  }
}

export async function resetAdminPasswordAction(targetAdminId: string, newPasswordPlain: string) {
  await ensureAdmin()
  const current = await getCurrentAdmin()
  if (!current || current.role !== 'super_admin') {
    return { success: false, error: 'Only Super Admins can reset administrative passwords.' }
  }
  if (!newPasswordPlain || newPasswordPlain.trim().length < 6) {
    return { success: false, error: 'Password must be at least 6 characters long.' }
  }
  try {
    const hash = await bcrypt.hash(newPasswordPlain, 10)
    const target = await db.query.admins.findFirst({ where: eq(admins.id, targetAdminId), columns: { name: true } })
    await db
      .update(admins)
      .set({ passwordHash: hash })
      .where(eq(admins.id, targetAdminId))
    await logAudit({ category: 'admin', action: 'admin.password_reset', target: target?.name || targetAdminId })
    return { success: true }
  } catch (error) {
    console.error('Failed to reset admin password:', error)
    return { success: false, error: 'Database transaction failed.' }
  }
}

export async function changeAdminPasswordAction(oldPasswordPlain: string, newPasswordPlain: string) {
  await ensureAdmin()
  const current = await getCurrentAdmin()
  if (!current) {
    return { success: false, error: 'Session expired.' }
  }
  if (!current.passwordHash) {
    return { success: false, error: 'Administrative password hash not set.' }
  }
  if (!oldPasswordPlain || !newPasswordPlain) {
    return { success: false, error: 'Please supply both the old and new passwords.' }
  }
  if (newPasswordPlain.trim().length < 6) {
    return { success: false, error: 'New password must be at least 6 characters long.' }
  }
  try {
    const matches = await bcrypt.compare(oldPasswordPlain, current.passwordHash)
    if (!matches) {
      return { success: false, error: 'Current password provided is incorrect.' }
    }
    const hash = await bcrypt.hash(newPasswordPlain, 10)
    await db
      .update(admins)
      .set({ passwordHash: hash })
      .where(eq(admins.id, current.id))

    // Log the password change action
    await logAudit({
      category: 'admin',
      action: 'admin.password_changed',
      target: current.name
    })

    return { success: true }
  } catch (error) {
    console.error('Failed to change admin password:', error)
    return { success: false, error: 'Database transaction failed.' }
  }
}

export async function logSubscribersExportAction(count: number) {
  await ensureAdmin()
  await logAudit({
    category: 'admin',
    action: 'subscribers.export_csv',
    target: `${count} subscriber${count === 1 ? '' : 's'}`
  })
  revalidatePath('/admin')
  return { success: true }
}

// Signup-source breakdown across waitlist subscribers.
// Returns counts grouped by channel so the dashboard can render a true cross-funnel breakdown.
export async function getSignupSourceBreakdown() {
  await ensureAdmin()
  try {
    const rows = await db.execute(sql`
      SELECT COALESCE(NULLIF(source, ''), 'direct') AS source, count(*)::int AS count
      FROM public.subscribers
      GROUP BY source
      ORDER BY count DESC
    `)
    const breakdown = (rows as any[]).map((r) => ({ source: r.source as string, count: Number(r.count) }))
    const total = breakdown.reduce((sum, r) => sum + r.count, 0)
    return { success: true, breakdown, total }
  } catch (error) {
    console.error('Failed to get signup source breakdown:', error)
    return { success: false, error: 'Database query failed', breakdown: [], total: 0 }
  }
}

// Lightweight sidebar counts – fetched once on mount for badge display
export async function getSidebarCounts() {
  await ensureAdmin()
  const admin = await getCurrentAdmin()
  if (!admin) throw new Error('Unauthorized')

  // Run each count independently so one failing query never zeros out the rest
  const countOf = async (query: ReturnType<typeof sql>): Promise<number> => {
    try {
      const res = await db.execute(query)
      return (res as any)[0]?.count ?? 0
    } catch (error) {
      console.error('Sidebar count query failed:', error)
      return 0
    }
  }

  const [
    owners,
    pendingOwners,
    developers,
    subscribers,
    adminsCount,
    enquiries,
    blogs,
    changelogs,
    tables,
    pendingSqlRequests,
  ] = await Promise.all([
    countOf(sql`SELECT count(*)::int AS count FROM public.owners`),
    countOf(sql`SELECT count(*)::int AS count FROM public.users u INNER JOIN public.owners o ON u.id = o.id WHERE u.is_approved = false`),
    countOf(sql`SELECT count(*)::int AS count FROM public.developers`),
    countOf(sql`SELECT count(*)::int AS count FROM public.subscribers`),
    countOf(sql`SELECT count(*)::int AS count FROM public.admins`),
    countOf(sql`SELECT count(*)::int AS count FROM public.support_enquiries`),
    countOf(sql`SELECT count(*)::int AS count FROM public.blogs`),
    countOf(sql`SELECT count(*)::int AS count FROM public.changelogs`),
    countOf(sql`SELECT count(*)::int AS count FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r'`),
    admin.role === 'super_admin'
      ? countOf(sql`SELECT count(*)::int AS count FROM public.sql_query_requests WHERE status = 'pending'`)
      : Promise.resolve(0),
  ])

  return {
    success: true,
    counts: {
      owners,
      pendingOwners,
      developers,
      subscribers,
      admins: adminsCount,
      enquiries,
      blogs,
      changelogs,
      tables,
      pendingSqlRequests,
    },
  }
}

// ===== IN-HOUSE CLICK ANALYTICS (Tracker page) =====
// Reads page_visits (raw clicks) and joins to users/subscribers (conversions).
// Degrades gracefully: if page_visits doesn't exist yet, returns empty data
// instead of throwing, so the Tracker page always renders.

// Type returned by getTrackerData, one consolidated payload for the dedicated Tracker page.
export type TrackerData = {
  stats: { clicks: number; sessions: number; pageviews: number; ctaClicks: number; subscribers: number; filtered: number; noConsent: number; verifiedSince: string | null }
  series: { day: string; clicks: number }[]
  funnel: { source: string; clicks: number; conversions: number; rate: number }[]
  sources: { source: string; landings: number }[]
  campaigns: { source: string; campaign: string; landings: number }[]
  landingPages: { path: string; clicks: number }[]
  referrers: { referrer: string; clicks: number }[]
  countries: { country: string; clicks: number; conversions: number }[]
  recent: { source: string; landingPath: string | null; referrer: string | null; country: string | null; createdAt: string }[]
}

const EMPTY_TRACKER: TrackerData = {
  stats: { clicks: 0, sessions: 0, pageviews: 0, ctaClicks: 0, subscribers: 0, filtered: 0, noConsent: 0, verifiedSince: null },
  series: [], funnel: [], sources: [], campaigns: [], landingPages: [], referrers: [], countries: [], recent: [],
}

/**
 * Everything the Tracker page needs, in ONE round-trip for a given time window.
 * Reads only page_visits (+ the conversion join). Degrades to empty data if the
 * table is missing, so the page always renders.
 */
export async function getTrackerData(days = 30): Promise<{ success: boolean; data: TrackerData }> {
  await ensureAdmin()
  try {
    days = Number.isInteger(days) && days >= 1 && days <= 365 ? days : days === -1 ? -1 : 30
    const isAllTime = days === -1
    const windowSql = isAllTime
      ? sql`1=1`
      : sql`created_at >= CURRENT_DATE - (${days}::int - 1)`

    const rawCutoffSql = sql`(CURRENT_DATE - 89)`
    // Daily rollups (older than 90 days) predate page-view tracking, so none of them can be verified and they're left out.

    const marketingFilterSql = sql`COALESCE(landing_path, '/') NOT LIKE '/admin%' AND COALESCE(landing_path, '/') NOT LIKE '/actuator%' AND COALESCE(landing_path, '/') NOT LIKE '/wp-%' AND COALESCE(landing_path, '/') NOT IN ('/crusader-404-probe', '/env', '/a', '/earnings', '/escrow', '/submissions', '/notifications', '/tasks', '/settings')`

    // A visit counts only when the page's script ran in a real browser and sent a page_view for the same
    // session. Scrapers that copy a browser's user agent never run it, so they drop out here; so does
    // traffic from before 5 Dec 2026, when page views weren't recorded and bots couldn't be told apart.
    const rawHumanSql = sql`public.page_visits WHERE is_bot = false AND ${marketingFilterSql} AND ${windowSql} AND created_at::date >= ${rawCutoffSql} AND session_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.tracker_events AS verified WHERE verified.event_name = 'page_view' AND verified.session_id = page_visits.session_id)`


    const [statsRows, seriesRows, funnelRows, landingRows, referrerRows, countryRows, recentRows, campaignRows, sourceRows] = await Promise.all([
      db.execute(sql`
        SELECT
          (SELECT count(*) FROM ${rawHumanSql})::int AS clicks,
          (SELECT count(DISTINCT session_id) FROM ${rawHumanSql})::int AS sessions,
          (SELECT count(*) FROM public.subscribers WHERE ${windowSql})::int AS subscribers,
          (SELECT count(*) FROM public.subscribers WHERE ${windowSql} AND (source = 'no_consent' OR COALESCE(attribution->>'country', '') = ''))::int AS no_consent,
          ((SELECT count(*) FROM public.page_visits WHERE ${marketingFilterSql} AND ${windowSql}) - (SELECT count(*) FROM ${rawHumanSql}))::int AS filtered,
          (SELECT to_char(min(created_at), 'YYYY-MM-DD') FROM public.tracker_events WHERE event_name = 'page_view') AS verified_since,
          (SELECT count(*) FROM public.tracker_events WHERE event_name = 'page_view' AND ${windowSql})::int AS pageviews,
          (SELECT count(*) FROM public.tracker_events WHERE event_name = 'cta_click' AND ${windowSql})::int AS cta_clicks
      `),
      db.execute(sql`
        SELECT day, sum(clicks)::int AS clicks FROM (
          SELECT to_char(created_at::date, 'YYYY-MM-DD') AS day, count(*) AS clicks FROM ${rawHumanSql} GROUP BY 1
        ) d
        GROUP BY 1 ORDER BY 1 ASC
      `),
      db.execute(sql`
        WITH entry AS (
          SELECT DISTINCT ON (session_id) session_id, source, created_at
          FROM ${rawHumanSql}
          AND session_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.tracker_events AS view_event
            WHERE view_event.event_name = 'page_view'
              AND view_event.session_id = page_visits.session_id
              AND view_event.created_at >= page_visits.created_at - interval '5 seconds'
              AND view_event.created_at <= page_visits.created_at + interval '30 minutes'
          )
          AND created_at <= now() - interval '30 minutes'
          ORDER BY session_id, created_at, id
        )
        SELECT source, count(*)::int AS clicks,
          count(*) FILTER (WHERE EXISTS (
            SELECT 1 FROM public.subscribers AS subscriber
            WHERE subscriber.attribution->>'waitlist' = 'true'
              AND subscriber.attribution->>'sessionId' = entry.session_id
              AND subscriber.created_at >= entry.created_at
              AND subscriber.created_at <= entry.created_at + interval '30 minutes'
          ))::int AS conversions
        FROM entry GROUP BY source ORDER BY clicks DESC
      `),
      db.execute(sql`
        SELECT COALESCE(NULLIF(landing_path, ''), '/') AS path, count(*)::int AS clicks
        FROM ${rawHumanSql}
        GROUP BY 1 ORDER BY clicks DESC LIMIT 10
      `),
      db.execute(sql`
        SELECT 
          CASE 
            WHEN referrer LIKE '%chatgpt%' OR referrer LIKE '%openai%' THEN 'chatgpt.com'
            WHEN referrer LIKE '%reddit%' THEN 'reddit.com'
            WHEN referrer LIKE '%google%' THEN 'google.com'
            WHEN referrer LIKE '%linkedin%' THEN 'linkedin.com'
            WHEN referrer LIKE '%github%' THEN 'github.com'
            WHEN referrer LIKE '%whatsapp%' THEN 'whatsapp.com'
            WHEN referrer LIKE '%producthunt%' THEN 'producthunt.com'
            WHEN referrer LIKE '%instagram%' THEN 'instagram.com'
            WHEN referrer LIKE '%facebook%' THEN 'facebook.com'
            WHEN referrer LIKE '%yandex%' THEN 'yandex.ru'
            WHEN referrer LIKE '%bing%' THEN 'bing.com'
            ELSE regexp_replace(regexp_replace(referrer, '^https?://(www\.)?', ''), '/.*$', '')
          END AS referrer,
          count(*)::int AS clicks
        FROM ${rawHumanSql} AND referrer IS NOT NULL AND referrer <> ''
        GROUP BY 1 ORDER BY clicks DESC LIMIT 10
      `),
      db.execute(sql`
        WITH clicks_by_country AS (
          SELECT country, sum(clicks)::int AS clicks FROM (
            SELECT COALESCE(NULLIF(NULLIF(UPPER(country), ''), 'XX'), 'unknown') AS country, count(*) AS clicks FROM ${rawHumanSql} GROUP BY 1
          ) c GROUP BY 1
        ),
        conversions_by_country AS (
          -- without analytics consent a signup keeps no country
          SELECT COALESCE(NULLIF(UPPER(attribution->>'country'), ''), 'not shared') AS country, count(*)::int AS conversions
          FROM public.subscribers
          WHERE ${isAllTime ? sql`1=1` : sql`created_at >= CURRENT_DATE - (${days}::int - 1)`}
          GROUP BY 1
        ),
        conv_totals AS (
          SELECT country, sum(conversions)::int AS conversions FROM conversions_by_country GROUP BY 1
        )
        SELECT
          COALESCE(c.country, v.country) AS country,
          COALESCE(c.clicks, 0)::int AS clicks,
          COALESCE(v.conversions, 0)::int AS conversions
        FROM clicks_by_country c
        FULL OUTER JOIN conv_totals v ON v.country = c.country
        ORDER BY clicks DESC
      `),
      db.execute(sql`
        SELECT 
          source, 
          landing_path, 
          referrer, 
          country, 
          user_agent_snippet,
          to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at_iso,
          EXTRACT(EPOCH FROM created_at) * 1000 AS created_at_epoch
        FROM ${rawHumanSql}
        ORDER BY created_at DESC LIMIT 25
      `),
      db.execute(sql`
        SELECT source, campaign, count(*)::int AS landings
        FROM ${rawHumanSql} AND campaign IS NOT NULL AND campaign <> ''
        GROUP BY source, campaign ORDER BY landings DESC, source, campaign
      `),
      db.execute(sql`
        SELECT source, sum(landings)::int AS landings FROM (
          SELECT source, count(*) AS landings FROM ${rawHumanSql} GROUP BY 1
        ) AS counts GROUP BY 1 ORDER BY landings DESC, source
      `),
    ])

    const s = (statsRows as any[])[0] || {}
    const funnel = (funnelRows as any[]).map((r) => {
      const clicks = Number(r.clicks), conversions = Number(r.conversions)
      return { source: r.source as string, clicks, conversions, rate: clicks > 0 ? Math.round((conversions / clicks) * 1000) / 10 : 0 }
    })
    const data: TrackerData = {
      stats: {
        clicks: Number(s.clicks || 0),
        sessions: Number(s.sessions || 0),
        subscribers: Number(s.subscribers || 0),
        pageviews: Number(s.pageviews || 0),
        ctaClicks: Number(s.cta_clicks || 0),
        filtered: Math.max(0, Number(s.filtered || 0)),
        noConsent: Number(s.no_consent || 0),
        verifiedSince: (s.verified_since as string) || null,
      },
      sources: (sourceRows as any[]).map((r) => ({ source: r.source as string, landings: Number(r.landings) })),
      campaigns: (campaignRows as any[]).map((r) => ({
        source: r.source as string, campaign: r.campaign as string, landings: Number(r.landings),
      })),
      series: (seriesRows as any[]).map((r) => ({ day: r.day as string, clicks: Number(r.clicks) })),
      funnel,
      landingPages: (landingRows as any[]).map((r) => ({ path: r.path as string, clicks: Number(r.clicks) })),
      referrers: (referrerRows as any[]).map((r) => ({ referrer: r.referrer as string, clicks: Number(r.clicks) })),
      countries: (countryRows as any[]).map((r) => ({ country: r.country as string, clicks: Number(r.clicks), conversions: Number(r.conversions) })),
      recent: (recentRows as any[]).map((r) => {
        let createdAtIso = r.created_at_iso as string
        if (!createdAtIso && r.created_at_epoch) {
          createdAtIso = new Date(Number(r.created_at_epoch)).toISOString()
        } else if (!createdAtIso && r.created_at) {
          const str = String(r.created_at).trim()
          createdAtIso = str.endsWith('Z') ? str : (str.replace(' ', 'T') + 'Z')
        }
        const refStr = (r.referrer as string) || ''
        const uaStr = (r.user_agent_snippet as string) || ''
        let src = (r.source as string) || 'direct'
        if (src === 'direct' && refStr && /google|bing|yahoo|duckduckgo|brave|ecosia|baidu|startpage|kagi/i.test(refStr)) {
          src = 'organic'
        } else if (src === 'direct' && !refStr && uaStr) {
          const uaLower = uaStr.toLowerCase()
          if (uaLower.includes('whatsapp') || uaLower.includes('wa.me')) src = 'whatsapp'
          else if (uaLower.includes('instagram')) src = 'instagram'
          else if (uaLower.includes('linkedin')) src = 'linkedin'
          else if (uaLower.includes('fban') || uaLower.includes('fbav')) src = 'facebook'
          else if (uaLower.includes('telegram')) src = 'telegram'
          else if (uaLower.includes('twitter') || uaLower.includes('tweetie')) src = 'twitter'
          else if (uaLower.includes('discord')) src = 'discord'
          else if (uaLower.includes('slack')) src = 'slack'
          else if (uaLower.includes('threads')) src = 'threads'
          else if (uaLower.includes('tiktok') || uaLower.includes('bytedance')) src = 'tiktok'
        }
        return {
          source: src,
          landingPath: (r.landing_path as string) ?? null,
          referrer: (r.referrer as string) ?? null,
          country: (r.country as string) ?? null,
          createdAt: createdAtIso || new Date().toISOString(),
        }
      }),
    }
    return { success: true, data }
  } catch (error) {
    console.error('getTrackerData failed:', error)
    return { success: false, data: EMPTY_TRACKER }
  }
}

// ===== CRAWLER & BOT INTELLIGENCE =====

export type CrawlerIntelligenceData = {
  summary: {
    totalBotHits: number
    aiAgentHits: number
    searchEngineHits: number
    scannerHits: number
    socialPreviewHits: number
    uptimeMonitorHits: number
  }
  categoryBreakdown: { category: string; count: number; percentage: number }[]
  topCrawlers: { name: string; category: string; count: number }[]
  topProbedPaths: { path: string; count: number }[]
  dailySeries: { day: string; ai: number; search: number; scanner: number; other: number }[]
  recentBotVisits: {
    botName: string | null
    botCategory: string | null
    landingPath: string | null
    userAgentSnippet: string | null
    createdAt: string
  }[]
}

const EMPTY_CRAWLER_INTEL: CrawlerIntelligenceData = {
  summary: {
    totalBotHits: 0,
    aiAgentHits: 0,
    searchEngineHits: 0,
    scannerHits: 0,
    socialPreviewHits: 0,
    uptimeMonitorHits: 0,
  },
  categoryBreakdown: [],
  topCrawlers: [],
  topProbedPaths: [],
  dailySeries: [],
  recentBotVisits: [],
}

export async function getCrawlerIntelligenceData(days = 14): Promise<{ success: boolean; data: CrawlerIntelligenceData }> {
  await ensureAdmin()
  try {
    const isAllTime = days === -1
    const rollupDateSql = isAllTime ? sql`1=1` : sql`date >= current_date - (${days} || ' days')::interval`
    const rawDateSql = isAllTime ? sql`1=1` : sql`created_at >= now() - (${days} || ' days')::interval`

    const [categoryRows, topCrawlersRows, probedPathsRows, seriesRows, recentRows] = await Promise.all([
      db.execute(sql`
        SELECT COALESCE(bot_category, 'other') AS category, sum(visit_count)::int AS count
        FROM public.analytics_daily_rollups
        WHERE is_bot = true AND ${rollupDateSql}
        GROUP BY 1 ORDER BY count DESC
      `),
      db.execute(sql`
        SELECT COALESCE(bot_name, 'Unknown') AS name, COALESCE(bot_category, 'other') AS category, sum(visit_count)::int AS count
        FROM public.analytics_daily_rollups
        WHERE is_bot = true AND ${rollupDateSql}
        GROUP BY 1, 2 ORDER BY count DESC LIMIT 15
      `),
      db.execute(sql`
        SELECT landing_path AS path, count(*)::int AS count
        FROM public.page_visits
        WHERE is_bot = true AND ${rawDateSql}
        GROUP BY 1 ORDER BY count DESC LIMIT 15
      `),
      db.execute(sql`
        SELECT 
          to_char(date, 'YYYY-MM-DD') AS day,
          sum(CASE WHEN bot_category = 'ai_agent' THEN visit_count ELSE 0 END)::int AS ai,
          sum(CASE WHEN bot_category = 'search_engine' THEN visit_count ELSE 0 END)::int AS search,
          sum(CASE WHEN bot_category = 'malicious_scanner' THEN visit_count ELSE 0 END)::int AS scanner,
          sum(CASE WHEN bot_category NOT IN ('ai_agent', 'search_engine', 'malicious_scanner') THEN visit_count ELSE 0 END)::int AS other
        FROM public.analytics_daily_rollups
        WHERE is_bot = true AND ${rollupDateSql}
        GROUP BY 1 ORDER BY 1 ASC
      `),
      db.execute(sql`
        SELECT 
          bot_name, 
          bot_category, 
          landing_path, 
          user_agent_snippet, 
          to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at_iso
        FROM public.page_visits
        WHERE is_bot = true AND ${rawDateSql}
        ORDER BY created_at DESC LIMIT 50
      `),
    ])

    const catList = (categoryRows as any[]).map(r => ({
      category: String(r.category),
      count: Number(r.count || 0)
    }))

    const totalBotHits = catList.reduce((acc, cur) => acc + cur.count, 0)
    const categoryBreakdown = catList.map(c => ({
      ...c,
      percentage: totalBotHits > 0 ? Math.round((c.count / totalBotHits) * 1000) / 10 : 0
    }))

    const summary = {
      totalBotHits,
      aiAgentHits: catList.find(c => c.category === 'ai_agent')?.count || 0,
      searchEngineHits: catList.find(c => c.category === 'search_engine')?.count || 0,
      scannerHits: catList.find(c => c.category === 'malicious_scanner')?.count || 0,
      socialPreviewHits: catList.find(c => c.category === 'social_preview')?.count || 0,
      uptimeMonitorHits: catList.find(c => c.category === 'uptime_monitor')?.count || 0,
    }

    const data: CrawlerIntelligenceData = {
      summary,
      categoryBreakdown,
      topCrawlers: (topCrawlersRows as any[]).map(r => ({
        name: String(r.name),
        category: String(r.category),
        count: Number(r.count || 0)
      })),
      topProbedPaths: (probedPathsRows as any[]).map(r => ({
        path: String(r.path || '/'),
        count: Number(r.count || 0)
      })),
      dailySeries: (seriesRows as any[]).map(r => ({
        day: String(r.day),
        ai: Number(r.ai || 0),
        search: Number(r.search || 0),
        scanner: Number(r.scanner || 0),
        other: Number(r.other || 0),
      })),
      recentBotVisits: (recentRows as any[]).map(r => ({
        botName: r.bot_name ? String(r.bot_name) : null,
        botCategory: r.bot_category ? String(r.bot_category) : null,
        landingPath: r.landing_path ? String(r.landing_path) : null,
        userAgentSnippet: r.user_agent_snippet ? String(r.user_agent_snippet) : null,
        createdAt: String(r.created_at_iso || new Date().toISOString())
      }))
    }

    return { success: true, data }
  } catch (error) {
    console.error('getCrawlerIntelligenceData failed:', error)
    return { success: false, data: EMPTY_CRAWLER_INTEL }
  }
}


