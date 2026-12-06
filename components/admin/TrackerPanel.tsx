'use client'

/**
 * @fileoverview Forke Platform
 * @copyright (c) 2026 Forke Inc. (https://www.forke.space/)
 *
 * Source-Available License (Non-Commercial / Fair Source).
 * This source code is open for inspection, learning, and personal development.
 * Commercial use, hosting, or resale as a paid service without an explicit
 * commercial license from Forke Inc. is strictly prohibited.
 */

import React, { useCallback, useEffect, useState, useMemo, useRef } from 'react'
import { MousePointerClick, Users, Target, FileText, ExternalLink, RefreshCw, ChevronLeft, ChevronRight, Radar, LineChart, ShieldOff } from 'lucide-react'
import { getTrackerData, getSignupSourceBreakdown, type TrackerData } from '@/lib/admin-dashboard-actions'
import { getMailActivationAction } from '@/lib/actions/mail-users-actions'
import { Skeleton } from '@/components/ui/Skeleton'
import { cn } from '@/lib/utils/cn'
import WorldHeatmap, { countryName } from '@/components/admin/WorldHeatmap'
import CrawlerIntelligenceView from '@/components/admin/CrawlerIntelligenceView'

const RANGES: { label: string; days: number }[] = [
  { label: '7d', days: 7 },
  { label: '14d', days: 14 },
  { label: '30d', days: 30 },
  { label: '90d', days: 90 },
  { label: 'all', days: -1 },
]

const EMPTY: TrackerData = {
  stats: { clicks: 0, sessions: 0, pageviews: 0, ctaClicks: 0, subscribers: 0, filtered: 0, noConsent: 0, verifiedSince: null },
  series: [], funnel: [], sources: [], campaigns: [], landingPages: [], referrers: [], countries: [], recent: [],
}

/** Shorten a referrer/URL to host + truncated path for compact display. */
function shortUrl(url: string): string {
  try {
    const u = new URL(url)
    const tail = (u.pathname + u.search).replace(/\/$/, '')
    return u.host + (tail && tail !== '/' ? tail.slice(0, 24) : '')
  } catch {
    return url.slice(0, 36)
  }
}

function parseDate(iso: string | Date | null | undefined): Date | null {
  if (!iso) return null
  if (iso instanceof Date) return isNaN(iso.getTime()) ? null : iso
  let str = String(iso).trim()
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(str)) {
    str = str.replace(' ', 'T') + 'Z'
  }
  const d = new Date(str)
  return isNaN(d.getTime()) ? null : d
}

function timeAgo(iso: string): string {
  const d = parseDate(iso)
  if (!d) return '-'
  const diff = Date.now() - d.getTime()
  if (diff < 0) return 'just now'
  const s = Math.floor(diff / 1000)
  if (s < 60) return `${Math.max(1, s)}s ago`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

function formatLocalDateTime(iso: string | Date | null | undefined): string {
  const d = parseDate(iso)
  if (!d) return '-'
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(d)
  } catch {
    return String(iso)
  }
}

function formatLocalTimeOnly(iso: string | Date | null | undefined): string {
  const d = parseDate(iso)
  if (!d) return '-'
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(d)
  } catch {
    return String(iso)
  }
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] p-5">
      <div className="mb-4">
        <h3 className="text-sm font-medium text-white">{title}</h3>
        {subtitle && <p className="text-xs text-[var(--color-text-muted)] mt-0.5">{subtitle}</p>}
      </div>
      {children}
    </div>
  )
}

/** Small "Show all (N) / Show less" toggle, shared by the lists below to cap page size. */
function ShowMoreToggle({ expanded, total, onToggle }: { expanded: boolean; total: number; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      className="mt-3 w-full text-[11px] font-mono text-[var(--color-text-muted)] hover:text-white transition-colors py-1.5 rounded-md border border-[var(--color-border)] hover:bg-white/[0.03]"
    >
      {expanded ? 'Show less' : `Show all (${total})`}
    </button>
  )
}

/**
 * A simple horizontal-bar list (label · bar · count). Caps rows at `limit` with a
 * "Show all" toggle so a long breakdown never blows up the panel height.
 */
