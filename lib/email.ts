/**
 * @fileoverview Forke Platform
 * @copyright (c) 2026 Forke Inc. (https://www.forke.space/)
 *
 * Source-Available License (Non-Commercial / Fair Source).
 * This source code is open for inspection, learning, and personal development.
 * Commercial use, hosting, or resale as a paid service without an explicit
 * commercial license from Forke Inc. is strictly prohibited.
 */

import { isVideoUrl, posterFor } from './media'

/**
 * Forke transactional email system.
 *
 * Design language mirrors forke.space (the forke-new redesign):
 *  - warm dark canvas (#0F0E0E) with one hairline-bordered card (#151414)
 *  - the forke logo tile + `forke*` wordmark in the header
 *  - two-tone headings: a white line, then a muted grey line (no serif italics)
 *  - banners inset in a rounded frame, like the site's painted panels
 *  - primary and outline buttons share one box so side-by-side pairs line up
 *  - accent #FF7A00 used sparingly (buttons, callouts), muted body copy
 *
 * All markup is inline-styled table HTML for broad email-client support. Web fonts
 * aren't reliable in email, so Geist is listed first and falls back to the system sans stack.
 */

// ----------------------------------------------------------------------------
// Brand tokens (inlined everywhere: email clients ignore <style>/variables)
// ----------------------------------------------------------------------------
const BRAND = {
  accent: '#FF7A00',
  accentDeep: '#E66E00',
  accentText: '#FFA347',
  canvas: '#0F0E0E',
  card: '#151414',
  cardSoft: '#1C1B1A',
  hairline: 'rgba(240,227,222,0.12)',
  hairlineSoft: 'rgba(240,227,222,0.08)',
  textHigh: '#F4F4F5',
  textBody: 'rgba(255,255,255,0.58)',
  textMuted: 'rgba(255,255,255,0.42)',
  textFaint: 'rgba(255,255,255,0.30)',
  sans: "'Geist','Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif",
  serif: "Georgia,'Times New Roman',serif",
  mono: "'Geist Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace",
  baseUrl: 'https://www.forke.space',
}

// ----------------------------------------------------------------------------
// Reusable markup primitives
// ----------------------------------------------------------------------------

/** The forke logo tile + `forke*` wordmark, as on the site's nav. */
function wordmark(size = 22): string {
  const icon = Math.round(size * 1.18)
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
    <td style="vertical-align:middle;padding-right:${Math.round(size * 0.36)}px;line-height:0;"><img src="${BRAND.baseUrl}/forke-assets/favicon.png" width="${icon}" height="${icon}" alt="" style="display:block;width:${icon}px;height:${icon}px;border-radius:${Math.round(icon * 0.25)}px;" /></td>
    <td style="vertical-align:middle;"><span style="font-family:${BRAND.sans};font-size:${size}px;font-weight:600;letter-spacing:-0.04em;color:${BRAND.textHigh};line-height:1;">forke<span style="color:${BRAND.accent};">*</span></span></td>
  </tr></table>`
}

/** Heading in the site's two-tone style: a white line, then a muted line. */
function heading(lead: string, accent: string, size = 40): string {
  return `
    <h1 class="email-headline" style="font-family:${BRAND.sans};font-size:${size}px;font-weight:500;letter-spacing:-0.04em;line-height:1.04;color:${BRAND.textHigh};margin:0 0 24px 0;">
      ${lead}<br><span style="color:rgba(255,255,255,0.42);">${accent}</span>
    </h1>
  `
}

/** Body paragraph. */
function p(text: string, mb = 18): string {
  return `<p style="font-family:${BRAND.sans};font-size:16px;line-height:1.7;color:${BRAND.textBody};margin:0 0 ${mb}px 0;font-weight:400;">${text}</p>`
}

/** Primary button: filled accent. Shares its exact box with buttonGhost so pairs line up. */
function buttonPrimary(href: string, label: string): string {
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 4px 0;">
      <tr>
        <td align="center" style="border-radius:10px;background:${BRAND.accent};border:1px solid ${BRAND.accent};">
          <a href="${href}" target="_blank" style="display:inline-block;padding:11px 20px;font-family:${BRAND.sans};font-size:14px;line-height:18px;font-weight:600;letter-spacing:-0.01em;color:#1A0A00;text-decoration:none;border-radius:10px;white-space:nowrap;">${label}&nbsp;&rsaquo;</a>
        </td>
      </tr>
    </table>
  `
}

/** Secondary button: hairline outline, same box as buttonPrimary. */
function buttonGhost(href: string, label: string): string {
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 4px 0;">
      <tr>
        <td align="center" style="border-radius:10px;border:1px solid rgba(255,255,255,0.15);background:rgba(255,255,255,0.04);">
          <a href="${href}" target="_blank" style="display:inline-block;padding:11px 20px;font-family:${BRAND.sans};font-size:14px;line-height:18px;font-weight:500;letter-spacing:-0.01em;color:${BRAND.textHigh};text-decoration:none;border-radius:10px;white-space:nowrap;">${label}</a>
        </td>
      </tr>
    </table>
  `
}

/** Subtle "paste this link" fallback line under a button. */
function fallbackLink(href: string): string {
  return `<p style="font-family:${BRAND.sans};font-size:12px;line-height:1.7;color:${BRAND.textFaint};margin:14px 0 0 0;font-weight:400;">Button not working? Paste this into your browser:<br><a href="${href}" style="color:${BRAND.accentText};text-decoration:none;word-break:break-all;">${href}</a></p>`
}

/** An accent-tinted callout box (used for reasons, key facts). */
function calloutBox(label: string, body: string): string {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 24px 0;">
      <tr>
        <td style="background:rgba(255,122,0,0.05);border:1px solid rgba(255,122,0,0.20);border-radius:14px;padding:16px 18px;">
          <p style="font-family:${BRAND.mono};font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:0.14em;color:${BRAND.accentText};margin:0 0 8px 0;">${label}</p>
          <p style="font-family:${BRAND.sans};font-size:14px;line-height:1.65;color:rgba(255,255,255,0.72);margin:0;font-weight:400;">${body}</p>
        </td>
      </tr>
    </table>
  `
}

/** A row of feature "pills" (ledger chips). `items` is an array of labels. */
function featurePills(items: string[]): string {
  const cells = items
    .map(
      (item) => `
      <!--[if mso]></td><td style="padding:0 4px;"><![endif]-->
      <div style="display:inline-block;background:rgba(255,255,255,0.02);border:1px solid ${BRAND.hairline};border-radius:999px;padding:7px 14px;margin:4px;font-family:${BRAND.sans};font-size:12px;font-weight:500;color:rgba(255,255,255,0.6);">
        <span style="color:${BRAND.accent};font-weight:700;">+</span>&nbsp; ${item}
      </div>`
    )
    .join('')
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="left" style="margin:4px 0 28px 0;">
      <tr><td align="left" style="font-size:0;">
        <!--[if mso]><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:0 4px;"><![endif]-->
        ${cells}
        <!--[if mso]></td></tr></table><![endif]-->
      </td></tr>
    </table>
  `
}

/** A thin hairline divider. */
function divider(mt = 8, mb = 24): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:${mt}px 0 ${mb}px 0;"><tr><td style="height:1px;background:${BRAND.hairlineSoft};font-size:0;line-height:0;">&nbsp;</td></tr></table>`
}

/**
 * The shared email shell: dark canvas, single hairline card, optional banner,
 * wordmark header bar, slot for body, and a consistent footer.
 */
function shellRule(): string {
  return `<tr><td class="email-pad" style="padding:0 28px;"><div style="height:1px;line-height:1px;font-size:0;background:${BRAND.hairlineSoft};">&nbsp;</div></td></tr>`
}

function recentPostsBlock(posts?: BlogEmailRecent[]): string {
  const recent = (posts || []).slice(0, 3)
  return recent.length
    ? `${shellRule()}
      <tr><td class="email-pad" style="padding:30px 28px 10px 28px;">
        <p style="font-family:${BRAND.sans};font-size:13px;color:${BRAND.textMuted};margin:0 0 18px 0;">Latest from the blog</p>
        ${recent.map((r, i) => blogRecentRow(r, i % 2 === 1)).join('')}
      </td></tr>`
    : ''
}

