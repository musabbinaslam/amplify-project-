import type { DemoHandler, DemoRequest } from './util';
import type { AppNotification, CallLog } from '@/lib/types';
import type { DashboardMetrics, DashboardSummary } from '@/features/shared/queries';
import { ApiError } from '@/lib/errors';
import { CREDIT_TIERS } from '@/lib/config';
import { demoCampaigns, demoWallet } from './core';
import { daysAgo, minutesAgo } from './util';

// ── Call logs ───────────────────────────────────────────────────────────────

const hex = (n: number, prefix: string) => `${prefix}${n.toString(16).padStart(32, '0')}`;
const campaign = (id: string) => demoCampaigns.find((c) => c.id === id) ?? demoCampaigns[0];

type Seed = {
  at: string;
  campaign?: string;
  duration?: number;
  status?: string;
  disposition?: string | null;
  from?: string;
  extra?: Partial<CallLog>;
};

let seq = 0;

/** Builds a log row the way the server stores it: billable once the campaign buffer is reached. */
function makeLog({ at, campaign: campaignId = 'fe_inbounds', duration = 0, status = 'completed', disposition = null, from, extra }: Seed): CallLog {
  seq += 1;
  const c = campaign(campaignId);
  const isBillable = status === 'completed' && duration >= c.buffer;
  return {
    id: `log_${String(seq).padStart(3, '0')}`,
    callSid: hex(seq, 'CA'),
    createdAt: at,
    timestamp: at,
    from: from ?? `+1${['214', '305', '404', '704', '614', '602'][seq % 6]}555${String(100 + ((seq * 37) % 900)).padStart(4, '0')}`,
    to: '+18335550100',
    duration,
    campaign: c.id,
    campaignLabel: c.label,
    status,
    isBillable,
    cost: isBillable ? c.price : 0,
    type: c.id.includes('transfer') ? 'Transfer' : 'Inbound',
    recordingSid: status === 'completed' && duration > 0 ? hex(seq, 'RE') : null,
    recordingUrl: null,
    disposition,
    allowRefunds: c.id !== 'fe_tv_calls',
    ...extra,
  };
}

const recent: Seed[] = [
  { at: minutesAgo(42), duration: 252, disposition: 'policy_closed', from: '+12145550142' },
  { at: minutesAgo(95), duration: 171, disposition: 'callback' },
  { at: minutesAgo(133), duration: 8, disposition: 'dead_air' },
  { at: minutesAgo(166), status: 'missed' },
  { at: minutesAgo(241), campaign: 'medicare_transfers', duration: 365, disposition: 'not_interested', extra: { contestId: 'contest_demo_2', contestStatus: 'pending' } },
  { at: minutesAgo(298), campaign: 'fe_tv_calls', duration: 217, disposition: 'does_not_qualify' },
  {
    at: daysAgo(1, 16, 5),
    duration: 258,
    disposition: 'call_dropped',
    extra: { contestId: 'contest_demo_1', contestStatus: 'approved', refunded: true, refundAmountCents: 2500, refundReason: 'Carrier dropped the call before the pitch started.' },
  },
  {
    at: daysAgo(1, 14, 12),
    duration: 64,
    disposition: 'call_dropped',
    extra: { contestId: 'contest_demo_0', contestStatus: 'denied', contestDenyNote: 'The recording shows the caller stayed on the line well past the buffer.' },
  },
  { at: daysAgo(1, 11, 30), campaign: 'fe_inbounds_short', duration: 412, disposition: 'policy_closed' },
  { at: daysAgo(1, 10, 2), status: 'no-answer' },
];

const DISPOSITION_CYCLE = ['callback', 'not_interested', 'policy_closed', 'does_not_qualify', 'not_interested', 'over_age', 'callback', 'thinks_its_free', 'busy'];
const CAMPAIGN_CYCLE = ['fe_inbounds', 'fe_inbounds', 'medicare_transfers', 'fe_inbounds', 'fe_inbounds_short', 'fe_tv_calls'];

/** Older history: a few calls every working day, enough to page through and to fill the dashboard. */
function history(): Seed[] {
  const out: Seed[] = [];
  for (let day = 2; day <= 62; day += 1) {
    const date = new Date();
    date.setDate(date.getDate() - day);
    if (date.getDay() === 0) continue; // no calls on Sundays
    const calls = 2 + ((day * 7) % 5);
    for (let i = 0; i < calls; i += 1) {
      const n = day * 11 + i * 5;
      const at = daysAgo(day, 17 - i, (n * 13) % 60);
      if (n % 8 === 0) out.push({ at, status: n % 16 === 0 ? 'no-answer' : 'missed' });
      else if (n % 3 === 0) out.push({ at, duration: 3 + (n % 6), disposition: n % 2 ? 'dead_air' : 'call_dropped' });
      // A few billed calls never got an outcome logged; the dashboard counts those as "Sold".
      else out.push({ at, campaign: CAMPAIGN_CYCLE[n % CAMPAIGN_CYCLE.length], duration: 95 + ((n * 29) % 420), disposition: n % 4 === 0 ? null : DISPOSITION_CYCLE[n % DISPOSITION_CYCLE.length] });
    }
  }
  return out;
}

