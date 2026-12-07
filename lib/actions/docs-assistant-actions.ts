'use server'

/**
 * @fileoverview Forke Platform - Docs AI assistant usage, cost and AWS credits
 * @copyright (c) 2026 Forke Inc. (https://www.forke.space/)
 *
 * Source-Available License (Non-Commercial / Fair Source).
 * This source code is open for inspection, learning, and personal development.
 * Commercial use, hosting, or resale as a paid service without an explicit
 * commercial license from Forke Inc. is strictly prohibited.
 */

import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { isAdminAuthenticated } from '@/lib/admin-actions'

/**
 * The Go backend writes docs_search_events (one row per question) and docs_search_state
 * (index + AWS Free plan). This page only reads them.
 */

// Bedrock list prices per million tokens (input, output). Estimates only; AWS bills from its own meter.
const PRICES: Record<string, [number, number]> = {
  'amazon.nova-lite-v1:0': [0.06, 0.24],
  'amazon.nova-micro-v1:0': [0.035, 0.14],
  'amazon.nova-2-lite-v1:0': [0.3, 2.5],
  'amazon.nova-pro-v1:0': [0.8, 3.2],
}
const costOf = (model: string, input: number, output: number) => {
  const [i, o] = PRICES[model] ?? PRICES['amazon.nova-lite-v1:0']
  return (input * i + output * o) / 1e6
}

export type DocsAssistantState = {
  ready: boolean
  chunks: number
  pages: number
  refreshedAt: string | null
  refreshError: string
  refreshErrorAt: string | null
  models: string[]
  planType: string
  planStatus: string
  creditsUsd: number | null
  planExpiresAt: string | null
  planCheckedAt: string | null
  planError: string
}

export type DocsAssistantOverview = {
  setUp: boolean
  state: DocsAssistantState | null
  days: number
  totals: { questions: number; answer: number; abstain: number; clarify: number; smalltalk: number; error: number; inputTokens: number; outputTokens: number; costUsd: number; avgMs: number; p95Ms: number; followUps: number; helpful: number; unhelpful: number; cached: number }
  byModel: { model: string; answers: number; inputTokens: number; outputTokens: number; costUsd: number }[]
  daily: { day: string; answer: number; declined: number; error: number; costUsd: number }[]
  topPages: { url: string; count: number }[]
  unanswered: { at: string; status: string; question: string; page: string }[]
  unhelpful: { at: string; question: string; model: string }[]
  recent: { at: string; status: string; question: string; ms: number; sources: number; model: string }[]
}

type Row = Record<string, unknown>
const rows = (r: unknown): Row[] => ((r as { rows?: Row[] })?.rows ?? (r as Row[])) as Row[]
const num = (v: unknown) => (v == null ? 0 : Number(v))
const iso = (v: unknown) => (v == null ? null : new Date(v as string).toISOString())