function emailShell(opts: {
  title: string
  preheader?: string
  banner?: string
  bodyHtml: string
  footerLabel: string
  /** Optional extra <style> injected into <head> (progressive-enhancement only). */
  headStyle?: string
  /** Optional HTML appended in the footer (e.g. an unsubscribe line for broadcasts). */
  footerExtra?: string
  /** When true, the body cell carries no padding, bodyHtml manages its own edge
   *  spacing and full-bleed dividers (used by the newsletter layout). */
  fullBleedBody?: boolean
  /** Card max-width in px. Real sends use the email standard (600). The /email
   *  preview passes a wider value so the email fills the laptop frame. */
  maxWidth?: number
  /** Recent blogs to display at the bottom of the email. */
  recentPosts?: BlogEmailRecent[]
  /** When true, renders a subtle warning bar at the top indicating private draft status. */
  draftNotice?: boolean
}): string {
  const slots = exportSlots
  const cardW = opts.maxWidth ?? 600
  const draftRow = opts.draftNotice
    ? `<tr><td align="center" style="background:rgba(245,158,11,0.08);border-bottom:1px solid rgba(245,158,11,0.25);padding:10px 16px;">
         <p style="margin:0;font-family:${BRAND.mono};font-size:10.5px;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:#F59E0B;line-height:1.4;">
           <span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:#F59E0B;vertical-align:middle;margin-right:6px;"></span>
           Draft Preview &middot; Content is private (not published)
         </p>
       </td></tr>`
    : ''

  const bannerRow = opts.banner
    ? `<tr><td class="email-pad" style="padding:0 20px 34px 20px;line-height:0;font-size:0;">
         <img src="${BRAND.baseUrl}/forke-assets/email-banners/${opts.banner}" alt="Forke" width="${cardW - 40}" style="width:100%;max-width:${cardW - 40}px;height:auto;display:block;border-radius:18px;" />
       </td></tr>`
    : ''

  const preheader = opts.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${opts.preheader}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>`
    : ''

  const today = slots?.date ?? new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
  const rule = shellRule()
  const recentRows = slots ? slots.recentPosts : recentPostsBlock(opts.recentPosts)

  const combinedStyle = `
    .social-icon-img { display: block !important; margin: 10px auto 0 auto !important; width: 16px !important; height: 16px !important; max-width: 16px !important; max-height: 16px !important; }
    @media only screen and (max-width: 620px) {
      .email-pad { padding-left: 18px !important; padding-right: 18px !important; }
      .email-body-td { padding-left: 18px !important; padding-right: 18px !important; }
      .email-headline { font-size: 32px !important; line-height: 1.06 !important; }
      .email-highlights-col { display: block !important; width: 100% !important; box-sizing: border-box !important; padding: 10px 12px !important; }
      .nrow { direction: ltr !important; }
      .nrow .ncol { display: block !important; width: 100% !important; min-width: 0 !important; }
      .nrow .nthumb { margin-bottom: 12px !important; }
      .nthumb-img { height: 0 !important; padding-top: 56.25% !important; }
      .nrow .ngap { display: none !important; }
    }
    ${opts.headStyle || ''}
  `

  return `<!DOCTYPE html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="color-scheme" content="dark only">
    <meta name="supported-color-schemes" content="dark">
    <title>${opts.title}</title>
    <!--[if mso]><style>table,td,a{font-family:Arial,Helvetica,sans-serif !important;}</style><![endif]-->
    <style>${combinedStyle}</style>
  </head>
  <body style="margin:0;padding:0;background:${BRAND.card};-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%;">
    ${preheader}
    <!-- 'Letter' layout: no card, one calm column on the site's #151414 -->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BRAND.card};">
      <tr>
        <td align="center" style="padding:44px 6px 48px 6px;">
          <table role="presentation" class="email-card-table" width="${cardW}" cellpadding="0" cellspacing="0" border="0" style="max-width:${cardW}px;width:100%;">

            <!-- logo + date -->
            <tr>
              <td class="email-pad" style="padding:0 28px 36px 28px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td align="left" style="vertical-align:middle;">${wordmark(18)}</td>
                    <td align="right" style="vertical-align:middle;font-family:${BRAND.mono};font-size:11.5px;color:${BRAND.textFaint};">${today}</td>
                  </tr>
                </table>
              </td>
            </tr>

            ${draftRow}
            ${bannerRow}

            <!-- the letter -->
            <tr>
              <td class="email-body-td" style="padding:${opts.fullBleedBody ? '0' : '0 28px 8px 28px'};">
                ${opts.bodyHtml}
              </td>
            </tr>

            <!-- sign-off -->
            <tr>
              <td class="email-pad" style="padding:22px 28px 34px 28px;">
                <p style="font-family:${BRAND.sans};font-size:16px;line-height:1.7;color:rgba(255,255,255,0.85);margin:0;">Talk soon,</p>
                <p style="font-family:${BRAND.sans};font-size:16px;line-height:1.7;color:${BRAND.textMuted};margin:0;">The Forke team</p>
              </td>
            </tr>

            ${recentRows}

            <!-- the landing page's closing CTA, as a looping GIF -->
            <tr>
              <td class="email-pad" style="padding:16px 20px 0 20px;line-height:0;">
                <a href="${BRAND.baseUrl}" target="_blank" style="display:block;text-decoration:none;line-height:0;">
                  <img src="${BRAND.baseUrl}/forke-assets/email-banners/cta-loop.gif" width="${cardW - 40}" alt="Day one, you claim it. Day two, you&rsquo;re paid. forke.space" style="display:block;width:100%;max-width:${cardW - 40}px;height:auto;border:0;border-radius:16px;" />
                </a>
              </td>
            </tr>

            <!-- socials + footer -->
            <tr><td style="height:36px;line-height:36px;font-size:0;">&nbsp;</td></tr>
            ${rule}
            <tr><td class="email-pad" style="padding:22px 28px 0 28px;">${blogSocials()}</td></tr>
            <tr>
              <td class="email-pad" style="padding:20px 28px 0 28px;">
                <p style="font-family:${BRAND.sans};font-size:12px;line-height:1.7;color:rgba(255,255,255,0.34);margin:0;">
                  The micro-task marketplace for developers &middot; <a href="mailto:support@forke.space" style="color:${BRAND.textMuted};text-decoration:none;">support@forke.space</a><br>
                  &copy; 2026 forke &middot; all rights reserved &nbsp;&middot;&nbsp; ${opts.footerLabel}
                </p>
                ${opts.footerExtra ?? ''}
              </td>
            </tr>

          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

// ----------------------------------------------------------------------------
// Forke Mail transport helpers (quote-stripping kept identical to before)
// ----------------------------------------------------------------------------

function resolveMailApiKey(): string {
  let apiKey = process.env.FORKE_MAIL_API_KEY || ''
  if (apiKey.startsWith('"') && apiKey.endsWith('"')) apiKey = apiKey.slice(1, -1)
  if (apiKey.startsWith("'") && apiKey.endsWith("'")) apiKey = apiKey.slice(1, -1)
  return apiKey
}

function resolveFromEmail(): string {
  let fromEmail = process.env.WAITLIST_EMAIL_FROM || 'Forke <hello@forke.space>'
  if (fromEmail.startsWith('"') && fromEmail.endsWith('"')) fromEmail = fromEmail.slice(1, -1)
  if (fromEmail.startsWith("'") && fromEmail.endsWith("'")) fromEmail = fromEmail.slice(1, -1)
  return fromEmail
}

function resolveBaseUrl(): string {
  let baseUrl = process.env.AUTH_URL || 'https://www.forke.space'
  if (baseUrl.startsWith('"') && baseUrl.endsWith('"')) baseUrl = baseUrl.slice(1, -1)
  if (baseUrl.startsWith("'") && baseUrl.endsWith("'")) baseUrl = baseUrl.slice(1, -1)
  return baseUrl.replace(/\/$/, '')
}

/**
 * Resolves the public marketing site URL (https://www.forke.space) for all public-facing links
 * (e.g. changelog, blogs, homepage, unsubscribe).
 * Guarantees that subscriber emails NEVER link to admin.forke.space or localhost.
 */
function resolveMarketingUrl(): string {
  let url = process.env.NEXT_PUBLIC_MARKETING_URL || 'https://www.forke.space'
  if (url.startsWith('"') && url.endsWith('"')) url = url.slice(1, -1)
  if (url.startsWith("'") && url.endsWith("'")) url = url.slice(1, -1)
  url = url.trim().replace(/\/$/, '')

  if (url.includes('admin.') || url.includes('localhost') || !url.startsWith('http')) {
    return 'https://www.forke.space'
  }
  return url
}

export function editorialEmailUrl(path: string): string {
  const url = new URL(path, resolveMarketingUrl())
  url.searchParams.set('source', 'email')
  return url.toString()
}

/**
 * Posts an email through Forke Mail. Fail-soft: logs and returns false, never throws,
 * so a Forke Mail outage can never block the underlying action.
 */
/**
 * Low-level single send. Returns a structured result so callers can tell a
 * transient failure (429 / 5xx: worth retrying) from a permanent one.
 */
async function sendMailResult(
  toEmail: string,
  subject: string,
  html: string,
  label: string,
  fromEmail?: string
): Promise<{ ok: boolean; retryable: boolean; retryAfterMs?: number }> {
  const apiKey = resolveMailApiKey()
  if (!apiKey) {
    console.warn(`⚠️ FORKE_MAIL_API_KEY is not configured. Skipping ${label} email.`)
    return { ok: false, retryable: false }
  }
  try {
    const res = await fetch(`${MAIL_API}/emails`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        from: fromEmail || resolveFromEmail(),
        to: toEmail,
        reply_to: 'support@forke.space',
        subject,
        html,
      }),
    })
    if (!res.ok) {
      const errText = await res.text()
      console.error(`Failed to send ${label} email via Forke Mail (${res.status}):`, errText)
      // 429 (rate limit) and 5xx are transient, safe to retry.
      const retryable = res.status === 429 || res.status >= 500
      const retryHeader = res.headers.get('retry-after')
      const retryAfterMs = retryHeader ? Number(retryHeader) * 1000 : undefined
      return { ok: false, retryable, retryAfterMs }
    }
    return { ok: true, retryable: false }
  } catch (error) {
    console.error(`Error dispatching ${label} email:`, error)
    // Network errors are transient too.
    return { ok: false, retryable: true }
  }
}

async function sendTemplateEmail(
  toEmail: string,
  template: string,
  data: Record<string, string>,
  label: string,
  fromEmail: string
): Promise<boolean> {
  const apiKey = resolveMailApiKey()
  if (!apiKey) {
    console.warn(`⚠️ FORKE_MAIL_API_KEY is not configured. Skipping ${label} email.`)
    return false
  }
  try {
    const res = await fetch(`${MAIL_API}/emails`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ from: fromEmail, to: toEmail, reply_to: 'support@forke.space', template, data }),
    })
    if (!res.ok) {
      console.error(`Failed to send ${label} email via Forke Mail (${res.status}):`, await res.text())
      return false
    }
    return true
  } catch (error) {
    console.error(`Error dispatching ${label} email:`, error)
    return false
  }
}