function BarList({
  rows,
  emptyHint,
  limit = 8,
}: {
  rows: { label: string; count: number; title?: string }[]
  emptyHint: string
  limit?: number
}) {
  const [expanded, setExpanded] = useState(false)
  if (rows.length === 0) {
    return <p className="text-xs text-[var(--color-text-muted)] py-4 text-center">{emptyHint}</p>
  }
  const max = Math.max(...rows.map((r) => r.count), 1)
  const visible = expanded ? rows : rows.slice(0, limit)
  return (
    <div>
      <div className="space-y-2.5">
        {visible.map((r, i) => (
          <div key={`${r.label}-${i}`} className="flex items-center gap-3">
            <span className="w-40 shrink-0 text-xs font-mono text-white/70 truncate" title={r.title || r.label}>{r.label}</span>
            <div className="flex-grow h-2 rounded-full bg-white/[0.04] overflow-hidden">
              <div className="h-full rounded-full bg-accent/70" style={{ width: `${(r.count / max) * 100}%` }} />
            </div>
            <span className="min-w-12 shrink-0 text-right text-xs font-mono tabular-nums text-white/80">{r.count.toLocaleString()}</span>
          </div>
        ))}
      </div>
      {rows.length > limit && (
        <ShowMoreToggle expanded={expanded} total={rows.length} onToggle={() => setExpanded((v) => !v)} />
      )}
    </div>
  )
}

const RECENT_PAGE_SIZE = 8
const LIST_PAGE_SIZE = 10

function PagedBarRows({
  rows,
  renderRow,
}: {
  rows: React.ReactNode[]
  renderRow?: never
}) {
  const [page, setPage] = useState(0)
  const totalPages = Math.ceil(rows.length / LIST_PAGE_SIZE)
  const p = Math.min(page, totalPages - 1)
  const slice = rows.slice(p * LIST_PAGE_SIZE, p * LIST_PAGE_SIZE + LIST_PAGE_SIZE)
  return (
    <div>
      <div className="space-y-2.5">{slice}</div>
      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-3 pt-3 border-t border-[var(--color-border)]">
          <p className="text-[11px] font-mono text-[var(--color-text-muted)]">
            Showing <span className="text-white">{p * LIST_PAGE_SIZE + 1}</span>–
            <span className="text-white">{Math.min((p + 1) * LIST_PAGE_SIZE, rows.length)}</span> of{' '}
            <span className="text-white">{rows.length}</span>
          </p>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPage((x) => Math.max(0, x - 1))}
              disabled={p === 0}
              className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--color-border)] text-[var(--color-text-muted)] transition-colors hover:text-white disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
              title="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-1.5 font-mono text-[11px] text-white select-none">
              {p + 1} / {totalPages}
            </span>
            <button
              onClick={() => setPage((x) => Math.min(totalPages - 1, x + 1))}
              disabled={p >= totalPages - 1}
              className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--color-border)] text-[var(--color-text-muted)] transition-colors hover:text-white disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
              title="Next page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function FunnelCard({ funnel }: { funnel: { source: string; clicks: number; conversions: number; rate: number }[] }) {
  const [expanded, setExpanded] = useState(false)
  const title = 'Landing to waitlist signup'
  const subtitle = 'Tracked sessions with a pageview and a full 30-minute window. Signups are linked to the same session. History is limited to retained data.'
  if (funnel.length === 0)
    return (
      <Card title={title} subtitle={subtitle}>
        <p className="text-xs text-[var(--color-text-muted)] py-4 text-center">No source data yet.</p>
      </Card>
    )
  const maxValue = Math.max(...funnel.map((f) => Math.max(f.clicks, f.conversions)), 1)
  const visible = expanded ? funnel : funnel.slice(0, LIST_PAGE_SIZE)
  return (
    <Card title={title} subtitle={subtitle}>
      <div className="@container">
        <div
          role="table"
          aria-label={title}
          className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] @[460px]:grid-cols-[6rem_minmax(4rem,1fr)_auto_auto_auto] items-center gap-x-3 @[540px]:gap-x-4 gap-y-3 @[460px]:gap-y-2.5"
        >
          <div
            role="row"
            className="col-span-full grid grid-cols-subgrid items-center pb-2 border-b border-[var(--color-border)]/70 font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#5f5c5a]"
          >
            <span role="columnheader">Source</span>
            <span className="hidden @[460px]:block" aria-hidden="true" />
            <span role="columnheader" className="text-right">Visits</span>
            <span role="columnheader" className="text-right">Signups</span>
            <span role="columnheader" className="text-right">Rate</span>
          </div>
          {visible.map((f) => {
            const trustworthy = f.clicks > 0 && f.conversions <= f.clicks
            return (
              <div key={f.source} role="row" className="col-span-full grid grid-cols-subgrid items-center gap-y-1.5">
                <span role="rowheader" className="truncate text-xs font-mono text-white/75" title={f.source}>
                  {f.source}
                </span>
                <div
                  aria-hidden="true"
                  className="col-span-full row-start-2 @[460px]:col-span-1 @[460px]:row-start-auto relative h-2 overflow-hidden rounded-[2px] bg-white/[0.04]"
                >
                  <div className="h-full rounded-[2px] bg-white/15" style={{ width: `${(f.clicks / maxValue) * 100}%` }} />
                  <div
                    className="absolute inset-y-0 left-0 rounded-[2px] bg-accent/80"
                    style={{ width: `${(Math.min(f.conversions, f.clicks || f.conversions) / maxValue) * 100}%` }}
                  />
                </div>
                <span role="cell" className="text-right text-xs font-mono tabular-nums text-white/85">
                  {f.clicks.toLocaleString()}
                </span>
                <span role="cell" className="text-right text-xs font-mono tabular-nums text-accent-text">
                  {f.conversions.toLocaleString()}
                </span>
                <span
                  role="cell"
                  className="text-right text-xs font-mono tabular-nums text-[var(--color-text-muted)]"
                  title={trustworthy ? undefined : 'Visits from this source were not fully recorded, so no rate is shown'}
                >
                  {trustworthy ? `${f.rate.toFixed(1)}%` : '-'}
                </span>
              </div>
            )
          })}
        </div>
      </div>
      {funnel.length > LIST_PAGE_SIZE && (
        <ShowMoreToggle expanded={expanded} total={funnel.length} onToggle={() => setExpanded((v) => !v)} />
      )}

    </Card>
  )
}

