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
import { isAuthorizedCron } from '@/lib/cron-auth'
import { db } from '@/lib/db'
import { sql } from 'drizzle-orm'
import { logAudit } from '@/lib/actions/audit-actions'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // Rebuild whole days so the oldest day is never overwritten with a
    // partial count and reattributed visits don't leave stale source buckets.
    await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('forke.analytics_daily_rollups'))`)
      await tx.execute(sql`
        DELETE FROM analytics_daily_rollups
        WHERE date >= CURRENT_DATE - 3
      `)
      await tx.execute(sql`
        INSERT INTO analytics_daily_rollups (date, page_group, source, country, is_bot, bot_category, bot_name, visit_count, unique_sessions)
        SELECT
          DATE(created_at) as date,
          CASE
            WHEN landing_path = '/' THEN 'home'
            WHEN landing_path LIKE '/docs%' THEN 'docs'
            WHEN landing_path LIKE '/pricing%' THEN 'pricing'
            WHEN landing_path LIKE '/checkout%' THEN 'checkout'
            WHEN landing_path LIKE '/blog%' THEN 'blog'
            WHEN bot_category = 'malicious_scanner' THEN 'scanner_probe'
            WHEN landing_path LIKE '/robots.txt%' OR landing_path LIKE '/sitemap%' THEN 'meta'
            ELSE 'profile'
          END as page_group,
          CASE
            WHEN is_bot THEN COALESCE(source, 'direct')
            WHEN COALESCE(NULLIF(source, ''), 'direct') <> 'direct' THEN source
            WHEN referrer ~* 'google|bing|yahoo|duckduckgo|brave|ecosia|baidu|startpage|kagi' THEN 'organic'
            WHEN user_agent_snippet ~* '(whatsapp|wa\.me)' THEN 'whatsapp'
            WHEN user_agent_snippet ~* 'instagram' THEN 'instagram'
            WHEN user_agent_snippet ~* 'linkedin' THEN 'linkedin'
            WHEN user_agent_snippet ~* '(fban|fbav|fb_iab|fbios|fb4a)' THEN 'facebook'
            WHEN user_agent_snippet ~* 'telegram' THEN 'telegram'
            WHEN user_agent_snippet ~* '(twitter|tweetie)' THEN 'twitter'
            WHEN user_agent_snippet ~* 'discord' THEN 'discord'
            WHEN user_agent_snippet ~* 'slack' THEN 'slack'
            WHEN user_agent_snippet ~* 'threads' THEN 'threads'
            WHEN user_agent_snippet ~* '(tiktok|bytedance)' THEN 'tiktok'
            ELSE 'direct'
          END as source,
          COALESCE(country, 'XX') as country,
          is_bot,
          bot_category,
          bot_name,
          COUNT(*) as visit_count,
          COUNT(DISTINCT COALESCE(session_id, id::text)) as unique_sessions
        FROM page_visits
        WHERE created_at >= CURRENT_DATE - 3
        GROUP BY 1, 2, 3, 4, 5, 6, 7
        ON CONFLICT (date, page_group, source, country, is_bot, bot_category, bot_name)
        DO UPDATE SET
          visit_count = EXCLUDED.visit_count,
          unique_sessions = EXCLUDED.unique_sessions;
      `)
    })

    // 2. Purge raw bot visits older than 14 days
    const botPurge = await db.execute(sql`
      DELETE FROM page_visits 
      WHERE is_bot = true AND created_at < NOW() - INTERVAL '14 days'
    `)

    // 3. Purge raw human visits older than 90 days
    const humanPurge = await db.execute(sql`
      DELETE FROM page_visits 
      WHERE is_bot = false AND created_at < NOW() - INTERVAL '90 days'
    `)

    await db.execute(sql`DELETE FROM tracker_events WHERE created_at < CURRENT_DATE - 89`)

    await logAudit({
      category: 'system',
      action: 'system.analytics_maintenance_cron',
      target: 'Rolled up recent visits into analytics_daily_rollups and enforced tiered retention (14-day bots, 90-day humans)',
    })

    return NextResponse.json({
      success: true,
      message: 'Analytics maintenance executed: rollups refreshed and tiered retention applied.',
    })
  } catch (error: any) {
    console.error('Analytics maintenance error:', error)
    return NextResponse.json({ success: false, error: error.message || 'Maintenance failed' }, { status: 500 })
  }
}