async function trackForkeMailEvent(email: string, event: string, contact?: { first_name?: string; last_name?: string }): Promise<void> {
  const apiKey = resolveMailApiKey()
  if (!apiKey) return
  try {
    const res = await fetch(`${MAIL_API.replace(/\/api\/forke-mail$/, '')}/api/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ email, event, contact: contact || {} }),
    })
    if (!res.ok) console.error(`Failed to record ${event} in Forke Mail (${res.status}):`, await res.text())
  } catch (error) {
    console.error(`Error recording ${event} in Forke Mail:`, error)
  }
}

function resolveDashboardUrl(): string {
  return (process.env.NEXT_PUBLIC_DASHBOARD_URL || 'https://dashboard.forke.space').replace(/^["']|["']$/g, '').replace(/\/$/, '')
}

function resolveBroadcastSegment(): string {
  const value = process.env.FORKE_MAIL_BROADCAST_SEGMENT
  return (value === undefined ? 'Engaged readers' : value).replace(/^["']|["']$/g, '').trim()
}

async function sendMail(
  toEmail: string,
  subject: string,
  html: string,
  label: string,
  fromEmail?: string
): Promise<boolean> {
  const { ok } = await sendMailResult(toEmail, subject, html, label, fromEmail)
  return ok
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// ----------------------------------------------------------------------------
// Email builders: exported so the /email preview page can render them too.
// Each returns the full HTML string for one message.
// ----------------------------------------------------------------------------

export function buildWelcomeEmail(recentPosts?: BlogEmailRecent[], maxWidth?: number): string {
  return emailShell({
    maxWidth,
    recentPosts,
    title: 'Welcome to the Forke Waitlist',
    preheader: 'You’re on the list. Prepare your editor: something big is about to drop.',
    banner: 'main-banner.png',
    footerLabel: 'Waitlist Confirmation',
    bodyHtml: `
      ${heading('You’re on the list.', 'Build the future.')}
      ${p('Thanks for joining early. Forke is the micro-task marketplace where developers claim real bounties, ship real code, and get paid instantly over UPI: no fake projects, no proposals, no waiting.')}
      ${p('We’ll email you the moment your workspace is ready. Until then, prepare your editor.')}
      ${featurePills(['Real-world tasks', 'Verified contributions', 'Instant payouts'])}
      ${buttonPrimary('https://www.linkedin.com/company/forke/', 'Follow along on LinkedIn')}
      ${divider(24, 22)}
      ${p('Questions or feedback? Just reply to this email or reach us at <a href="mailto:support@forke.space" style="color:' + BRAND.accent + ';text-decoration:none;">support@forke.space</a>.', 0)}
    `,
  })
}

export function buildAdminInvitationEmail(name: string, inviteLink: string, recentPosts?: BlogEmailRecent[], maxWidth?: number): string {
  return emailShell({
    maxWidth,
    recentPosts,
    title: 'Forke: Administrative Invitation',
    preheader: 'You’ve been invited to the Forke admin console. Set up your account to get started.',
    banner: 'admin-approval.png',
    footerLabel: 'Secure System Access',
    bodyHtml: `
      ${heading('You’re invited.', 'Access granted.')}
      ${p(`Hello ${name},`)}
      ${p('You’ve been invited to the Forke admin console. As a member, you can configure settings, manage users, and oversee platform operations.')}
      ${p('Set up your secure username and password to activate your session:')}
      ${buttonPrimary(inviteLink, 'Activate admin account')}
      ${fallbackLink(inviteLink)}
    `,
  })
}

export function buildAccountDeletionScheduledEmail(recentPosts?: BlogEmailRecent[], maxWidth?: number): string {
  return emailShell({
    maxWidth,
    recentPosts,
    title: 'Forke: Account Deletion Scheduled',
    preheader: 'Your account is scheduled for deletion in 30 days. Sign back in to cancel.',
    banner: 'main-banner.png',
    footerLabel: 'Account Deletion Schedule',
    bodyHtml: `
      ${heading('Deletion scheduled.', '30 days remaining.')}
      ${p('Hello,')}
      ${p('We received a request to delete your Forke account. Per our security policy, it’s scheduled for permanent deletion in <strong style="color:' + BRAND.textHigh + ';font-weight:600;">30 days</strong>.')}
      ${calloutBox('Changed your mind?', 'Simply sign back in with your usual credentials any time before the window closes, that automatically cancels the deletion.')}
      ${p('No action is needed if you wish to proceed. Your data will be permanently erased after 30 days.', 0)}
    `,
  })
}

export function buildOwnerApprovedEmail(name: string, signInLink: string, recentPosts?: BlogEmailRecent[], maxWidth?: number): string {
  return emailShell({
    maxWidth,
    recentPosts,
    title: 'Forke: Your Owner Account is Approved',
    preheader: 'Your owner application is approved. Your dashboard is ready.',
    banner: 'owner-approved.png',
    footerLabel: 'Owner Access Granted',
    bodyHtml: `
      ${heading('Application approved.', 'Welcome aboard.')}
      ${p(`Hello ${name},`)}
      ${p('Great news: your owner application has been reviewed and <strong style="color:' + BRAND.textHigh + ';font-weight:600;">approved</strong>. You now have full access to the Forke owner dashboard, where you can post tasks, review submissions, and collaborate with developers.')}
      ${buttonPrimary(signInLink, 'Enter owner dashboard')}
      ${fallbackLink(signInLink)}
    `,
  })
}

export function buildOwnerDeclinedEmail(name: string, reason: string, applyLink: string, recentPosts?: BlogEmailRecent[], maxWidth?: number): string {
  const safeReason = (reason || '').trim() || 'Your application did not meet our current onboarding criteria.'
  return emailShell({
    maxWidth,
    recentPosts,
    title: 'Forke: Owner Application Update',
    preheader: 'An update on your Forke owner application.',
    banner: 'owner-rejected.png',
    footerLabel: 'Owner Application Review',
    bodyHtml: `
      ${heading('Application update.', 'You can apply again.')}
      ${p(`Hello ${name},`)}
      ${p('Thank you for your interest in becoming an owner on Forke. After review, we weren’t able to approve your application at this time.')}
      ${calloutBox('Reason', safeReason)}
      ${p('You’re welcome to address the above and re-apply whenever you’re ready, we’d be glad to take another look.')}
      ${buttonGhost(applyLink, 'Apply again')}
      ${fallbackLink(applyLink)}
    `,
  })
}

export function buildBannedEmail(name: string, accountKind: 'owner' | 'developer', reviewLink: string, recentPosts?: BlogEmailRecent[], maxWidth?: number): string {
  return emailShell({
    maxWidth,
    recentPosts,
    title: 'Forke: Account Suspended',
    preheader: 'Your account has been suspended. You can request a review.',
    banner: 'user-ban.png',
    footerLabel: 'Account Suspension Notice',
    bodyHtml: `
      ${heading('Account suspended.', 'You can request a review.')}
      ${p(`Hello ${name},`)}
      ${p(`Your Forke ${accountKind} account has been <strong style="color:${BRAND.textHigh};font-weight:600;">suspended</strong> and access is temporarily restricted. This can follow a policy review or activity that needs further verification.`)}
      ${p('If you believe this was a mistake, submit a request for review below and our team will look into it:')}
      ${buttonPrimary(reviewLink, 'Request a review')}
      ${fallbackLink(reviewLink)}
    `,
  })
}

export function buildWaitlistFollowUpEmail(recentPosts?: BlogEmailRecent[], maxWidth?: number): string {
  const site = resolveMarketingUrl()
  return emailShell({
    maxWidth,
    recentPosts,
    title: 'What’s happening at Forke',
    preheader: 'A quick look at what we’re building while you wait.',
    banner: 'main-banner.png',
    footerLabel: 'Waitlist Update',
    bodyHtml: `
      ${heading('While you wait,', 'here’s what we’re shipping.')}
      ${p('A few days ago you joined the Forke waitlist. Thanks again. Here’s where to follow along until your workspace opens:')}
      ${p('<strong style="color:' + BRAND.textHigh + ';font-weight:600;">The changelog</strong> lists every feature as it ships, and <strong style="color:' + BRAND.textHigh + ';font-weight:600;">the blog</strong> covers how we’re building a marketplace where developers get paid for real tasks.')}
      ${buttonPrimary(site + '/changelog', 'See what’s new')}
      ${divider(24, 22)}
      ${p('Know a developer or a team with tasks to hand off? Send them to <a href="' + site + '" style="color:' + BRAND.accent + ';text-decoration:none;">forke.space</a>.', 0)}
    `,
  })
}

export function buildAccountDeletionReminderEmail(recentPosts?: BlogEmailRecent[], maxWidth?: number): string {
  const signIn = `${resolveBaseUrl()}/signin`
  return emailShell({
    maxWidth,
    recentPosts,
    title: 'Forke: Your account will be deleted tomorrow',
    preheader: 'Last chance: sign in today to keep your Forke account.',
    banner: 'main-banner.png',
    footerLabel: 'Account Deletion Reminder',
    bodyHtml: `
      ${heading('Deleted tomorrow.', 'Last chance to stay.')}
      ${p('Hello,')}
      ${p('Your Forke account is scheduled for permanent deletion <strong style="color:' + BRAND.textHigh + ';font-weight:600;">tomorrow</strong>. After that, your profile, tasks and history can’t be recovered.')}
      ${calloutBox('Want to keep it?', 'Sign in once before tomorrow and the deletion is cancelled automatically.')}
      ${buttonPrimary(signIn, 'Sign in to keep my account')}
      ${p('If you meant to leave, you don’t need to do anything.', 0)}
    `,
  })
}

export function buildOwnerFirstTaskEmail(name: string, recentPosts?: BlogEmailRecent[], maxWidth?: number): string {
  const dashboard = `${resolveBaseUrl()}/signin`
  return emailShell({
    maxWidth,
    recentPosts,
    title: 'Forke: Post your first task',
    preheader: 'Your owner account is ready. Here’s how to get your first task done.',
    banner: 'owner-approved.png',
    footerLabel: 'Owner Onboarding',
    bodyHtml: `
      ${heading('Your first task,', 'in three steps.')}
      ${p(`Hello ${name},`)}
      ${p('Your owner account has been ready for a couple of days, but you haven’t posted a task yet. Here’s the quickest way to start:')}
      ${p('<strong style="color:' + BRAND.textHigh + ';font-weight:600;">1.</strong> Pick something small and well defined: a bug fix, a component, an integration.<br><strong style="color:' + BRAND.textHigh + ';font-weight:600;">2.</strong> Set a budget and a clear “done” checklist.<br><strong style="color:' + BRAND.textHigh + ';font-weight:600;">3.</strong> Publish it. Developers claim it and you review the submission before anyone is paid.')}
      ${buttonPrimary(dashboard, 'Post your first task')}
      ${p('Stuck on scoping? Reply to this email and we’ll help.', 0)}
    `,
  })
}

export interface ForkeMailTemplateSource {
  name: string
  subject: string
  html: string
  /** marketing templates skip unsubscribed contacts; transactional ones reach everyone. */
  kind?: 'transactional' | 'marketing'
}

let exportSlots: { date: string; recentPosts: string } | undefined

export function buildStatusIncidentEmail(): string {
  return emailShell({
    title: '{{subject}}',
    preheader: '{{message}}',
    banner: 'main-banner.png',
    footerLabel: 'Forke Status',
    footerExtra: `<p style="font-family:${BRAND.sans};font-size:11px;line-height:1.6;color:${BRAND.textFaint};margin:14px 0 0 0;">
         You're receiving this because you subscribed to Forke status updates.
         <a href="{{stop_url}}" style="color:${BRAND.textMuted};text-decoration:underline;">Stop status emails</a>.
       </p>`,
    bodyHtml: `
      ${heading('{{heading}}', '{{subheading}}')}
      ${calloutBox('{{label}}', '{{services}}')}
      ${p('{{message}}')}
      ${p('{{next_step}}')}
      ${buttonPrimary('{{status_url}}', 'Open status page')}
    `,
  })
}

export function buildStatusConfirmEmail(): string {
  return emailShell({
    title: 'Confirm Forke status updates',
    preheader: 'Confirm to get an email when a Forke service has a problem.',
    banner: 'main-banner.png',
    footerLabel: 'Forke Status',
    bodyHtml: `
      ${heading('Stay in the loop.', 'Confirm your subscription.')}
      ${p('Someone asked to get an email whenever a Forke service has a problem, and again when it is fixed.')}
      ${p('If that was you, confirm below. If not, ignore this email and nothing will be sent.')}
      ${buttonPrimary('{{confirm_link}}', 'Confirm subscription')}
      ${fallbackLink('{{confirm_link}}')}
    `,
  })
}

/** Label/value rows for receipts and plan details. */
function detailsTable(rows: [string, string][]): string {
  const body = rows
    .map(
      ([label, value], i) => `
        <tr>
          <td style="padding:12px 18px;${i ? `border-top:1px solid ${BRAND.hairlineSoft};` : ''}font-family:${BRAND.sans};font-size:13px;color:${BRAND.textMuted};">${label}</td>
          <td align="right" style="padding:12px 18px;${i ? `border-top:1px solid ${BRAND.hairlineSoft};` : ''}font-family:${BRAND.sans};font-size:14px;font-weight:500;color:${BRAND.textHigh};">${value}</td>
        </tr>`
    )
    .join('')
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 24px 0;border:1px solid ${BRAND.hairline};border-radius:14px;background:${BRAND.cardSoft};">
      ${body}
    </table>
  `
}

type BillingEmail = { title: string; preheader: string; lead: string; accent: string; body: string }

function billingEmail(e: BillingEmail): string {
  return emailShell({
    title: e.title,
    preheader: e.preheader,
    banner: 'main-banner.png',
    footerLabel: 'Forke Mail',
    footerExtra: `<p style="font-family:${BRAND.sans};font-size:11px;line-height:1.6;color:${BRAND.textFaint};margin:14px 0 0 0;">
         You're getting this because you own the {{project}} project on Forke Mail. Billing emails are part of your account and can't be turned off.
         Questions? Reply to <a href="mailto:support@forke.space" style="color:${BRAND.textMuted};text-decoration:underline;">support@forke.space</a>.
       </p>`,
    bodyHtml: `
      ${heading(e.lead, e.accent)}
      ${e.body}
    `,
  })
}

/** Billing lifecycle emails sent by Forke Mail (template names `billing-<kind>`). */
export function forkeMailBillingTemplates(): ForkeMailTemplateSource[] {
  const hi = p('Hi {{name}},')
  const billingButton = buttonPrimary('{{billing_url}}', 'Open billing')
  return [
    {
      name: 'billing-subscription-started',
      subject: "You're on the {{plan_name}} plan",
      html: billingEmail({
        title: "You're on the {{plan_name}} plan",
        preheader: 'Payment received. {{project}} is now on {{plan_name}}.',
        lead: 'Welcome to {{plan_name}}.',
        accent: 'Your payment went through.',
        body: `
          ${hi}
          ${p('Thanks for subscribing. <strong style="color:#F4F4F5;font-weight:600;">{{project}}</strong> is now on the {{plan_name}} plan, with {{monthly_emails}} emails a month and no daily limit. Your new limits apply right away.')}
          ${detailsTable([['Plan', '{{plan_name}}'], ['Billing', '{{cycle}}'], ['Paid today', '{{amount}}'], ['Next renewal', '{{next_renewal}}'], ['Payment ID', '{{payment_id}}']])}
          ${billingButton}
          ${p('You can see invoices, change plans or cancel anytime from Billing.', 0)}
        `,
      }),
    },
    {
      name: 'billing-payment-receipt',
      subject: 'Receipt for your {{plan_name}} plan',
      html: billingEmail({
        title: 'Receipt for your {{plan_name}} plan',
        preheader: 'We received {{amount}} for {{project}}.',
        lead: 'Payment received.',
        accent: 'Thanks for staying with us.',
        body: `
          ${hi}
          ${p('Your {{plan_name}} plan for <strong style="color:#F4F4F5;font-weight:600;">{{project}}</strong> has renewed. Here is your receipt.')}
          ${detailsTable([['Plan', '{{plan_name}}'], ['Billing', '{{cycle}}'], ['Amount', '{{amount}}'], ['Next renewal', '{{next_renewal}}'], ['Payment ID', '{{payment_id}}']])}
          ${billingButton}
        `,
      }),
    },
    {
      name: 'billing-payment-failed',
      subject: "Your Forke Mail payment didn't go through",
      html: billingEmail({
        title: "Your Forke Mail payment didn't go through",
        preheader: 'We could not charge {{amount}} for {{project}}. Your plan is still active for now.',
        lead: "Your payment didn't go through.",
        accent: 'Your plan is still active.',
        body: `
          ${hi}
          ${p('We tried to charge <strong style="color:#F4F4F5;font-weight:600;">{{amount}}</strong> for the {{plan_name}} plan on {{project}}, but the payment failed. This usually means the card expired, the UPI mandate was paused, or the bank declined it.')}
          ${calloutBox('What happens next', 'Razorpay will retry the payment automatically over the next few days. If every retry fails, {{project}} moves to the Hobby plan and sending is limited to 100 emails a day.')}
          ${p('Updating your payment method now keeps everything running without interruption.')}
          ${billingButton}
        `,
      }),
    },
    {
      name: 'billing-subscription-halted',
      subject: '{{project}} moved to the Hobby plan',
      html: billingEmail({
        title: '{{project}} moved to the Hobby plan',
        preheader: 'We could not collect payment, so your {{plan_name}} plan is paused.',
        lead: 'Your {{plan_name}} plan is paused.',
        accent: "We couldn't collect payment.",
        body: `
          ${hi}
          ${p('After several attempts we were unable to charge your payment method, so <strong style="color:#F4F4F5;font-weight:600;">{{project}}</strong> has moved to the Hobby plan.')}
          ${calloutBox('What this means', 'You can keep sending up to 100 emails a day and 3,000 a month. Your contacts, templates, domains and history are all still there.')}
          ${p('Choose a plan again whenever you are ready and your limits come back straight away.')}
          ${buttonPrimary('{{billing_url}}', 'Choose a plan')}
        `,
      }),
    },
    {
      name: 'billing-cancellation-scheduled',
      subject: 'Your {{plan_name}} plan will end on {{period_end}}',
      html: billingEmail({
        title: 'Your {{plan_name}} plan will end on {{period_end}}',
        preheader: 'Your plan stays active until {{period_end}}. No more charges after that.',
        lead: "We've cancelled your renewal.",
        accent: 'Your plan runs until {{period_end}}.',
        body: `
          ${hi}
          ${p('Your {{plan_name}} plan for <strong style="color:#F4F4F5;font-weight:600;">{{project}}</strong> will not renew. You keep every {{plan_name}} limit until <strong style="color:#F4F4F5;font-weight:600;">{{period_end}}</strong>, and you will not be charged again.')}
          ${p('After that, {{project}} moves to the Hobby plan. Nothing is deleted.')}
          ${buttonPrimary('{{billing_url}}', 'Keep my plan')}
          ${p('Changed your mind? Choose the plan again from Billing before {{period_end}}.', 0)}
        `,
      }),
    },
    {
      name: 'billing-subscription-ended',
      subject: '{{project}} is now on the Hobby plan',
      html: billingEmail({
        title: '{{project}} is now on the Hobby plan',
        preheader: 'Your {{plan_name}} plan has ended.',
        lead: 'Your {{plan_name}} plan has ended.',
        accent: "You're on Hobby now.",
        body: `
          ${hi}
          ${p('<strong style="color:#F4F4F5;font-weight:600;">{{project}}</strong> is now on the Hobby plan: 3,000 emails a month and 100 a day. Your contacts, templates, domains and history are all still there.')}
          ${p('Thanks for using {{plan_name}}. You can come back to it, or any other plan, at any time.')}
          ${buttonPrimary('{{pricing_url}}', 'See plans')}
        `,
      }),
    },
    {
      name: 'billing-trial-ending',
      subject: 'Your Team trial ends on {{trial_end}}',
      html: billingEmail({
        title: 'Your Team trial ends on {{trial_end}}',
        preheader: 'Choose a plan to keep your limits after {{trial_end}}.',
        lead: 'Your trial ends soon.',
        accent: 'Pick a plan to keep going.',
        body: `
          ${hi}
          ${p('Your free Team trial for <strong style="color:#F4F4F5;font-weight:600;">{{project}}</strong> ends on <strong style="color:#F4F4F5;font-weight:600;">{{trial_end}}</strong>. Choose a plan before then to keep sending without daily limits.')}
          ${detailsTable([['Indie', '20,000 emails a month'], ['Team', '60,000 emails a month'], ['Business', '200,000 emails a month']])}
          ${p('If you do nothing, {{project}} moves to the Hobby plan (3,000 emails a month) and keeps working.')}
          ${buttonPrimary('{{billing_url}}', 'Choose a plan')}
        `,
      }),
    },
    {
      name: 'billing-trial-ended',
      subject: 'Your Team trial has ended',
      html: billingEmail({
        title: 'Your Team trial has ended',
        preheader: '{{project}} is now on the Hobby plan.',
        lead: 'Your trial has ended.',
        accent: "You're on Hobby now.",
        body: `
          ${hi}
          ${p('Your Team trial for <strong style="color:#F4F4F5;font-weight:600;">{{project}}</strong> is over, so it has moved to the Hobby plan: 3,000 emails a month and 100 a day. Everything you set up is still there.')}
          ${p('Upgrade any time to get your limits back.')}
          ${buttonPrimary('{{billing_url}}', 'Choose a plan')}
        `,
      }),
    },
    {
      name: 'billing-usage-extra',
      subject: "You've used your {{included}} included emails",
      html: billingEmail({
        title: "You've used your {{included}} included emails",
        preheader: 'Sending continues. Extra emails are {{overage_rate}}.',
        lead: "You've used your included emails.",
        accent: 'Sending continues.',
        body: `
          ${hi}
          ${p('<strong style="color:#F4F4F5;font-weight:600;">{{project}}</strong> has sent {{used}} emails this month, past the {{included}} included in your {{plan_name}} plan. Nothing is paused: extra emails are billed at {{overage_rate}} with your next renewal.')}
          ${detailsTable([['Sent this month', '{{used}}'], ['Included', '{{included}}'], ['Monthly limit', '{{ceiling}}'], ['Resets on', '{{reset_date}}']])}
          ${p('Sending pauses at {{ceiling}} emails until {{reset_date}}. If you regularly send this much, a bigger plan costs less than extra emails.')}
          ${billingButton}
        `,
      }),
    },
    {
      name: 'billing-usage-limit',
      subject: '{{project}} reached its monthly email limit',
      html: billingEmail({
        title: '{{project}} reached its monthly email limit',
        preheader: 'Sending is paused until {{reset_date}}. Upgrade to resume now.',
        lead: "You've hit this month's limit.",
        accent: 'Sending is paused.',
        body: `
          ${hi}
          ${p('<strong style="color:#F4F4F5;font-weight:600;">{{project}}</strong> has sent {{used}} emails this month, the most the {{plan_name}} plan allows. New emails are paused until <strong style="color:#F4F4F5;font-weight:600;">{{reset_date}}</strong>.')}
          ${calloutBox('Resume now', 'Upgrade to a bigger plan and sending starts again straight away. Queued broadcasts pick up where they left off.')}
          ${buttonPrimary('{{billing_url}}', 'Upgrade plan')}
        `,
      }),
    },
    {
      name: 'billing-dedicated-ip-active',
      subject: 'Your dedicated IP add-on is active',
      html: billingEmail({
        title: 'Your dedicated IP add-on is active',
        preheader: 'Payment received for the dedicated IP add-on on {{project}}.',
        lead: 'Dedicated IP added.',
        accent: 'Payment received.',
        body: `
          ${hi}
          ${p('Thanks. The dedicated IP add-on is now active on <strong style="color:#F4F4F5;font-weight:600;">{{project}}</strong>. We warm new IPs up gradually, so your mail moves onto it over the next few weeks while delivery stays steady.')}
          ${detailsTable([['Add-on', 'Dedicated IP (monthly)'], ['Paid today', '{{amount}}'], ['Next renewal', '{{next_renewal}}'], ['Payment ID', '{{payment_id}}']])}
          ${billingButton}
        `,
      }),
    },
  ]
}

function templateHtml(build: () => string): string {
  exportSlots = { date: '{{date}}', recentPosts: '{{{recent_posts}}}' }
  try {
    return build()
  } finally {
    exportSlots = undefined
  }
}

export function forkeMailTemplateSources(): ForkeMailTemplateSource[] {
  return [
    ...forkeMailBillingTemplates(),
    { name: 'waitlist-welcome', subject: 'Welcome to the Forke Waitlist!', html: templateHtml(() => buildWelcomeEmail()) },
    { name: 'waitlist-follow-up', subject: 'What’s happening at Forke', html: templateHtml(() => buildWaitlistFollowUpEmail()) },
    { name: 'admin-invitation', subject: 'Action Required: Complete your Forke Admin Setup', html: templateHtml(() => buildAdminInvitationEmail('{{name}}', '{{invite_link}}')) },
    { name: 'account-deletion-scheduled', subject: 'Forke: Your account deletion has been scheduled', html: templateHtml(() => buildAccountDeletionScheduledEmail()) },
    { name: 'account-deletion-reminder', subject: 'Forke: Your account will be deleted tomorrow', html: templateHtml(() => buildAccountDeletionReminderEmail()) },
    { name: 'owner-approved', subject: 'Your Forke owner account is approved', html: templateHtml(() => buildOwnerApprovedEmail('{{name}}', '{{sign_in_link}}')) },
    { name: 'owner-declined', subject: 'Update on your Forke owner application', html: templateHtml(() => buildOwnerDeclinedEmail('{{name}}', '{{reason}}', '{{apply_link}}')) },
    { name: 'owner-first-task', subject: 'Post your first task on Forke', html: templateHtml(() => buildOwnerFirstTaskEmail('{{name}}')) },
    { name: 'owner-banned', subject: 'Your Forke account has been suspended', html: templateHtml(() => buildBannedEmail('{{name}}', 'owner', '{{review_link}}')) },
    { name: 'developer-banned', subject: 'Your Forke account has been suspended', html: templateHtml(() => buildBannedEmail('{{name}}', 'developer', '{{review_link}}')) },
    { name: 'status-incident', subject: '{{subject}}', html: templateHtml(() => buildStatusIncidentEmail()) },
    { name: 'status-subscribe-confirm', subject: 'Confirm Forke status updates', html: templateHtml(() => buildStatusConfirmEmail()) },
    {
      name: 'blog-post',
      kind: 'marketing',
      subject: 'New on the Forke blog: {{title}}',
      html: templateHtml(() =>
        buildBlogEmail({ title: '{{title}}', excerpt: '{{excerpt}}', coverImage: '{{cover_image}}', url: '{{url}}', meta: '{{meta}}', unsubscribe: true })
      ),
    },
    {
      name: 'changelog-update',
      kind: 'marketing',
      subject: 'New in Forke: {{title}}',
      html: templateHtml(() =>
        buildChangelogEmail({
          title: '{{title}}',
          slug: '',
          description: '',
          url: '{{url}}',
          unsubscribe: true,
          slots: { tag: '{{tag}}', date: '{{date_label}}', summary: '{{summary}}', description: '{{{description_html}}}', media: '{{{media_html}}}', highlights: '{{{highlights_html}}}' },
        })
      ),
    },
  ]
}

export interface BlogEmailRecent {
  title: string
  excerpt?: string | null
  coverImage?: string | null
  readingMinutes?: number | null
  url: string
}

export interface BlogEmailData {
  title: string
  excerpt?: string | null
  coverImage?: string | null
  authorName?: string | null
  readingMinutes?: number | null
  publishedAt?: Date | string | null
  url: string
  /** Up to 3 recent posts shown below the featured one, in alternating rows. */
  recentPosts?: BlogEmailRecent[]
  /** Card max-width override (preview only). Real sends use 600. */
  maxWidth?: number
  /** Replaces the date and reading-time line (used to export the Forke Mail template). */
  meta?: string
  /**
   * When true, append an unsubscribe footer. Forke Mail's Broadcasts API REQUIRES an
   * unsubscribe link and substitutes the {{unsubscribe_url}} token at
   * send time. Off for the preview page / any 1:1 use.
   */
  unsubscribe?: boolean
  /** When true, flags this email as a preview of a private/draft post. */
  isDraft?: boolean
}

function formatBlogDate(value: Date | string | null | undefined): string | null {
  if (!value) return null
  const d = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

/**
 * Trim text to ~`max` characters on a word boundary and append a real ellipsis.
 * Email clients can't be trusted with CSS line-clamp, so the blog excerpt is
 * truncated here instead: mirroring the "show a few words then …" behaviour of
 * the blog cards on the site.
 */
function clampText(text: string, max = 140): string {
  const t = text.trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max)
  const lastSpace = cut.lastIndexOf(' ')
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).replace(/[.,;:!?\s]+$/, '') + '…'
}

/**
 * New-blog announcement: echoes the public blog page's featured card: a cover
 * hero, a mono meta row, a serif title, the excerpt, and a "Read more" button.
 *
 * Progressive fade-in: each block is wrapped in a `.fx` class that the <head>
 * <style> starts at opacity:0 and eases to 1 with a staggered delay, the button
 * (`.fx-cta`) revealing last. Clients that strip <style> (Gmail) ignore all of
 * it and render everything visible immediately, so nothing is ever hidden.
 */
/** Hero/thumbnail image for a post (falls back to a serif "F" placeholder). */
function blogImg(src: string | null | undefined, alt: string, href: string, radius = 14): string {
  if (src) {
    return `<a href="${href}" target="_blank" style="text-decoration:none;display:block;line-height:0;"><img src="${src}" alt="${alt}" style="width:100%;height:auto;display:block;border-radius:${radius}px;border:1px solid ${BRAND.hairline};" /></a>`
  }
  return `<a href="${href}" target="_blank" style="text-decoration:none;display:block;line-height:0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-radius:${radius}px;border:1px solid ${BRAND.hairline};background:rgba(255,255,255,0.02);"><tr><td align="center" style="height:140px;font-family:${BRAND.serif};font-size:48px;color:rgba(255,255,255,0.10);">F</td></tr></table></a>`
}

/** One alternating "latest" row: image-then-text in source order (so it stacks
 *  photo-on-top on phones); `imgRight` only flips the visual side via dir=rtl. */
function blogRecentRow(r: BlogEmailRecent, imgRight: boolean): string {
  const mins = r.readingMinutes && r.readingMinutes > 0 ? r.readingMinutes : 1
  // 16:9 thumbnail: the cover fills a fixed 16:9 box (email clients can't crop an <img> to a
  // ratio). 240x135 beside the text; full width x 56.25% when the row stacks on phones.
  const cover = r.coverImage
    ? `<a href="${r.url}" target="_blank" style="display:block;text-decoration:none;line-height:0;"><div class="nthumb-img" role="img" aria-label="${r.title}" style="width:100%;height:135px;border-radius:12px;border:1px solid ${BRAND.hairline};background-color:${BRAND.cardSoft};background-image:url('${r.coverImage}');background-size:cover;background-position:center;background-repeat:no-repeat;"></div></a>`
    : blogImg(null, r.title, r.url, 12)
  const thumb = `<div class="ncol nthumb" style="display:inline-block;width:44%;min-width:200px;vertical-align:top;direction:ltr;text-align:left;">${cover}</div>`
  const text = `<div class="ncol ntext" style="display:inline-block;width:52%;min-width:200px;vertical-align:top;direction:ltr;text-align:left;">
      <div style="font-family:${BRAND.mono};font-size:10px;letter-spacing:0.1em;text-transform:uppercase;color:${BRAND.accent};margin:0 0 8px;">${mins} min read</div>
      <a href="${r.url}" target="_blank" style="text-decoration:none;"><h3 style="font-family:${BRAND.sans};font-size:17px;font-weight:600;letter-spacing:-0.02em;line-height:1.3;color:${BRAND.textHigh};margin:0 0 8px;">${r.title}</h3></a>
      ${r.excerpt?.trim() ? `<p style="font-family:${BRAND.sans};font-size:13.5px;line-height:1.6;color:${BRAND.textBody};margin:0;">${clampText(r.excerpt, 105)}</p>` : ''}
    </div>`
  const spacer = `<!--[if !mso]><!--><span class="ngap" style="display:inline-block;width:4%;"></span><!--<![endif]-->`
  return `<div class="nrow" style="font-size:0;margin:0 0 24px;direction:${imgRight ? 'rtl' : 'ltr'};">${thumb}${spacer}${text}</div>`
}

/** Footer-style social row: Instagram · LinkedIn · GitHub bordered icon tiles. */
function blogSocials(): string {
  // Same buttons as the site footer: 36px, 10px corners, faint fill + hairline, Remix icons
  // (rendered to PNG in /forke-assets/email-icons since email clients can't show SVG/icon fonts).
  const tile = (href: string, icon: string, alt: string) => `<td style="padding:0 8px 0 0;">
      <a href="${href}" target="_blank" title="${alt}" style="display:block;width:36px;height:36px;border:1px solid rgba(255,255,255,0.10);border-radius:10px;background:rgba(255,255,255,0.03);text-decoration:none;line-height:0;">
        <img src="${BRAND.baseUrl}/forke-assets/email-icons/${icon}.png" width="16" height="16" alt="${alt}" class="social-icon-img" style="display:block;width:16px;height:16px;margin:10px auto 0 auto;border:0;outline:none;" />
      </a>
    </td>`
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="left">
      <tr>
        ${tile('https://x.com/forkespace', 'x', 'X')}
        ${tile('https://www.linkedin.com/company/forke/', 'linkedin', 'LinkedIn')}
        ${tile('https://www.instagram.com/forke.space/', 'instagram', 'Instagram')}
        ${tile('https://www.threads.com/@forke.space', 'threads', 'Threads')}
        ${tile('https://www.facebook.com/people/Forke/61591130679350/', 'facebook', 'Facebook')}
        ${tile('https://github.com/forke-org', 'github', 'GitHub')}
        ${tile('mailto:support@forke.space', 'mail', 'Email support@forke.space')}
      </tr>
    </table>
  `
}

/**
 * New-blog newsletter: Apple-Newsroom featured post (centered kicker, title,
 * hero, excerpt, Read more), then the latest 3 posts in alternating image/text
 * rows (stacking photo-on-top on phones), then a social row.
 */
export function buildBlogEmail(data: BlogEmailData): string {
  const publicBase = resolveMarketingUrl()
  let targetUrl = data.url || `${publicBase}/blogs`
  if (targetUrl.includes('admin.forke.space') || targetUrl.includes('localhost')) {
    targetUrl = targetUrl.replace(/https?:\/\/(admin\.forke\.space|localhost:\d+)/, publicBase)
  }

  const dateStr = formatBlogDate(data.publishedAt)
  const minutes = data.readingMinutes && data.readingMinutes > 0 ? data.readingMinutes : 1

  const metaLine = data.meta ?? [dateStr, `${minutes} min read`].filter(Boolean).join(' · ')
  const excerptLine = data.excerpt?.trim()
    ? `<p style="font-family:${BRAND.sans};font-size:15px;line-height:1.7;color:${BRAND.textBody};margin:0 0 12px;">${clampText(data.excerpt, 150)}</p>`
    : ''

  // Broadcasts require an unsubscribe link; Forke Mail swaps the token at send time.
  const footerExtra = data.unsubscribe
    ? `<p style="font-family:${BRAND.sans};font-size:11px;line-height:1.6;color:${BRAND.textFaint};margin:14px 0 0 0;">
         You're receiving this because you subscribed to Forke updates.
         <a href="{{unsubscribe_url}}" style="color:${BRAND.textMuted};text-decoration:underline;">Unsubscribe</a>.
       </p>`
    : ''

  return emailShell({
    maxWidth: data.maxWidth,
    title: data.title,
    preheader: (data.isDraft ? '[DRAFT PREVIEW] ' : '') + (data.excerpt?.trim() || `New on the Forke blog: ${data.title}`),
    footerLabel: 'New Blog Post',
    draftNotice: data.isDraft,
    footerExtra,
    fullBleedBody: true,
    recentPosts: data.recentPosts,
    bodyHtml: `
      <!-- Featured (Apple-Newsroom) -->
      <table width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="email-pad" style="padding:0 28px 24px;">
        <p style="font-family:${BRAND.mono};font-size:10.5px;letter-spacing:0.14em;text-transform:uppercase;color:${BRAND.accentText};margin:0 0 16px;">From the Forke blog</p>
        <h1 class="email-headline" style="font-family:${BRAND.sans};font-size:38px;font-weight:500;letter-spacing:-0.04em;line-height:1.06;color:${BRAND.textHigh};margin:0;"><a href="${targetUrl}" target="_blank" style="color:${BRAND.textHigh};text-decoration:none;">${data.title}</a></h1>
      </td></tr>
      <tr><td class="email-pad" style="padding:0 20px;line-height:0;font-size:0;"><div>${blogImg(data.coverImage, data.title, targetUrl, 14)}</div></td></tr>
      <tr><td class="email-pad" style="padding:24px 28px 8px;">
        ${excerptLine}
        <p style="font-family:${BRAND.mono};font-size:11px;color:${BRAND.textFaint};margin:0 0 22px;">${metaLine}</p>
        <div>${buttonPrimary(targetUrl, 'Read more')}</div>
      </td></tr>
      </table>
    `,
  })
}

export interface ChangelogEmailData {
  title: string
  slug: string
  tag?: string
  description: string
  improvements?: string[]
  fixes?: string[]
  mediaUrl?: string
  mediaType?: 'none' | 'image' | 'video'
  publishedAt?: string | Date
  url?: string
  unsubscribe?: boolean
  maxWidth?: number
  recentPosts?: BlogEmailRecent[]
  /** When true, flags this email as a preview of a private/draft changelog. */
  isDraft?: boolean
  /** Replaces the computed pieces with Forke Mail template placeholders. */
  slots?: { tag: string; date: string; summary: string } & ChangelogBlocks
}

export interface ChangelogBlocks {
  description: string
  media: string
  highlights: string
}

/**
 * The changelog's banner. Email clients can't play video, so a video shows its poster frame
 * (with a play button drawn on it) linked to the changelog page, plus a "Watch the video" link.
 * Uploads from before posters existed fall back to a plain "Watch the release video" card.
 */
function changelogMedia(url: string, title: string, changelogUrl: string): string {
  const frame = (inner: string) =>
    `<tr><td class="email-media-td email-pad" style="padding:0 20px;line-height:0;font-size:0;"><div style="border-radius:12px;overflow:hidden;border:1px solid ${BRAND.hairlineSoft};">${inner}</div></td></tr>`
  if (!isVideoUrl(url)) return frame(blogImg(url, title, changelogUrl, 12))

  const watch = `<tr><td class="email-pad" style="padding:10px 20px 0;"><a href="${changelogUrl}" target="_blank" style="font-family:${BRAND.mono};font-size:10.5px;letter-spacing:0.12em;text-transform:uppercase;color:${BRAND.accent};text-decoration:none;">&#9654;&nbsp; Watch the video on forke.space</a></td></tr>`
  const poster = posterFor(url, 'play')
  if (poster) return frame(blogImg(poster, `${title} (video)`, changelogUrl, 12)) + watch

  return frame(
    `<a href="${changelogUrl}" target="_blank" style="text-decoration:none;display:block;line-height:normal;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BRAND.card};"><tr><td align="center" style="padding:44px 20px;font-family:${BRAND.sans};font-size:14px;font-weight:600;color:${BRAND.textHigh};">&#9654;&nbsp; Watch the release video</td></tr></table></a>`,
  )
}

/** The changelog's variable sections, shared by the live email and the Forke Mail template data. */
export function changelogBlocks(data: Pick<ChangelogEmailData, 'title' | 'description' | 'improvements' | 'fixes' | 'mediaUrl'>, changelogUrl: string): ChangelogBlocks {
  const improvementsList = (data.improvements || []).filter((s) => s.trim())
  const fixesList = (data.fixes || []).filter((s) => s.trim())

  let highlights = ''
  if (improvementsList.length > 0 || fixesList.length > 0) {
    const impSection =
      improvementsList.length > 0
        ? `<td class="email-highlights-col" style="vertical-align:top;padding:12px;width:50%;">
            <p style="font-family:${BRAND.mono};font-size:10px;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:${BRAND.accent};margin:0 0 10px;">IMPROVEMENTS</p>
            <ul style="margin:0;padding-left:14px;color:${BRAND.textBody};font-family:${BRAND.sans};font-size:13px;line-height:1.6;">
              ${improvementsList.map((item) => `<li style="margin-bottom:6px;">${item}</li>`).join('')}
            </ul>
          </td>`
        : ''
    const fixSection =
      fixesList.length > 0
        ? `<td class="email-highlights-col" style="vertical-align:top;padding:12px;width:50%;">
            <p style="font-family:${BRAND.mono};font-size:10px;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:#34D399;margin:0 0 10px;">FIXES</p>
            <ul style="margin:0;padding-left:14px;color:${BRAND.textBody};font-family:${BRAND.sans};font-size:13px;line-height:1.6;">
              ${fixesList.map((item) => `<li style="margin-bottom:6px;">${item}</li>`).join('')}
            </ul>
          </td>`
        : ''
    highlights = `
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 16px;background:${BRAND.card};border:1px solid ${BRAND.hairlineSoft};border-radius:12px;">
        <tr>${impSection}${fixSection}</tr>
      </table>
    `
  }

  const media = data.mediaUrl ? changelogMedia(data.mediaUrl, data.title, changelogUrl) : ''

  const paragraphs = (data.description || '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
  const description = paragraphs
    .map(
      (para, idx) =>
        `<p style="font-family:${BRAND.sans};font-size:15px;line-height:1.7;color:${BRAND.textBody};margin:0 0 ${
          idx === paragraphs.length - 1 ? 16 : 14
        }px 0;text-align:left;white-space:pre-line;">${para.replace(/\n/g, '<br />')}</p>`
    )
    .join('')

  return { description, media, highlights }
}

/**
 * Finalized official Forke Changelog email template matching brand standards.
 */
export function buildChangelogEmail(data: ChangelogEmailData): string {
  const publicBase = resolveMarketingUrl()
  let changelogUrl = data.url || `${publicBase}/changelog`
  if (changelogUrl.includes('admin.forke.space') || changelogUrl.includes('localhost')) {
    changelogUrl = changelogUrl.replace(/https?:\/\/(admin\.forke\.space|localhost:\d+)/, publicBase)
  }
  const tagLabel = data.slots?.tag ?? (data.tag || 'FEATURE').toUpperCase()
  const dateStr = data.slots ? data.slots.date : data.publishedAt
    ? new Date(data.publishedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

  const blocks = data.slots ?? changelogBlocks(data, changelogUrl)
  const highlightsHtml = blocks.highlights
  const mediaRow = blocks.media
  const footerExtra = data.unsubscribe
    ? `<p style="font-family:${BRAND.sans};font-size:11px;line-height:1.6;color:${BRAND.textFaint};margin:14px 0 0 0;">
         You're receiving this because you subscribed to Forke release updates.
         <a href="{{unsubscribe_url}}" style="color:${BRAND.textMuted};text-decoration:underline;">Unsubscribe</a>.
       </p>`
    : ''

  const descriptionHtml = blocks.description
  return emailShell({
    maxWidth: data.maxWidth,
    title: data.title,
    banner: 'main-banner.png',
    preheader: (data.isDraft ? '[DRAFT PREVIEW] ' : '') + (data.slots?.summary ?? ((data.description || '').replace(/\s+/g, ' ').trim().slice(0, 140) || `New in Forke Changelog: ${data.title}`)),
    footerLabel: 'Forke Release Notes',
    draftNotice: data.isDraft,
    footerExtra,
    fullBleedBody: true,
    recentPosts: data.recentPosts,
    bodyHtml: `
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td class="email-pad" style="padding:0 28px 20px;">
            <p style="font-family:${BRAND.mono};font-size:10.5px;letter-spacing:0.14em;text-transform:uppercase;color:${BRAND.accentText};margin:0 0 14px;">
              From the Forke changelog &middot; ${tagLabel}
            </p>
            <h1 class="email-headline" style="font-family:${BRAND.sans};font-size:36px;font-weight:500;letter-spacing:-0.04em;line-height:1.06;color:${BRAND.textHigh};margin:0 0 18px;">
              <a href="${changelogUrl}" target="_blank" style="color:${BRAND.textHigh};text-decoration:none;">${data.title}</a>
            </h1>
            ${descriptionHtml}
            <p style="font-family:${BRAND.mono};font-size:11px;color:${BRAND.textFaint};margin:16px 0 20px;">
              ${dateStr} &middot; Release Note
            </p>
          </td>
        </tr>
        ${mediaRow}
        <tr>
          <td class="email-pad" style="padding:16px 28px 8px;">
            ${highlightsHtml}
            <div style="margin-top:24px;">
              ${buttonPrimary(changelogUrl, 'View Full Changelog')}
            </div>
          </td>
        </tr>
      </table>
    `,
  })
}

// ----------------------------------------------------------------------------
// Public senders: signatures, subjects, and from-addresses unchanged.
// ----------------------------------------------------------------------------

// ----------------------------------------------------------------------------
// Forke Mail Broadcasts API, for BULK subscriber sends (e.g. blog announcements).
// Unlike the per-recipient /emails endpoint (metered against the daily quota),
// a broadcast goes to a whole audience in one operation, shows up under the
// "Broadcasts" tab, and is the right tool for newsletters. Subscribers live in
// our Postgres `subscribers` table, NOT in Forke Mail, so before sending we sync
// the DB emails into a Forke Mail audience as contacts.
// ----------------------------------------------------------------------------

// All email goes through the Forke Mail API.
const MAIL_API = (process.env.EMAIL_API_URL || 'https://mail.forke.space/api/forke-mail').replace(/\/+$/, '')

/**
 * Subscribers who should receive a broadcast on `topic`: status active, not
 * paused, and not opted out of the topic. Statuses are mirrored from Forke Mail
 * by /api/webhooks/forke-mail.
 */
async function loadBroadcastRecipients(topic: string): Promise<string[]> {
  const { db } = await import('./db')
  const { sql } = await import('drizzle-orm')
  const result = await db.execute(sql`
    SELECT DISTINCT ON (lower(email)) trim(email) AS email
    FROM public.subscribers
    WHERE status = 'active'
      AND (paused_until IS NULL OR paused_until <= now())
      AND NOT (${topic} = ANY(topics_opted_out))
      AND trim(email) <> ''
    ORDER BY lower(email)`)
  const rows = ((result as any).rows ?? result) as { email: string }[]
  return rows.map((r) => r.email)
}

function resolveAudienceId(): string {
  let id = process.env.FORKE_MAIL_AUDIENCE_ID || ''
  if (id.startsWith('"') && id.endsWith('"')) id = id.slice(1, -1)
  if (id.startsWith("'") && id.endsWith("'")) id = id.slice(1, -1)
  id = id.trim()
  return id
}

async function mailApiFetch(path: string, init: RequestInit, apiKey: string, maxRetries = 3): Promise<Response> {
  let attempt = 0
  while (true) {
    const res = await fetch(`${MAIL_API}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        ...(init.headers || {}),
      },
    })

    if (res.status === 429 && attempt < maxRetries) {
      attempt++
      const retryAfterHeader = res.headers.get('retry-after')
      const waitMs = retryAfterHeader ? Math.max(1000, parseInt(retryAfterHeader, 10) * 1000) : 1000 * Math.pow(2, attempt)
      console.warn(`Forke Mail rate limit hit (429) on ${path}. Backing off for ${waitMs}ms (attempt ${attempt}/${maxRetries})…`)
      await sleep(waitMs)
      continue
    }

    return res
  }
}

async function findAudienceByName(name: string, apiKey: string): Promise<string | null> {
  try {
    const res = await mailApiFetch('/audiences', { method: 'GET' }, apiKey)
    if (!res.ok) return null
    const json = (await res.json()) as { data?: { id: string; name: string }[] }
    const match = json.data?.find((a) => a.name === name)
    return match?.id ?? null
  } catch {
    return null
  }
}

/** Ensure an audience exists; returns its id. Uses FORKE_MAIL_AUDIENCE_ID if set. */
async function ensureAudience(apiKey: string): Promise<string | null> {
  const configured = resolveAudienceId()
  if (configured) return configured

  // Try to find an existing audience first
  const existingId = await findAudienceByName('Forke Subscribers', apiKey)
  if (existingId) return existingId

  // No id configured: create a default audience so the flow still works.
  try {
    const res = await mailApiFetch('/audiences', {
      method: 'POST',
      body: JSON.stringify({ name: 'Forke Subscribers' }),
    }, apiKey)
    if (!res.ok) {
      console.error('Failed to create Forke Mail audience:', await res.text())
      return null
    }
    const json = (await res.json()) as { id?: string }
    console.warn(`Created Forke Mail audience ${json.id}. Set FORKE_MAIL_AUDIENCE_ID=${json.id} to reuse it.`)
    return json.id ?? null
  } catch (err) {
    console.error('Error creating Forke Mail audience:', err)
    return null
  }
}

/** Number of recipients Forke Mail actually queued (after suppressions and topic opt-outs). */
async function queuedRecipients(res: Response, fallback: number): Promise<number> {
  try {
    const json = (await res.clone().json()) as { recipients?: number }
    return typeof json.recipients === 'number' ? json.recipients : fallback
  } catch {
    return fallback
  }
}

/**
 * Remove a deleted subscriber from Forke Mail so they stop receiving
 * broadcasts. Their suppression record (if any) is kept by Forke Mail.
 * Returns true when the contact is gone (or was never synced).
 */
export async function removeSubscriberFromForkeMail(email: string): Promise<boolean> {
  const apiKey = resolveMailApiKey()
  if (!apiKey) return false
  try {
    const audienceId = resolveAudienceId() || (await findAudienceByName('Forke Subscribers', apiKey))
    if (!audienceId) return true
    const res = await mailApiFetch(
      `/audiences/${audienceId}/contacts/${encodeURIComponent(email.trim().toLowerCase())}`,
      { method: 'DELETE' },
      apiKey
    )
    return res.ok || res.status === 404
  } catch (err) {
    console.error('Failed to remove subscriber from Forke Mail:', err)
    return false
  }
}

/**
 * Sync DB subscriber emails into a Forke Mail audience as contacts. Idempotent:
 * Forke Mail treats re-adding an existing contact as a no-op (we ignore 409/already
 * exists). Uses concurrent chunks for high performance while staying within rate limits.
 */
async function syncContactsToAudience(audienceId: string, emails: string[], apiKey: string): Promise<number> {
  let synced = 0
  const chunkSize = 4
  for (let i = 0; i < emails.length; i += chunkSize) {
    const chunk = emails.slice(i, i + chunkSize)
    await Promise.all(
      chunk.map(async (email) => {
        try {
          const res = await mailApiFetch(
            `/audiences/${audienceId}/contacts`,
            {
              method: 'POST',
              body: JSON.stringify({ email, unsubscribed: false }),
            },
            apiKey
          )
          // 200/201 = created; 409/422 = already a contact, both are fine.
          if (res.ok || res.status === 409 || res.status === 422) synced++
          else console.warn(`Contact sync for ${email} returned ${res.status}:`, await res.text())
        } catch (err) {
          console.warn(`Contact sync threw for ${email}:`, err)
        }
      })
    )
    if (i + chunkSize < emails.length) {
      await sleep(250)
    }
  }
  // Brief pause before broadcast creation to let Forke Mail rate limit bucket fully recover
  await sleep(1000)
  return synced
}

/**
 * Announce a newly-published blog to every subscriber via Forke Mail's Broadcasts
 * API (one audience send: does NOT burn the per-recipient daily quota). Fully
 * fail-soft: a missing key/audience or a Forke Mail hiccup logs and returns a zero
 * result; it must never block or throw into the blog-publish action.
 *
 * The DB import is lazy so this module stays importable in non-DB contexts
 * (e.g. the email preview page renders builders without ever touching Postgres).
 */
export async function sendBlogPublishedBroadcast(blog: {
  id?: string
  title: string
  slug: string
  excerpt?: string | null
  coverImage?: string | null
  authorName?: string | null
  readingMinutes?: number | null
  publishedAt?: Date | string | null
}): Promise<{ success: boolean; sentCount: number; broadcastId?: string; error?: string }> {
  const apiKey = resolveMailApiKey()
  if (!apiKey) {
    console.warn('⚠️ FORKE_MAIL_API_KEY is not configured. Skipping blog broadcast.')
    return { success: false, sentCount: 0 }
  }

  // Resolve recipients: active, not paused, and not opted out of this topic.
  let emails: string[] = []
  try {
    emails = await loadBroadcastRecipients('blog')
  } catch (err) {
    console.error('Failed to load subscribers for blog broadcast:', err)
    return { success: false, sentCount: 0 }
  }
  if (emails.length === 0) return { success: true, sentCount: 0 }

  // 1) Ensure an audience and 2) sync our subscribers into it as contacts.
  const audienceId = await ensureAudience(apiKey)
  if (!audienceId) return { success: false, sentCount: 0 }
  const synced = await syncContactsToAudience(audienceId, emails, apiKey)

  const url = editorialEmailUrl(`/blogs/${blog.slug}`)

  // Latest 3 OTHER published posts, newest first, for the "Latest from the blog"
  // section. Best-effort: a query failure just omits the section.
  const recentPosts = await getRecentPostsForEmail(blog.slug)

  const minutes = blog.readingMinutes && blog.readingMinutes > 0 ? blog.readingMinutes : 1
  const templateData = {
    title: blog.title,
    excerpt: blog.excerpt?.trim() ? clampText(blog.excerpt, 150) : '',
    cover_image: blog.coverImage || `${BRAND.baseUrl}/forke-assets/email-banners/main-banner.png`,
    url,
    meta: [formatBlogDate(blog.publishedAt), `${minutes} min read`].filter(Boolean).join(' · '),
    recent_posts: recentPostsBlock(recentPosts),
  }
  const subject = `New on the Forke blog: ${blog.title}`

  try {
    // 3) Create the broadcast against the audience.
    const createRes = await mailApiFetch('/broadcasts', {
      method: 'POST',
      body: JSON.stringify({
        ...(resolveBroadcastSegment() ? { segment: resolveBroadcastSegment() } : { audience_id: audienceId }),
        topic: 'blog',
        from: 'Forke Blog <blog@forke.space>',
        reply_to: 'support@forke.space',
        subject,
        template: 'blog-post',
        data: templateData,
        name: `Blog: ${blog.title}`.slice(0, 68),
      }),
    }, apiKey)
    if (!createRes.ok) {
      const errText = await createRes.text()
      console.error('Failed to create Forke Mail broadcast:', errText)
      return { success: false, sentCount: 0, error: errText }
    }
    const broadcast = (await createRes.json()) as { id: string }
    const broadcastId = broadcast.id

    // 4) Send it now, with retries.
    //
    // Forke Mail can return a transient error if /send is called in the same instant
    // the broadcast is created (e.g. status 400 "broadcast is still processing").
    // We retry with exponential backoff before giving up.
    let lastError = ''
    for (let attempt = 1; attempt <= 4; attempt++) {
      const sendRes = await mailApiFetch(
        `/broadcasts/${broadcastId}/send`,
        {
          method: 'POST',
          body: JSON.stringify({}),
        },
        apiKey
      )
      if (sendRes.ok) {
        return {
          success: true,
          sentCount: await queuedRecipients(sendRes, synced),
          broadcastId,
        }
      }
      lastError = await sendRes.text()
      console.warn(`Forke Mail broadcast send attempt ${attempt} failed:`, lastError)
      if (attempt < 4) {
        await new Promise((r) => setTimeout(r, 600 * Math.pow(2, attempt - 1)))
      }
    }
    return {
      success: false,
      sentCount: 0,
      broadcastId,
      error: lastError,
    }
  } catch (err) {
    console.error('Failed to dispatch blog broadcast:', err)
    return {
      success: false,
      sentCount: 0,
      error: err instanceof Error ? err.message : 'Unknown error',
    }
  }
}

/**
 * Announce a newly-published changelog release to every subscriber via Forke Mail's Broadcasts API.
 * Uses the exact same audience synchronization as sendBlogPublishedBroadcast.
 */
export async function sendChangelogPublishedBroadcast(changelog: {
  id?: string
  title: string
  slug?: string
  tag?: string
  description: string
  improvements?: string[]
  fixes?: string[]
  mediaUrl?: string | null
  mediaType?: 'none' | 'image' | 'video'
  publishedAt?: Date | string | null
}): Promise<{ success: boolean; sentCount: number; broadcastId?: string; error?: string }> {
  const apiKey = resolveMailApiKey()
  if (!apiKey) {
    console.warn('⚠️ FORKE_MAIL_API_KEY is not configured. Skipping changelog broadcast.')
    return { success: false, sentCount: 0, error: 'FORKE_MAIL_API_KEY is not configured.' }
  }

  // Resolve recipients: active, not paused, and not opted out of this topic.
  let emails: string[] = []
  try {
    emails = await loadBroadcastRecipients('changelog')
  } catch (err) {
    console.error('Failed to load subscribers for changelog broadcast:', err)
    return { success: false, sentCount: 0, error: 'Failed to load subscribers from database.' }
  }
  if (emails.length === 0) return { success: true, sentCount: 0 }

  // 1) Ensure an audience and 2) sync our subscribers into it as contacts.
  const audienceId = await ensureAudience(apiKey)
  if (!audienceId) return { success: false, sentCount: 0, error: 'Failed to ensure Forke Mail audience.' }
  const synced = await syncContactsToAudience(audienceId, emails, apiKey)

  const changelogUrl = editorialEmailUrl('/changelog')
  const recentPosts = await getRecentPostsForEmail()

  const blocks = changelogBlocks(
    { title: changelog.title, description: changelog.description, improvements: changelog.improvements, fixes: changelog.fixes, mediaUrl: changelog.mediaUrl || undefined },
    changelogUrl
  )
  const templateData = {
    title: changelog.title,
    url: changelogUrl,
    tag: (changelog.tag || 'FEATURE').toUpperCase(),
    date_label: new Date(changelog.publishedAt || Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    summary: (changelog.description || '').replace(/\s+/g, ' ').trim().slice(0, 140) || `New in Forke Changelog: ${changelog.title}`,
    description_html: blocks.description,
    media_html: blocks.media,
    highlights_html: blocks.highlights,
    recent_posts: recentPostsBlock(recentPosts),
  }
  const subject = `New in Forke: ${changelog.title}`

  try {
    // 3) Create the broadcast against the audience.
    const createRes = await mailApiFetch(
      '/broadcasts',
      {
        method: 'POST',
        body: JSON.stringify({
          ...(resolveBroadcastSegment() ? { segment: resolveBroadcastSegment() } : { audience_id: audienceId }),
        topic: 'changelog',
          from: 'Forke Changelog <changelog@forke.space>',
          reply_to: 'support@forke.space',
          subject,
          template: 'changelog-update',
          data: templateData,
          name: `Changelog: ${changelog.title}`.slice(0, 68),
        }),
      },
      apiKey
    )
    if (!createRes.ok) {
      const errText = await createRes.text()
      console.error('Failed to create Forke Mail changelog broadcast:', errText)
      return { success: false, sentCount: 0, error: errText }
    }
    const broadcast = (await createRes.json()) as { id: string }
    const broadcastId = broadcast.id

    // 4) Send it now, with retries.
    let lastError = ''
    for (let attempt = 1; attempt <= 4; attempt++) {
      const sendRes = await mailApiFetch(
        `/broadcasts/${broadcastId}/send`,
        {
          method: 'POST',
          body: JSON.stringify({}),
        },
        apiKey
      )

      if (sendRes.ok) {
        const queued = await queuedRecipients(sendRes, synced)
        console.log(`Changelog broadcast queued for ${queued} recipients (${synced} contacts synced).`)
        return { success: true, sentCount: queued, broadcastId }
      }

      lastError = await sendRes.text()
      console.error(`Changelog broadcast send attempt ${attempt}/4 failed (${sendRes.status}):`, lastError)

      const transient = sendRes.status === 429 || sendRes.status >= 500
      if (!transient) break
      await sleep(attempt * 800)
    }

    console.error('Failed to send Forke Mail changelog broadcast after retries:', lastError)
    return { success: false, sentCount: 0, broadcastId, error: lastError }
  } catch (err) {
    console.error('Error dispatching changelog broadcast:', err)
    return { success: false, sentCount: 0, error: err instanceof Error ? err.message : String(err) }
  }
}

export async function getRecentPostsForEmail(excludeSlug?: string): Promise<BlogEmailRecent[]> {
  try {
    const { db } = await import('./db')
    const { blogs } = await import('./db/schema')
    const { eq, and, ne, desc } = await import('drizzle-orm')
    const condition = excludeSlug
      ? and(eq(blogs.status, 'published'), ne(blogs.slug, excludeSlug))
      : eq(blogs.status, 'published')
    const rows = await db
      .select({
        title: blogs.title,
        slug: blogs.slug,
        excerpt: blogs.excerpt,
        coverImage: blogs.coverImage,
        readingMinutes: blogs.readingMinutes,
      })
      .from(blogs)
      .where(condition)
      .orderBy(desc(blogs.publishedAt))
      .limit(3)
    return rows.map((r) => ({
      title: r.title,
      excerpt: r.excerpt,
      coverImage: r.coverImage,
      readingMinutes: r.readingMinutes,
      url: editorialEmailUrl(`/blogs/${r.slug}`),
    }))
  } catch (err) {
    console.error('Failed to load recent posts for email:', err)
    return []
  }
}

export async function sendAdminInvitation(
  toEmail: string,
  name: string,
  inviteLink: string
): Promise<boolean> {
  const recent_posts = recentPostsBlock(await getRecentPostsForEmail())
  return sendTemplateEmail(toEmail, 'admin-invitation', { name, invite_link: inviteLink, recent_posts }, 'admin invitation', 'Forke Onboarding <onboarding@forke.space>')
}

export async function sendOwnerApprovedEmail(toEmail: string, name: string): Promise<boolean> {
  const recent_posts = recentPostsBlock(await getRecentPostsForEmail())
  const sent = await sendTemplateEmail(toEmail, 'owner-approved', { name, sign_in_link: `${resolveDashboardUrl()}/signin`, recent_posts }, 'owner approval', 'Forke Approvals <approvals@forke.space>')
  await trackForkeMailEvent(toEmail, 'owner.approved', { first_name: name })
  return sent
}

export async function sendOwnerDeclinedEmail(toEmail: string, name: string, reason: string): Promise<boolean> {
  const recent_posts = recentPostsBlock(await getRecentPostsForEmail())
  const safeReason = (reason || '').trim() || 'Your application did not meet our current onboarding criteria.'
  return sendTemplateEmail(toEmail, 'owner-declined', { name, reason: safeReason, apply_link: `${resolveDashboardUrl()}/signin`, recent_posts }, 'owner decline', 'Forke Approvals <approvals@forke.space>')
}

async function sendBannedEmail(toEmail: string, name: string, accountKind: 'owner' | 'developer'): Promise<boolean> {
  const recent_posts = recentPostsBlock(await getRecentPostsForEmail())
  return sendTemplateEmail(toEmail, `${accountKind}-banned`, { name, review_link: `${resolveDashboardUrl()}/auth-error?error=AccessDenied`, recent_posts }, `${accountKind} ban`, 'Forke Bans <bans@forke.space>')
}

export async function sendOwnerBannedEmail(toEmail: string, name: string): Promise<boolean> {
  return sendBannedEmail(toEmail, name, 'owner')
}

export async function sendDeveloperBannedEmail(toEmail: string, name: string): Promise<boolean> {
  return sendBannedEmail(toEmail, name, 'developer')
}

/**
 * Dynamic helper to ensure an audience exists in Forke Mail by name.
 */
async function ensureAudienceByName(name: string, apiKey: string): Promise<string | null> {
  const existingId = await findAudienceByName(name, apiKey)
  if (existingId) return existingId

  try {
    const res = await mailApiFetch('/audiences', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }, apiKey)
    if (!res.ok) {
      console.error(`Failed to create Forke Mail audience "${name}":`, await res.text())
      return null
    }
    const json = (await res.json()) as { id?: string }
    return json.id ?? null
  } catch (err) {
    console.error(`Error creating Forke Mail audience "${name}":`, err)
    return null
  }
}

/**
 * Sync active database administrators to the "Forke Admins" Forke Mail audience.
 */
export async function syncAdminsToForkeMail(): Promise<{ success: boolean; syncedCount: number }> {
  const apiKey = resolveMailApiKey()
  if (!apiKey) {
    console.warn('⚠️ FORKE_MAIL_API_KEY is not configured. Skipping admin sync.')
    return { success: false, syncedCount: 0 }
  }

  try {
    const { db } = await import('./db')
    const { admins } = await import('./db/schema')
    const { eq } = await import('drizzle-orm')

    const activeAdmins = await db
      .select({ email: admins.email })
      .from(admins)
      .where(eq(admins.isDisabled, false))

    const emails = activeAdmins.map((a) => a.email).filter(Boolean)
    if (emails.length === 0) {
      return { success: true, syncedCount: 0 }
    }

    const audienceId = await ensureAudienceByName('Forke Admins', apiKey)
    if (!audienceId) {
      return { success: false, syncedCount: 0 }
    }

    const syncedCount = await syncContactsToAudience(audienceId, emails, apiKey)
    return { success: true, syncedCount }
  } catch (err) {
    console.error('Error syncing admins to Forke Mail:', err)
    return { success: false, syncedCount: 0 }
  }
}

/**
 * Database backup notification email HTML template.
 */
export function buildDatabaseBackupEmail(
  downloadUrl: string,
  expiryTime: string,
  recentPosts?: BlogEmailRecent[],
  maxWidth?: number
): string {
  return emailShell({
    maxWidth,
    recentPosts,
    title: 'Forke: Database Backup',
    preheader: 'Your database backup is ready. Link expires in 12 hours.',
    banner: 'main-banner.png',
    footerLabel: 'Automated Database Backup',
    bodyHtml: `
      ${heading('Database backup.', 'Ready.')}
      ${p('A full backup of the public schema has been compiled into a ZIP archive.')}
      ${calloutBox(
        '⚠️ Security Warning',
        `This download link contains sensitive database information and will expire at <strong>${expiryTime}</strong> (in 12 hours). Do not share this email or link.`
      )}
      ${p('Click the button below to download the backup archive:')}
      ${buttonPrimary(downloadUrl, 'Download backup ZIP')}
      ${fallbackLink(downloadUrl)}
    `,
  })
}

/**
 * Dispatches database backup notification emails to all active admins.
 */
export async function sendDatabaseBackupNotification(
  downloadUrl: string,
  expiryTime: string
): Promise<boolean> {
  // Try to sync admins first
  await syncAdminsToForkeMail()

  try {
    const { db } = await import('./db')
    const { admins } = await import('./db/schema')
    const { eq } = await import('drizzle-orm')

    const activeAdmins = await db
      .select({ email: admins.email, name: admins.name })
      .from(admins)
      .where(eq(admins.isDisabled, false))

    if (activeAdmins.length === 0) {
      console.warn('No active admins found to send backup notification.')
      return false
    }

    const recentPosts = await getRecentPostsForEmail()
    const emailBody = buildDatabaseBackupEmail(downloadUrl, expiryTime, recentPosts)

    let allSent = true
    for (const admin of activeAdmins) {
      const success = await sendMail(
        admin.email,
        'Forke: Your database backup is ready',
        emailBody,
        'database backup',
        'Forke Database <db@forke.space>'
      )
      if (!success) allSent = false
    }

    return allSent
  } catch (err) {
    console.error('Failed to send database backup notifications:', err)
    return false
  }
}

const TIER_LABEL: Record<string, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
}

function formatBackupSize(sizeBytes?: number): string {
  if (!sizeBytes) return 'N/A'
  if (sizeBytes < 1024 * 1024) return `${(sizeBytes / 1024).toFixed(1)} KB`
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`
}

export function buildBackupReportEmail(
  downloadUrl: string,
  expiryTime: string,
  tier: string,
  sizeBytes?: number,
  maxWidth?: number
): string {
  const tierLabel = TIER_LABEL[tier] || tier
  return emailShell({
    maxWidth,
    title: 'Forke: Database Backup',
    preheader: `${tierLabel} production database backup is ready. Link expires in 12 hours.`,
    banner: 'main-banner.png',
    footerLabel: 'Automated Database Backup',
    bodyHtml: `
      ${heading('Database backup.', 'Ready.')}
      ${p(`A ${tierLabel.toLowerCase()} PostgreSQL dump (${formatBackupSize(sizeBytes)}) of the production database completed and was stored on Cloudflare R2, retained per the backup rotation policy (7 daily / 4 weekly / 6 monthly).`)}
      ${calloutBox(
        '⚠️ Security Warning',
        `This download link contains sensitive database information and will expire at <strong>${expiryTime}</strong> (in 12 hours). Do not share this email or link.`
      )}
      ${p('Click the button below to download the backup file:')}
      ${buttonPrimary(downloadUrl, 'Download backup')}
      ${fallbackLink(downloadUrl)}
    `,
  })
}

/**
 * Dispatches automated production backup-run notification emails to all active admins.
 */
export async function sendBackupReportNotification(
  downloadUrl: string,
  expiryTime: string,
  tier: string,
  sizeBytes?: number
): Promise<boolean> {
  await syncAdminsToForkeMail()

  try {
    const { db } = await import('./db')
    const { admins } = await import('./db/schema')
    const { eq } = await import('drizzle-orm')

    const activeAdmins = await db
      .select({ email: admins.email, name: admins.name })
      .from(admins)
      .where(eq(admins.isDisabled, false))

    if (activeAdmins.length === 0) {
      console.warn('No active admins found to send backup report notification.')
      return false
    }

    const emailBody = buildBackupReportEmail(downloadUrl, expiryTime, tier, sizeBytes)
    const tierLabel = TIER_LABEL[tier] || tier

    let allSent = true
    for (const admin of activeAdmins) {
      const success = await sendMail(
        admin.email,
        `Forke: ${tierLabel} database backup is ready`,
        emailBody,
        'database backup',
        'Forke Database <db@forke.space>'
      )
      if (!success) allSent = false
    }

    return allSent
  } catch (err) {
    console.error('Failed to send backup report notifications:', err)
    return false
  }
}

export function buildBackupFailureEmail(tier: string, errorMessage: string, maxWidth?: number): string {
  return emailShell({
    maxWidth,
    title: 'Forke: Backup Failed',
    preheader: `The ${tier} production database backup failed.`,
    banner: 'main-banner.png',
    footerLabel: 'Automated Database Backup',
    bodyHtml: `
      ${heading('Backup failed.', 'Action needed.')}
      ${p(`The scheduled <strong>${tier}</strong> backup of the production database did not complete successfully.`)}
      ${calloutBox('🚨 Error', errorMessage || 'Unknown error: check the OCI host logs.')}
      ${p('No new backup was stored for this run. If this keeps happening, the retention chain will develop a gap.')}
    `,
  })
}

/**
 * Alerts all active admins that a scheduled production database backup failed.
 */
export async function sendBackupFailureAlert(tier: string, errorMessage: string): Promise<boolean> {
  await syncAdminsToForkeMail()

  try {
    const { db } = await import('./db')
    const { admins } = await import('./db/schema')
    const { eq } = await import('drizzle-orm')

    const activeAdmins = await db
      .select({ email: admins.email, name: admins.name })
      .from(admins)
      .where(eq(admins.isDisabled, false))

    if (activeAdmins.length === 0) {
      console.warn('No active admins found to send backup failure alert.')
      return false
    }

    const emailBody = buildBackupFailureEmail(tier, errorMessage)

    let allSent = true
    for (const admin of activeAdmins) {
      const success = await sendMail(
        admin.email,
        `Forke: ${tier} database backup FAILED`,
        emailBody,
        'database backup failure',
        'Forke Database <db@forke.space>'
      )
      if (!success) allSent = false
    }

    return allSent
  } catch (err) {
    console.error('Failed to send backup failure alerts:', err)
    return false
  }
}