function SignupSourceCard({
  signupSources,
  signupTotal,
}: {
  signupSources: { source: string; count: number }[]
  signupTotal: number
}) {
  const max = Math.max(...signupSources.map((s) => s.count), 1)
  const rows = signupSources.map((s) => {
    const pct = signupTotal > 0 ? Math.round((s.count / signupTotal) * 1000) / 10 : 0
    return (
      <div key={s.source} className="flex items-center gap-3">
        <span className="w-28 shrink-0 text-xs font-mono text-white/70 truncate" title={s.source}>{s.source}</span>
        <div className="flex-grow h-2 rounded-full bg-white/[0.04] overflow-hidden">
          <div className="h-full rounded-full bg-accent/70" style={{ width: `${(s.count / max) * 100}%` }} />
        </div>
        <div className="w-28 shrink-0 flex items-center justify-end gap-2 text-xs font-mono tabular-nums">
          <span className="text-white/85">{s.count.toLocaleString()}</span>
          <span className="w-14 text-right text-[var(--color-text-muted)]">{pct.toFixed(1)}%</span>
        </div>
      </div>
    )
  })
  return (
    <Card
      title="Subscribers by source (all-time)"
      subtitle="Every waitlist subscriber, grouped by channel. These are confirmed conversions: click data wasn't recorded before the tracker, so no rate is shown here."
    >
      <div className="flex items-baseline gap-2 mb-4">
        <span className="text-2xl font-mono text-white">{signupTotal.toLocaleString()}</span>
        <span className="text-xs text-[var(--color-text-muted)]">total subscribers · {signupSources.length} channels</span>
      </div>
      <PagedBarRows rows={rows} />
    </Card>
  )
}