export async function getDocsAssistantAction(days = 30): Promise<{ success: boolean; data?: DocsAssistantOverview; error?: string }> {
  if (!(await isAdminAuthenticated())) return { success: false, error: 'Unauthorized' }
  const range = [1, 7, 30, 90].includes(days) ? days : 30
  const empty: DocsAssistantOverview = {
    setUp: false, state: null, days: range,
    totals: { questions: 0, answer: 0, abstain: 0, clarify: 0, smalltalk: 0, error: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, avgMs: 0, p95Ms: 0, followUps: 0, helpful: 0, unhelpful: 0, cached: 0 },
    byModel: [], daily: [], topPages: [], unanswered: [], unhelpful: [], recent: [],
  }
  try {
    const exists = rows(await db.execute(sql`SELECT to_regclass('public.docs_search_events') IS NOT NULL AS ok`))[0]
    if (!exists?.ok) return { success: true, data: empty }

    const since = sql`now() - make_interval(days => ${range})`
    const hasFeedback = rows(await db.execute(sql`SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'docs_search_events' AND column_name = 'feedback') AS ok`))[0]?.ok === true
    const [stateRes, totalsRes, modelRes, dailyRes, pagesRes, unansweredRes, recentRes, unhelpfulRes] = await Promise.all([
      db.execute(sql`SELECT * FROM docs_search_state WHERE id = 1`),
      db.execute(sql`SELECT count(*) AS questions,
          count(*) FILTER (WHERE status = 'answer') AS answer,
          count(*) FILTER (WHERE status = 'abstain') AS abstain,
          count(*) FILTER (WHERE status = 'clarify') AS clarify,
          count(*) FILTER (WHERE status = 'smalltalk') AS smalltalk,
          count(*) FILTER (WHERE status = 'error') AS error,
          count(*) FILTER (WHERE turns > 0) AS follow_ups,
          ${hasFeedback ? sql`count(*) FILTER (WHERE feedback = 1) AS helpful, count(*) FILTER (WHERE feedback = -1) AS unhelpful, count(*) FILTER (WHERE cached) AS cached,` : sql`0 AS helpful, 0 AS unhelpful, 0 AS cached,`}
          coalesce(avg(latency_ms) FILTER (WHERE status IN ('answer','abstain','clarify')), 0) AS avg_ms,
          coalesce(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms) FILTER (WHERE status IN ('answer','abstain','clarify')), 0) AS p95_ms
        FROM docs_search_events WHERE created_at >= ${since}`),
      db.execute(sql`SELECT model, count(*) AS answers, sum(input_tokens) AS input_tokens, sum(output_tokens) AS output_tokens
        FROM docs_search_events WHERE created_at >= ${since} AND model <> '' GROUP BY model ORDER BY answers DESC`),
      db.execute(sql`SELECT to_char(date_trunc('day', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day, model,
          count(*) FILTER (WHERE status = 'answer') AS answer,
          count(*) FILTER (WHERE status IN ('abstain','clarify')) AS declined,
          count(*) FILTER (WHERE status = 'error') AS error,
          sum(input_tokens) AS input_tokens, sum(output_tokens) AS output_tokens
        FROM docs_search_events WHERE created_at >= ${since} GROUP BY 1, 2 ORDER BY 1`),
      db.execute(sql`SELECT url, count(*) AS count FROM docs_search_events, unnest(sources) AS url
        WHERE created_at >= ${since} GROUP BY url ORDER BY count DESC LIMIT 10`),
      db.execute(sql`SELECT created_at, status, question, page FROM docs_search_events
        WHERE created_at >= ${since} AND status IN ('abstain','clarify') AND question <> '' ORDER BY created_at DESC LIMIT 25`),
      db.execute(sql`SELECT created_at, status, question, latency_ms, cardinality(sources) AS sources, model FROM docs_search_events
        ORDER BY created_at DESC LIMIT 30`),
      hasFeedback
        ? db.execute(sql`SELECT created_at, question, model FROM docs_search_events WHERE created_at >= ${since} AND feedback = -1 ORDER BY created_at DESC LIMIT 25`)
        : Promise.resolve([]),
    ])

    const s = rows(stateRes)[0]
    const state: DocsAssistantState | null = s ? {
      ready: Boolean(s.ready), chunks: num(s.chunks), pages: num(s.pages),
      refreshedAt: iso(s.refreshed_at), refreshError: String(s.refresh_error ?? ''), refreshErrorAt: iso(s.refresh_error_at),
      models: String(s.models ?? '').split(/\s+/).filter(Boolean),
      planType: String(s.plan_type ?? ''), planStatus: String(s.plan_status ?? ''),
      creditsUsd: s.credits_usd == null ? null : Number(s.credits_usd),
      planExpiresAt: iso(s.plan_expires_at), planCheckedAt: iso(s.plan_checked_at), planError: String(s.plan_error ?? ''),
    } : null

    const byModel = rows(modelRes).map((r) => {
      const model = String(r.model), input = num(r.input_tokens), output = num(r.output_tokens)
      return { model, answers: num(r.answers), inputTokens: input, outputTokens: output, costUsd: costOf(model, input, output) }
    })
    const t = rows(totalsRes)[0] ?? {}
    const dailyMap = new Map<string, DocsAssistantOverview['daily'][number]>()
    for (const r of rows(dailyRes)) {
      const day = String(r.day)
      const d = dailyMap.get(day) ?? { day, answer: 0, declined: 0, error: 0, costUsd: 0 }
      d.answer += num(r.answer); d.declined += num(r.declined); d.error += num(r.error)
      if (r.model) d.costUsd += costOf(String(r.model), num(r.input_tokens), num(r.output_tokens))
      dailyMap.set(day, d)
    }
    // one bar per day, including quiet days
    const daily: DocsAssistantOverview['daily'] = []
    for (let i = range - 1; i >= 0; i--) {
      const day = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10)
      daily.push(dailyMap.get(day) ?? { day, answer: 0, declined: 0, error: 0, costUsd: 0 })
    }

    return {
      success: true,
      data: {
        setUp: true, state, days: range,
        totals: {
          questions: num(t.questions), answer: num(t.answer), abstain: num(t.abstain), clarify: num(t.clarify), smalltalk: num(t.smalltalk), error: num(t.error),
          followUps: num(t.follow_ups), helpful: num(t.helpful), unhelpful: num(t.unhelpful), cached: num(t.cached),
          inputTokens: byModel.reduce((a, m) => a + m.inputTokens, 0), outputTokens: byModel.reduce((a, m) => a + m.outputTokens, 0),
          costUsd: byModel.reduce((a, m) => a + m.costUsd, 0), avgMs: Math.round(num(t.avg_ms)), p95Ms: Math.round(num(t.p95_ms)),
        },
        byModel, daily,
        topPages: rows(pagesRes).map((r) => ({ url: String(r.url), count: num(r.count) })),
        unanswered: rows(unansweredRes).map((r) => ({ at: iso(r.created_at)!, status: String(r.status), question: String(r.question), page: String(r.page ?? '') })),
        unhelpful: rows(unhelpfulRes).map((r) => ({ at: iso(r.created_at)!, question: String(r.question), model: String(r.model ?? '') })),
        recent: rows(recentRes).map((r) => ({ at: iso(r.created_at)!, status: String(r.status), question: String(r.question), ms: num(r.latency_ms), sources: num(r.sources), model: String(r.model) })),
      },
    }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Could not load the docs assistant data' }
  }
}
