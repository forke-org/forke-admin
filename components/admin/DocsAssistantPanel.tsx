'use client'

/**
 * @fileoverview Forke Platform - Docs AI assistant: health, usage, cost and AWS credits
 * @copyright (c) 2026 Forke Inc. (https://www.forke.space/)
 *
 * Source-Available License (Non-Commercial / Fair Source).
 * This source code is open for inspection, learning, and personal development.
 * Commercial use, hosting, or resale as a paid service without an explicit
 * commercial license from Forke Inc. is strictly prohibited.
 */

import React, { useCallback, useEffect, useState } from 'react'
import { ExternalLink, RefreshCw } from 'lucide-react'
import { getDocsAssistantAction, type DocsAssistantOverview } from '@/lib/actions/docs-assistant-actions'
import { PanelSkeleton } from '@/components/ui/Skeleton'
import { cn } from '@/lib/utils/cn'

const RANGES = [1, 7, 30, 90] as const
const usd = (v: number) => (v === 0 ? '$0' : v < 0.01 ? `$${v.toFixed(4)}` : `$${v.toFixed(2)}`)
const int = (v: number) => v.toLocaleString('en-US')
const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '—')
const ago = (iso: string | null) => {
  if (!iso) return 'never'
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 90) return 'just now'
  if (s < 5400) return `${Math.round(s / 60)} min ago`
  if (s < 129600) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} d ago`
}
const shortModel = (m: string) => m.replace(/^amazon\./, '').replace(/-v\d+:\d+$/, '').replace('nova-', 'Nova ').replace(/\b(\w)/g, (c) => c.toUpperCase())
const path = (url: string) => url.replace(/^https:\/\/(www\.)?forke\.space/, '') || '/'

const STATUS_TONE: Record<string, string> = {
  answer: 'text-emerald-300 bg-emerald-400/10',
  abstain: 'text-amber-200 bg-amber-400/10',
  clarify: 'text-sky-300 bg-sky-400/10',
  smalltalk: 'text-[var(--color-text-muted)] bg-white/[0.05]',
  error: 'text-red-300 bg-red-400/10',
}
const STATUS_LABEL: Record<string, string> = { answer: 'Answered', abstain: 'Not in docs', clarify: 'Asked back', smalltalk: 'Small talk', error: 'Error' }

function Card({ title, subtitle, children, className }: { title: string; subtitle?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-xl bg-white/[0.018] border border-[var(--color-border)] overflow-hidden', className)}>
      <div className="px-4 py-3 border-b border-[var(--color-border)]">
        <h3 className="text-[13px] font-medium text-white">{title}</h3>
        {subtitle && <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">{subtitle}</p>}
      </div>
      {children}
    </section>
  )
}

function Tile({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: 'good' | 'warn' | 'bad' }) {
  return (
    <div className="bg-[#0a0a0c] px-4 py-3">
      <p className="text-[10px] uppercase tracking-wider font-mono text-[var(--color-text-muted)]">{label}</p>
      <p className={cn('text-lg font-medium mt-1', tone === 'bad' ? 'text-red-300' : tone === 'warn' ? 'text-amber-200' : tone === 'good' ? 'text-emerald-300' : 'text-white')}>{value}</p>
      {sub && <p className="text-[11px] text-[var(--color-text-muted)]">{sub}</p>}
    </div>
  )
}

export default function DocsAssistantPanel() {
  const [days, setDays] = useState<number>(30)
  const [data, setData] = useState<DocsAssistantOverview | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const load = useCallback(async (range: number) => {
    setLoading(true)
    const res = await getDocsAssistantAction(range)
    if (res.success && res.data) {
      setData(res.data)
      setError('')
    } else setError(res.error || 'Could not load the docs assistant data')
    setLoading(false)
  }, [])
  useEffect(() => {
    load(days)
    const id = setInterval(() => load(days), 60000)
    return () => clearInterval(id)
  }, [days, load])

  if (!data && !error) return <PanelSkeleton />

  const s = data?.state
  const t = data?.totals
  const asked = t ? t.answer + t.abstain + t.clarify : 0
  const peak = Math.max(1, ...(data?.daily ?? []).map((d) => d.answer + d.declined + d.error))
  const paid = s?.planType && s.planType !== 'FREE'
  const lowCredits = s?.creditsUsd != null && s.creditsUsd < 10
  const expiringSoon = s?.planExpiresAt ? new Date(s.planExpiresAt).getTime() - Date.now() < 30 * 864e5 : false

  return (
    <div className="flex flex-col min-h-0 flex-grow gap-5 overflow-y-auto pr-1">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--color-border)] pb-3 shrink-0">
        <div>
          <h2 className="text-base font-medium text-white">AI Assistant</h2>
          <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">The docs assistant on forke.space/docs: health, questions, cost and AWS credits.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex h-8 items-center rounded-lg border border-[var(--color-border)] p-0.5">
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setDays(r)}
                className={cn('h-full rounded-md px-2.5 text-xs font-mono transition-colors', days === r ? 'bg-white/[0.08] text-white' : 'text-[var(--color-text-muted)] hover:text-white')}
              >
                {r}d
              </button>
            ))}
          </div>
          <a href="https://www.forke.space/docs" target="_blank" rel="noopener noreferrer" className="h-8 px-3 rounded-lg text-xs transition-colors border border-[var(--color-border)] hover:bg-white/[0.05] inline-flex items-center gap-1.5 font-medium text-white leading-none">
            <ExternalLink className="w-3.5 h-3.5" /> Docs
          </a>
          <button type="button" onClick={() => load(days)} className="h-8 px-3 rounded-lg text-xs transition-colors border border-[var(--color-border)] hover:bg-white/[0.05] inline-flex items-center gap-1.5 font-medium text-white leading-none">
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} /> Refresh
          </button>
        </div>
      </div>

      {error && <p className="text-xs text-red-300">{error}</p>}

      {data && !data.setUp ? (
        <Card title="Not running yet" subtitle="The backend creates these records the first time docs search starts.">
          <p className="px-4 py-5 text-[13px] leading-6 text-[var(--color-text-muted)]">
            Once the backend deploys with the docs search secrets, this page shows the index, every question, the cost per day and your AWS Free plan credits.
          </p>
        </Card>
      ) : data && t ? (
        <>
          {(paid || lowCredits || expiringSoon) && (
            <div className="rounded-xl border border-red-400/30 bg-red-400/[0.06] px-4 py-3 text-[13px] text-red-200">
              {paid
                ? `The AWS account is on the ${s?.planType} plan, so Bedrock usage is now billed to your card.`
                : lowCredits
                  ? `Only ${usd(s!.creditsUsd!)} of AWS credits left.`
                  : `The AWS Free plan ends ${new Date(s!.planExpiresAt!).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}. Bedrock stops working then unless the account is upgraded.`}
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-px overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-border)] shrink-0">
            <Tile
              label="Assistant"
              value={!s ? 'Starting' : s.refreshError && !s.ready ? 'Error' : s.ready ? 'Live' : 'Warming up'}
              tone={!s || !s.ready ? (s?.refreshError ? 'bad' : 'warn') : s.refreshError ? 'warn' : 'good'}
              sub={s?.ready ? `${int(s.pages)} pages · ${int(s.chunks)} chunks` : 'Building the index'}
            />
            <Tile
              label="AWS credits"
              value={s?.creditsUsd != null ? usd(s.creditsUsd) : '—'}
              tone={paid || lowCredits ? 'bad' : s?.planType === 'FREE' ? 'good' : undefined}
              sub={s?.planType ? `${s.planType === 'FREE' ? 'Free plan' : s.planType}${s.planExpiresAt ? ` · until ${new Date(s.planExpiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}` : s?.planError ? 'Could not read plan' : 'Checking…'}
            />
            <Tile label={`Questions · ${days}d`} value={int(t.questions)} sub={`${pct(t.answer, asked)} answered · ${int(t.followUps)} follow-ups`} />
            <Tile
              label={`Helpful · ${days}d`}
              value={t.helpful + t.unhelpful ? pct(t.helpful, t.helpful + t.unhelpful) : '—'}
              tone={t.helpful + t.unhelpful === 0 ? undefined : t.helpful >= t.unhelpful * 3 ? 'good' : 'warn'}
              sub={`${int(t.helpful)} up · ${int(t.unhelpful)} down · ${int(t.cached)} from cache`}
            />
            <Tile label={`Est. cost · ${days}d`} value={usd(t.costUsd)} sub={t.answer ? `${usd(t.costUsd / Math.max(1, asked))} per question · paid from credits` : 'Bedrock list prices'} />
          </div>

          <Card title="Questions per day" subtitle="Answered, not in the docs or asked back, and errors.">
            <div className="px-4 pt-4 pb-3">
              <div className="flex h-28 items-end gap-[2px]">
                {data.daily.map((d) => {
                  const total = d.answer + d.declined + d.error
                  return (
                    <div key={d.day} className="group relative flex h-full flex-1 flex-col justify-end" title={`${d.day}: ${d.answer} answered, ${d.declined} declined, ${d.error} errors, ${usd(d.costUsd)}`}>
                      <div className="flex w-full flex-col-reverse overflow-hidden rounded-[2px]" style={{ height: `${(total / peak) * 100}%`, minHeight: total ? 2 : 0 }}>
                        <span className="bg-emerald-400/70" style={{ flexGrow: d.answer }} />
                        <span className="bg-amber-300/60" style={{ flexGrow: d.declined }} />
                        <span className="bg-red-400/70" style={{ flexGrow: d.error }} />
                      </div>
                      {!total && <span className="h-px w-full bg-white/[0.06]" />}
                    </div>
                  )
                })}
              </div>
              <div className="mt-2 flex justify-between font-mono text-[10px] text-[var(--color-text-muted)]">
                <span>{data.daily[0]?.day}</span>
                <span className="flex gap-3">
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-emerald-400/70" /> answered</span>
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-amber-300/60" /> declined</span>
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-red-400/70" /> error</span>
                </span>
                <span>{data.daily[data.daily.length - 1]?.day}</span>
              </div>
            </div>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card title="Index and models" subtitle="Rebuilt hourly from helper-rag.txt; only changed pages are re-embedded.">
              <div className="divide-y divide-[var(--color-border)] text-[13px]">
                {[
                  ['Last refresh', s?.refreshedAt ? ago(s.refreshedAt) : 'not yet'],
                  ['Pages / chunks', s ? `${int(s.pages)} / ${int(s.chunks)}` : '—'],
                  ['Models (in order)', s?.models.length ? s.models.map(shortModel).join(' → ') : '—'],
                  ['Response time', t.avgMs ? `${(t.avgMs / 1000).toFixed(1)} s avg · ${(t.p95Ms / 1000).toFixed(1)} s p95` : '—'],
                  ['Tokens', `${int(t.inputTokens)} in · ${int(t.outputTokens)} out`],
                  ['Credits checked', ago(s?.planCheckedAt ?? null)],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <span className="text-[var(--color-text-muted)]">{k}</span>
                    <span className="text-right font-mono text-[12px] text-white">{v}</span>
                  </div>
                ))}
                {s?.refreshError && (
                  <p className="px-4 py-2.5 text-[12px] text-red-300">Last refresh failed {ago(s.refreshErrorAt)}: {s.refreshError}</p>
                )}
                {s?.planError && <p className="px-4 py-2.5 text-[12px] text-amber-200">AWS plan check: {s.planError}</p>}
              </div>
            </Card>

            <Card title="Most cited pages" subtitle={`Pages the assistant used most in the last ${days} days.`}>
              {data.topPages.length ? (
                <div className="max-h-[440px] divide-y divide-[var(--color-border)] overflow-y-auto">
                  {data.topPages.map((p) => (
                    <a key={p.url} href={p.url} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-white/[0.02]">
                      <span className="truncate font-mono text-[12px] text-white">{path(p.url)}</span>
                      <span className="shrink-0 font-mono text-[11px] text-[var(--color-text-muted)]">{p.count}</span>
                    </a>
                  ))}
                </div>
              ) : (
                <p className="px-4 py-5 text-xs text-[var(--color-text-muted)]">No answers yet.</p>
              )}
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card title="Not answered" subtitle="Questions the docs couldn't answer. Each one is a page to write or improve.">
              {data.unanswered.length ? (
                <div className="max-h-[440px] divide-y divide-[var(--color-border)] overflow-y-auto">
                  {data.unanswered.map((q, i) => (
                    <div key={i} className="px-4 py-2.5">
                      <p className="text-[13px] text-white">{q.question}</p>
                      <p className="mt-0.5 font-mono text-[10.5px] text-[var(--color-text-muted)]">
                        {STATUS_LABEL[q.status]} · {ago(q.at)}{q.page ? ` · on /docs/${q.page}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="px-4 py-5 text-xs text-[var(--color-text-muted)]">Nothing unanswered in this period.</p>
              )}
            </Card>

            <Card title="Recent questions" subtitle="Latest 30. Question text is kept for 30 days; nothing identifies the reader.">
              {data.recent.length ? (
                <div className="max-h-[440px] divide-y divide-[var(--color-border)] overflow-y-auto">
                  {data.recent.map((q, i) => (
                    <div key={i} className="flex items-start justify-between gap-3 px-4 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] text-white">{q.question || '(text removed after 30 days)'}</p>
                        <p className="mt-0.5 font-mono text-[10.5px] text-[var(--color-text-muted)]">
                          {ago(q.at)}{q.ms ? ` · ${(q.ms / 1000).toFixed(1)} s` : ''}{q.sources ? ` · ${q.sources} source${q.sources > 1 ? 's' : ''}` : ''}{q.model ? ` · ${shortModel(q.model)}` : ''}
                        </p>
                      </div>
                      <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[10.5px]', STATUS_TONE[q.status])}>{STATUS_LABEL[q.status] ?? q.status}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="px-4 py-5 text-xs text-[var(--color-text-muted)]">No questions yet.</p>
              )}
            </Card>
          </div>

          {data.unhelpful.length > 0 && (
            <Card title="Marked not helpful" subtitle="Answers readers gave a thumbs down. Check the docs these questions point to.">
              <div className="max-h-[440px] divide-y divide-[var(--color-border)] overflow-y-auto">
                {data.unhelpful.map((q, i) => (
                  <div key={i} className="px-4 py-2.5">
                    <p className="text-[13px] text-white">{q.question || '(text removed after 30 days)'}</p>
                    <p className="mt-0.5 font-mono text-[10.5px] text-[var(--color-text-muted)]">{ago(q.at)}{q.model ? ` · ${shortModel(q.model)}` : ''}</p>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {data.byModel.length > 1 && (
            <Card title="By model" subtitle="The backup model only answers when the main one is throttled.">
              <div className="divide-y divide-[var(--color-border)]">
                {data.byModel.map((m) => (
                  <div key={m.model} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]">
                    <span className="text-white">{shortModel(m.model)}</span>
                    <span className="font-mono text-[11px] text-[var(--color-text-muted)]">{int(m.answers)} replies · {int(m.inputTokens + m.outputTokens)} tokens · {usd(m.costUsd)}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      ) : null}
    </div>
  )
}