export default function TrackerPanel() {
  const [activeTab, setActiveTab] = useState<'traffic' | 'crawlers'>('traffic')
  const [days, setDays] = useState(30)
  const [data, setData] = useState<TrackerData>(EMPTY)
  const [isLoading, setIsLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [campaignSource, setCampaignSource] = useState('')
  const loadVersion = useRef(0)
  // All-time signups by source (real conversions, predates the click tracker).
  const [mailActivation, setMailActivation] = useState<{ joined: number; activated: number } | null>(null)
  const [mailActivationLoaded, setMailActivationLoaded] = useState(false)
  useEffect(() => {
    let active = true
    getMailActivationAction().then((result) => {
      if (active) setMailActivation(result)
    }).catch(() => {}).finally(() => {
      if (active) setMailActivationLoaded(true)
    })
    return () => { active = false }
  }, [])
  const [signupSources, setSignupSources] = useState<{ source: string; count: number }[]>([])
  const [signupTotal, setSignupTotal] = useState(0)
  // Recent-clicks feed pagination (data is already capped to 25 rows server-side).
  const [recentPage, setRecentPage] = useState(0)
  // Instant hover tooltip for the clicks-over-time bars (native title has ~1s delay).
  const [hoverBar, setHoverBar] = useState<{ day: string; clicks: number; x: number } | null>(null)

  const load = useCallback(async (d: number) => {
    const version = ++loadVersion.current
    setIsLoading(true)
    setLoadFailed(false)
    setRecentPage(0) // reset feed paging whenever the range changes
    try {
      const res = await getTrackerData(d)
      if (version !== loadVersion.current) return
      setLoadFailed(!res.success)
      if (res.success) setData(res.data)
    } catch {
      if (version === loadVersion.current) setLoadFailed(true)
    } finally {
      if (version === loadVersion.current) setIsLoading(false)
    }
  }, [])

  useEffect(() => { load(days) }, [days, load])

  // Historical signups-by-source loads once (it's all-time, not range-dependent).
  useEffect(() => {
    getSignupSourceBreakdown()
      .then((res) => { if (res.success) { setSignupSources(res.breakdown); setSignupTotal(res.total) } })
      .catch(() => {})
  }, [])

  const { stats, series, funnel, sources, campaigns, landingPages, referrers, countries, recent } = data
  const visibleCampaigns = campaignSource ? campaigns.filter((row) => row.source === campaignSource) : campaigns

  const exportCsv = () => {
    const rows: (string | number)[][] = [
      ['Report', 'Tracker'],
      ['Range', days === -1 ? 'All time' : `Last ${days} calendar days`],
      ['Timezone', 'UTC'],
      ['Campaign source filter', campaignSource || 'All sources'],
      [],
      ['Day', 'Landings'],
      ...series.map((row) => [row.day, row.clicks]),
      [],
      ['Source', 'Landings'],
      ...sources.map((row) => [row.source, row.landings]),
      [],
      ['Source', 'Campaign', 'Landings (retained data)'],
      ...visibleCampaigns.map((row) => [row.source, row.campaign, row.landings]),
      [],
      ['Source', 'Eligible sessions', 'Linked signups', 'Rate (%)'],
      ...funnel.map((row) => [row.source, row.clicks, row.conversions, row.rate]),
    ]
    const csv = rows.map((row) => row.map((value) => {
      const cell = String(value)
      const safe = typeof value === 'string' && /^[=+@\-\t\r]/.test(cell) ? "'" + cell : cell
      return '"' + safe.replace(/"/g, '""') + '"'
    }).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'forke-tracker.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  const chartSeries = useMemo(() => {
    if (days === -1) return series
    const numDays = days
    const map = new Map<string, number>()
    for (const item of series) {
      map.set(item.day, (map.get(item.day) || 0) + item.clicks)
    }

    const result: Array<{ day: string; clicks: number }> = []
    const today = new Date()

    for (let i = numDays - 1; i >= 0; i--) {
      const d = new Date(today)
      d.setUTCDate(today.getUTCDate() - i)
      const key = d.toISOString().slice(0, 10)
      result.push({
        day: key,
        clicks: map.get(key) || 0,
      })
    }
    return result
  }, [series, days])

  return (
    <div className="flex flex-col min-h-0 flex-grow gap-4 overflow-y-auto overflow-x-hidden w-full max-w-full pr-1 [&>*]:shrink-0">
      {/* Header + mode selector + range selector */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5 shrink-0 pb-1 border-b border-[var(--color-border)]/40">
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <h2 className="text-base font-semibold text-white">Tracker & Analytics</h2>
            {/* View Mode Switcher */}
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-1 bg-white/[0.03] p-1 rounded-lg border border-[var(--color-border)]">
              <button
                onClick={() => setActiveTab('traffic')}
                className={cn(
                  'flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer',
                  activeTab === 'traffic'
                    ? 'bg-white/10 text-white font-semibold shadow-sm'
                    : 'text-[var(--color-text-muted)] hover:text-white'
                )}
              >
                <LineChart className="w-3.5 h-3.5" />
                Human Traffic
              </button>
              <button
                onClick={() => setActiveTab('crawlers')}
                className={cn(
                  'flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer',
                  activeTab === 'crawlers'
                    ? 'bg-accent/15 text-accent font-semibold shadow-sm'
                    : 'text-[var(--color-text-muted)] hover:text-white'
                )}
              >
                <Radar className="w-3.5 h-3.5" />
                Bot Intelligence
              </button>
            </div>
          </div>
          <p className="text-xs text-[var(--color-text-muted)] mt-1">
            {activeTab === 'traffic'
              ? 'Landings, page views, traffic sources and waitlist signups. Dates are in UTC.'
              : 'Automated search bots, LLM crawlers, and vulnerability scanner telemetry.'}
          </p>
        </div>

        {/* Global unified range selector for both views */}
        <div className="flex items-center justify-between sm:justify-end gap-2">
          <div className="flex items-center rounded-lg border border-[var(--color-border)] p-0.5 overflow-x-auto">
            {RANGES.map((r) => (
              <button
                key={r.days}
                onClick={() => setDays(r.days)}
                className={cn(
                  'px-2.5 py-1 rounded-md text-xs font-mono transition-colors cursor-pointer whitespace-nowrap',
                  days === r.days
                    ? 'bg-accent/15 text-accent font-semibold'
                    : 'text-[var(--color-text-muted)] hover:text-white'
                )}
              >
                {r.label}
              </button>
            ))}
          </div>
          <button
            onClick={() => load(days)}
            className="p-1.5 rounded-lg border border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-white hover:bg-white/[0.03] transition-colors cursor-pointer shrink-0"
            title="Refresh"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', isLoading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {activeTab === 'crawlers' ? (
        <CrawlerIntelligenceView days={days} />
      ) : isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Skeleton className="h-20 rounded-xl" />
            <Skeleton className="h-20 rounded-xl" />
            <Skeleton className="h-20 rounded-xl" />
            <Skeleton className="h-20 rounded-xl" />
          </div>
          <Skeleton className="h-48 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      ) : loadFailed ? (
        <p role="alert" className="rounded-xl border border-[var(--color-border)] px-4 py-3 text-sm">
          Tracker data could not load. Refresh to try again.
        </p>
      ) : (
        <>
          {/* Headline stats */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 shrink-0">
            {[
              { icon: Users, label: 'Visits', value: stats.clicks.toLocaleString(), hint: 'Browser-verified: the page ran in a real browser' },
              { icon: MousePointerClick, label: 'Page views', value: stats.pageviews.toLocaleString(), hint: stats.clicks ? `${(stats.pageviews / stats.clicks).toFixed(1)} pages per visit` : undefined },
              { icon: Target, label: 'CTA clicks', value: stats.ctaClicks.toLocaleString(), hint: 'Clicks on tracked buttons' },
              { icon: Target, label: 'New subscribers', value: stats.subscribers.toLocaleString(), hint: stats.noConsent ? `${stats.noConsent} without cookie consent (no source or country)` : 'Waitlist signups' },
              { icon: ShieldOff, label: 'Filtered out', value: stats.filtered.toLocaleString(), hint: 'Bots and hits that never ran in a browser' },
            ].map((s) => (
              <div key={s.label} className="rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] px-4 py-3">
                <div className="flex items-center gap-2 text-[var(--color-text-muted)]">
                  <s.icon className="w-3.5 h-3.5" />
                  <span className="text-[11px] uppercase tracking-wide">{s.label}</span>
                </div>
                <p className="text-2xl font-mono text-white mt-1.5">{s.value}</p>
                {s.hint && <p className="mt-0.5 text-[11px] text-[var(--color-text-muted)]">{s.hint}</p>}
              </div>
            ))}
          </div>
          {stats.verifiedSince && (
            <p className="-mt-1 text-[11px] text-[var(--color-text-muted)]">
              Visits are counted from {new Date(stats.verifiedSince + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, when browser page views started. Earlier traffic couldn&apos;t be told apart from bots, so it&apos;s left out.
            </p>
          )}

          {/* Clicks over time */}
          <Card
            title="Visits over time"
            subtitle={days === -1 ? 'Daily browser-verified visits · all time' : `Daily browser-verified visits · last ${days} days`}
          >
            {chartSeries.length > 0 ? (
              <div className="relative w-full max-w-full overflow-hidden">
                {/* Clean inline details badge, eliminates horizontal overflow */}
                <div className="flex items-center justify-between min-h-[26px] mb-2 px-0.5">
                  {hoverBar ? (
                    <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md border border-accent/30 bg-accent/10 text-xs font-mono shadow-sm animate-in fade-in duration-150">
                      <span className="text-accent font-semibold">{hoverBar.clicks}</span>
                      <span className="text-white/60">landing{hoverBar.clicks === 1 ? '' : 's'}</span>
                      <span className="text-white/30">•</span>
                      <span className="text-white/90">{hoverBar.day}</span>
                    </div>
                  ) : (
                    <span className="text-[11px] font-mono text-white/35 select-none">
                      Hover or tap any bar for date details
                    </span>
                  )}
                </div>

                <div className="overflow-x-auto overflow-y-hidden pb-1 -mx-1 px-1">
                  <div
                    className="flex items-end gap-[2px] sm:gap-[3px] h-32"
                    style={{ minWidth: chartSeries.length > 25 ? `${Math.max(chartSeries.length * 6, 280)}px` : '100%' }}
                    onMouseLeave={() => setHoverBar(null)}
                  >
                    {(() => {
                      const max = Math.max(...chartSeries.map((d) => d.clicks), 1)
                      return chartSeries.map((d, i) => (
                        <div
                          key={d.day}
                          className="flex-1 min-w-[3px] rounded-t bg-accent/60 hover:bg-accent active:bg-accent transition-colors cursor-pointer"
                          style={{ height: `${Math.max((d.clicks / max) * 100, 2)}%` }}
                          onMouseEnter={() =>
                            setHoverBar({ day: d.day, clicks: d.clicks, x: ((i + 0.5) / chartSeries.length) * 100 })
                          }
                          onTouchStart={() =>
                            setHoverBar({ day: d.day, clicks: d.clicks, x: ((i + 0.5) / chartSeries.length) * 100 })
                          }
                        />
                      ))
                    })()}
                  </div>
                </div>
                <div className="flex justify-between mt-2 text-[10px] font-mono text-[var(--color-text-muted)] select-none">
                  <span>{chartSeries[0]?.day}</span>
                  <span>{chartSeries[chartSeries.length - 1]?.day}</span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[var(--color-text-muted)] py-8 text-center">
                No landings tracked yet. Share a link like <span className="font-mono text-white/70">forke.space/?source=twitter</span> to start collecting.
              </p>
            )}
          </Card>

          <Card title="Acquisition sources" subtitle="Tracked landings by source">
            <BarList emptyHint="No sources recorded for this period." rows={sources.map((row) => ({ label: row.source === 'direct' ? 'Direct (typed, bookmark or no referrer)' : row.source === 'no_consent' ? 'No consent' : row.source, count: row.landings }))} />
          </Card>
          <Card title="Campaigns" subtitle="Campaign-tagged landings within retained data">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <select aria-label="Filter campaigns by source" value={campaignSource}
                onChange={(event) => setCampaignSource(event.target.value)}
                className="h-8 rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-xs">
                <option value="">All sources</option>
                {[...new Set(campaigns.map((row) => row.source))].map((source) =>
                  <option key={source} value={source}>{source}</option>)}
              </select>
              <button type="button" onClick={exportCsv}
                className="h-8 rounded-md border border-[var(--color-border)] px-3 text-xs hover:bg-white/5">
                Export CSV
              </button>
            </div>
            <BarList emptyHint="No tagged campaigns for this selection." rows={visibleCampaigns.map((row) => ({ label: `${row.campaign} · ${row.source}`, count: row.landings }))} />
          </Card>
          {/* Per-source funnel */}
          <FunnelCard funnel={funnel} />
          <Card title="Forke Mail activation" subtitle="Early-access workspaces that joined in the last 30 days and had seven full days to send">
            {!mailActivationLoaded ? <Skeleton className="h-9 w-36 rounded-md" /> : mailActivation ? (
              <p className="text-sm text-white/75">
                <span className="font-mono text-white">{mailActivation.activated.toLocaleString()} of {mailActivation.joined.toLocaleString()}</span>
                {' '}workspaces sent a production email within seven days.
              </p>
            ) : <p className="text-xs text-[var(--color-text-muted)]">Mail activation data is unavailable.</p>}
          </Card>


          {/* All-time signups by source */}
          {signupSources.length > 0 && (
            <SignupSourceCard signupSources={signupSources} signupTotal={signupTotal} />
          )}

          {/* Landing pages + Referrers side by side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card title="Top landing pages" subtitle="First page visitors hit · up to the last 90 days">
              <div className="flex items-center gap-2 mb-3 text-[var(--color-text-muted)]"><FileText className="w-3.5 h-3.5" /></div>
              <BarList
                rows={landingPages.map((p) => ({ label: p.path, count: p.clicks }))}
                emptyHint="No landing data yet."
              />
            </Card>
            <Card title="Top referrers" subtitle="External sites sending traffic · up to the last 90 days">
              <div className="flex items-center gap-2 mb-3 text-[var(--color-text-muted)]"><ExternalLink className="w-3.5 h-3.5" /></div>
              <BarList
                rows={referrers.map((r) => ({ label: shortUrl(r.referrer), count: r.clicks, title: r.referrer }))}
                emptyHint="No external referrers yet: most traffic is direct or tagged."
              />
            </Card>
          </div>

          {/* Geo: full width: 3D globe + searchable country table */}
          <Card
            title="Geo distribution & conversions"
            subtitle="Spin the 3D globe: countries glow by volume. Sort by Clicks or Subscribers high to low, search, and inspect country metrics."
          >
            <WorldHeatmap data={countries} />
          </Card>

          {/* Recent feed */}
          <div className="grid grid-cols-1 gap-4">
            <Card title="Recent landings" subtitle="Live feed: confirms tracking is firing">
              {recent.length > 0 ? (
                (() => {
                  const totalPages = Math.ceil(recent.length / RECENT_PAGE_SIZE)
                  const page = Math.min(recentPage, totalPages - 1)
                  const start = page * RECENT_PAGE_SIZE
                  const slice = recent.slice(start, start + RECENT_PAGE_SIZE)
                  return (
                    <>
                      <div className="space-y-2">
                        {slice.map((r, i) => (
                          <div key={start + i} className="flex items-center gap-3 text-xs">
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-white/[0.03] border border-[var(--color-border)] font-mono text-white/70 shrink-0">
                              {r.source}
                            </span>
                            <span className="font-mono text-white/50 truncate flex-grow" title={r.referrer || r.landingPath || ''}>
                              {r.landingPath || '/'}{r.country ? ` · ${countryName(r.country)}` : ''}
                            </span>
                            <div className="flex items-center gap-2 shrink-0 font-mono text-right" title={`Local time: ${formatLocalDateTime(r.createdAt)}`}>
                              <span className="text-[11px] text-white/35 hidden sm:inline">{formatLocalTimeOnly(r.createdAt)}</span>
                              <span className="text-[var(--color-text-muted)] text-[11px]">{timeAgo(r.createdAt)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                      {totalPages > 1 && (
                        <div className="flex items-center justify-between mt-3 pt-3 border-t border-[var(--color-border)]">
                          <p className="text-[11px] font-mono text-[var(--color-text-muted)]">
                            Showing <span className="text-white">{page * 10 + 1}</span>–
                            <span className="text-white">{Math.min((page + 1) * 10, recent.length)}</span> of{' '}
                            <span className="text-white">{recent.length}</span>
                          </p>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => setRecentPage((p) => Math.max(0, p - 1))}
                              disabled={page === 0}
                              className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--color-border)] text-[var(--color-text-muted)] transition-colors hover:text-white disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                              title="Previous page"
                            >
                              <ChevronLeft className="h-3.5 w-3.5" />
                            </button>
                            <span className="px-1.5 font-mono text-[11px] text-white select-none">
                              {page + 1} / {totalPages}
                            </span>
                            <button
                              onClick={() => setRecentPage((p) => Math.min(totalPages - 1, p + 1))}
                              disabled={page >= totalPages - 1}
                              className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--color-border)] text-[var(--color-text-muted)] transition-colors hover:text-white disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                              title="Next page"
                            >
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )
                })()
              ) : (
                <p className="text-xs text-[var(--color-text-muted)] py-4 text-center">No landings recorded yet.</p>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