const demoLogs: CallLog[] = [...recent, ...history()].map(makeLog);

const when = (row: CallLog) => new Date(row.createdAt ?? 0).getTime();
const between = (start?: string, end?: string) => {
  const from = start ? new Date(start).getTime() : -Infinity;
  const to = end ? new Date(end).getTime() : Infinity;
  return demoLogs.filter((row) => when(row) >= from && when(row) <= to);
};

function listLogs({ query }: DemoRequest) {
  const limit = Math.min(Number(query.limit) || 500, 1000);
  const before = query.before ? new Date(query.before).getTime() : Infinity;
  return between(query.startDate, query.endDate)
    .filter((row) => when(row) < before)
    .sort((a, b) => when(b) - when(a))
    .slice(0, limit);
}

const findLog = (id: string) => {
  const row = demoLogs.find((r) => r.id === id);
  if (!row) throw new ApiError('Call log not found', 404);
  return row;
};

/** Reads a text field from the contest form (multipart in the real request; React Native's FormData has no get()). */
const field = (body: unknown, key: string): string => {
  const form = body as { get?: (k: string) => unknown; getParts?: () => { fieldName?: string; string?: string }[] } | null;
  if (typeof form?.getParts === 'function') return form.getParts().find((part) => part.fieldName === key)?.string ?? '';
  const value = typeof form?.get === 'function' ? form.get(key) : (body as Record<string, unknown> | null)?.[key];
  return typeof value === 'string' ? value : '';
};

function submitContest({ params, body }: DemoRequest) {
  const row = findLog(params[0]);
  if (field(body, 'reason').trim().length < 10) throw new ApiError('Explanation must be at least 10 characters', 400);
  if (!['disconnect', 'server_outage', 'audio_quality', 'other'].includes(field(body, 'category'))) throw new ApiError('Invalid contest category', 400);
  if (row.refunded) throw new ApiError('This call has already been credited', 409);
  if (!row.isBillable || !row.cost) throw new ApiError('Only charged calls can be contested', 400);
  if (row.contestStatus === 'pending') throw new ApiError('A contest is already under review for this call', 409);
  if (Date.now() - when(row) > 24 * 3_600_000) throw new ApiError('Contests must be submitted within 24 hours of the call', 400);
  row.contestId = `contest_demo_${Date.now()}`;
  row.contestStatus = 'pending';
  return { contestId: row.contestId, status: 'pending' };
}

// ── Dashboard (same maths as backend dashboardSummaryController) ─────────────

const SUMMARY_LABELS: Record<string, string> = { sold: 'Sold', callback: 'Callback', not_interested: 'Not Interested', no_answer: 'No Answer' };

function summaryLabel(row: CallLog) {
  if (row.disposition && SUMMARY_LABELS[row.disposition]) return SUMMARY_LABELS[row.disposition];
  if (row.isBillable) return 'Sold';
  if (row.status === 'missed') return 'Missed';
  if (row.status === 'completed' && Number(row.duration) > 0) return 'Answered';
  return 'No Answer';
}

function summarize(rows: CallLog[], todayStart: number): DashboardMetrics {
  const answered = rows.filter((r) => r.status === 'completed' && Number(r.duration) > 0).length;
  const sales = rows.filter((r) => r.isBillable).length;
  return {
    todayCalls: rows.filter((r) => when(r) >= todayStart).length,
    totalCalls: rows.length,
    answeredCalls: answered,
    sales,
    answerRate: rows.length ? Math.round((answered / rows.length) * 100) : 0,
    bufferHitRate: answered ? Math.round((sales / answered) * 100) : 0,
    spend: rows.reduce((sum, r) => sum + (Number(r.cost) || 0), 0),
    totalTalkTimeSecs: rows.reduce((sum, r) => sum + (Number(r.duration) || 0), 0),
  };
}

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function dashboardSummary({ query }: DemoRequest): DashboardSummary {
  if (!query.startDate || !query.endDate) throw new ApiError('startDate and endDate are required', 400);
  const rows = between(query.startDate, query.endDate).sort((a, b) => when(b) - when(a));
  const prev = query.prevStartDate && query.prevEndDate ? between(query.prevStartDate, query.prevEndDate) : [];
  const todayStart = query.todayStart ? new Date(query.todayStart).getTime() : Date.now();
  const byDay: DashboardSummary['byDay'] = {};
  const dispositions: Record<string, number> = {};
  for (const row of rows) {
    const bucket = (byDay[dayKey(new Date(when(row)))] ??= { calls: 0, sales: 0 });
    bucket.calls += 1;
    if (row.disposition === 'sold' || (!row.disposition && row.isBillable)) bucket.sales += 1;
    const label = summaryLabel(row);
    dispositions[label] = (dispositions[label] ?? 0) + 1;
  }
  return {
    metrics: summarize(rows, todayStart),
    prevMetrics: summarize(prev, todayStart),
    byDay,
    dispositions,
    recentCalls: rows.slice(0, 5).map((r) => ({
      id: r.id,
      callSid: r.callSid,
      from: r.isBillable ? r.from : r.from ? 'hidden' : undefined,
      campaign: r.campaign,
      campaignLabel: r.campaignLabel,
      type: r.type,
      duration: Number(r.duration) || 0,
      createdAt: r.createdAt,
      disposition: r.disposition ?? null,
      isBillable: !!r.isBillable,
      status: r.status,
    })),
  };
}

// ── Notifications ───────────────────────────────────────────────────────────

type DemoNotification = AppNotification & { contestId?: string; source?: string };

const note = (id: string, type: string, title: string, body: string, at: string, more: Partial<DemoNotification> = {}): DemoNotification => ({
  id,
  type,
  title,
  body,
  priority: 'normal',
  read: false,
  source: 'system',
  createdAt: at,
  createdAtIso: at,
  ...more,
});

const demoNotifications: DemoNotification[] = [
  note('n1', 'maintenance', 'Scheduled maintenance tonight', 'The dialer will be offline from 11:00 PM to 11:30 PM EST while we update call routing. Calls in progress are not affected.', minutesAgo(10), { priority: 'high' }),
  note('n2', 'contest_credited', 'Call charge credited', 'Your contest for FE Inbounds was approved. $25.00 was added to your wallet.', minutesAgo(64), { priority: 'high', linkPath: '/app/call-logs', contestId: 'contest_demo_1' }),
  note('n3', 'personal', 'Support replied', 'CallsFlow Support answered your question about transfer calls.', minutesAgo(128), { linkPath: '/app/support' }),
  note('n4', 'contest_denied', 'Contest denied', 'Your contest for FE Inbounds was not approved. The recording shows the caller stayed on the line well past the buffer.', daysAgo(1, 15, 2), { read: true, linkPath: '/app/call-logs', contestId: 'contest_demo_0' }),
  note('n5', 'personal', 'Payment verified', 'Credits were added to your wallet.', daysAgo(1, 9, 3), { read: true, linkPath: '/app/billing' }),
  note('n6', 'admin_broadcast', 'New FE TV Calls campaign', 'High-intent Final Expense TV calls are now available in Take Calls setup. $40 per billable call, 60 second buffer.', daysAgo(3, 12, 30), { read: true, source: 'admin' }),
];

// ── Wallet ──────────────────────────────────────────────────────────────────

function createCheckout({ body }: DemoRequest) {
  const amountCents = Number((body as { amountCents?: unknown } | null)?.amountCents);
  if (!(CREDIT_TIERS as readonly number[]).includes(amountCents)) throw new ApiError('Invalid credit tier', 400);
  // No real checkout in sample-data mode: the credits land straight away.
  demoWallet.balance += amountCents;
  demoWallet.transactions.unshift({
    id: `t_topup_${Date.now()}`,
    type: 'credit',
    amountCents,
    description: `Credit top-up — $${(amountCents / 100).toFixed(2)}`,
    source: 'stripe_checkout',
    balanceAfterCents: demoWallet.balance,
    createdAt: new Date().toISOString(),
  });
  return { url: 'about:blank', discountApplied: false, discountPercent: 0, originalAmountCents: amountCents, chargedAmountCents: amountCents };
}

/** Sample-data endpoints for call logs, call detail, wallet, notifications and the dashboard. */
export const agentHandlers: DemoHandler[] = [
  { path: '/api/voice/logs', handle: listLogs },
  { method: 'POST', path: /^\/api\/voice\/logs\/([^/]+)\/contest$/, handle: submitContest },
  {
    method: 'PATCH',
    path: /^\/api\/users\/me\/call-logs\/([^/]+)\/disposition$/,
    handle: ({ params, body }) => {
      const disposition = (body as { disposition?: unknown } | null)?.disposition;
      if (typeof disposition !== 'string') throw new ApiError('callLogId and disposition are required', 400);
      findLog(params[0]).disposition = disposition;
      return { success: true, message: 'Disposition updated' };
    },
  },

  { path: '/api/users/me/dashboard-summary', handle: dashboardSummary },

  {
    path: '/api/users/me/notifications',
    handle: ({ query }) => ({ rows: demoNotifications.slice(0, Number(query.limit) || 30) }),
  },
  {
    method: 'PATCH',
    path: '/api/users/me/notifications/read-all',
    handle: () => {
      const unread = demoNotifications.filter((n) => !n.read);
      unread.forEach((n) => (n.read = true));
      return { updatedCount: unread.length };
    },
  },
  {
    method: 'PATCH',
    path: /^\/api\/users\/me\/notifications\/([^/]+)\/read$/,
    handle: ({ params }) => {
      const row = demoNotifications.find((n) => n.id === params[0]);
      if (!row) throw new ApiError('Notification not found', 404);
      row.read = true;
      return { row };
    },
  },

  { method: 'POST', path: '/api/stripe/create-checkout', handle: createCheckout },
  { method: 'POST', path: '/api/stripe/verify-checkout', handle: () => ({ success: true, credited: false }) },
  { path: '/api/referrals/discount/status', handle: () => ({ hasDiscount: false, percent: 0, expiresAt: null, expired: false, used: false }) },
];
