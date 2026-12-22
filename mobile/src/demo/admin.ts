import type { DemoHandler, DemoRequest } from './util';
import { ApiError } from '@/lib/errors';
import { adminExtraHandlers } from './adminExtra';
import { demoCampaigns } from './core';
import { demoUser } from './session';
import { daysAgo } from './util';

/**
 * Sample data for the admin core screens (overview, live, agents, campaigns,
 * analytics, call trace). Everything is derived from one list of people and
 * one generated list of calls, so the screens agree with each other and
 * mutations (flag, pause, refund, force charge…) show up everywhere.
 */

/* ── People ────────────────────────────────────────────────── */

type Person = {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  agencyId: string | null;
  campaign: string;
  vertical: string;
  states: string[];
  balance: number;
  /** Days since signup. */
  joined: number;
  /** Rough calls per weekday; 0 = never takes calls. */
  volume: number;
  answer: number;
  flagged?: boolean;
  flagReason?: string | null;
};

const people: Person[] = [
  { id: 'ag_jordan_kim', name: 'Jordan Kim', email: 'jordan.kim@example.com', phone: '+12145550111', role: 'agent', agencyId: null, campaign: 'fe_inbounds', vertical: 'Final Expense', states: ['TX', 'FL', 'GA', 'NC', 'OH'], balance: 142000, joined: 212, volume: 9, answer: 0.93 },
  { id: 'ag_priya_shah', name: 'Priya Shah', email: 'priya.shah@example.com', phone: '+13055550127', role: 'agent', agencyId: null, campaign: 'medicare_transfers', vertical: 'Medicare', states: ['FL', 'GA', 'SC', 'AL'], balance: 64000, joined: 164, volume: 8, answer: 0.9 },
  { id: 'ag_maya_reyes', name: 'Maya Reyes', email: 'maya.reyes@example.com', phone: '+14695550133', role: 'agent', agencyId: null, campaign: 'fe_inbounds', vertical: 'Final Expense', states: ['TX', 'OK', 'NM', 'AZ', 'CO', 'NV', 'UT'], balance: 97500, joined: 121, volume: 5, answer: 0.88 },
  { id: 'ag_chris_tran', name: 'Chris Tran', email: 'chris@example.com', phone: '+17135550148', role: 'agent', agencyId: null, campaign: 'aca_transfers', vertical: 'ACA', states: ['TX', 'LA', 'MS', 'AR', 'TN', 'KY', 'MO', 'KS', 'OK', 'NM', 'AZ', 'CO'], balance: 8500, joined: 58, volume: 4, answer: 0.62 },
  { id: 'ag_dana_whitfield', name: 'Dana Whitfield', email: 'dana.whitfield@example.com', phone: '+14045550152', role: 'agent', agencyId: null, campaign: 'fe_inbounds', vertical: 'Final Expense', states: ['GA', 'AL', 'TN'], balance: 31000, joined: 96, volume: 3, answer: 0.86 },
  { id: 'ag_sam_brooks', name: 'Sam Brooks', email: 'sam.brooks@example.com', phone: '+16155550164', role: 'agent', agencyId: null, campaign: 'fe_inbounds_short', vertical: 'Final Expense', states: ['TN'], balance: 25000, joined: 2, volume: 0, answer: 0 },
  { id: 'ag_alex_lopez', name: 'Alex Lopez', email: 'alex.lopez@example.com', phone: '+16025550171', role: 'agent', agencyId: null, campaign: 'fe_tv_calls', vertical: 'Final Expense', states: ['AZ', 'NV', 'CA'], balance: 51200, joined: 143, volume: 6, answer: 0.91 },
  { id: 'ag_nina_patel', name: 'Nina Patel', email: 'nina.patel@example.com', phone: '+19195550185', role: 'agency_agent', agencyId: 'summit_insurance', campaign: 'fe_inbounds_short', vertical: 'Final Expense', states: ['NC', 'SC', 'VA'], balance: 18800, joined: 34, volume: 5, answer: 0.84 },
  { id: 'ag_marcus_bell', name: 'Marcus Bell', email: 'marcus.bell@example.com', phone: '+13125550192', role: 'agency_admin', agencyId: 'summit_insurance', campaign: 'aca_transfers', vertical: 'ACA', states: ['IL', 'IN', 'WI', 'MI'], balance: 220500, joined: 40, volume: 4, answer: 0.89 },
  { id: 'ag_elena_garcia', name: 'Elena Garcia', email: 'elena.garcia@example.com', phone: '+15055550106', role: 'agent', agencyId: null, campaign: 'fe_tv_calls', vertical: 'Medicare', states: ['NM', 'TX'], balance: 4300, joined: 5, volume: 3, answer: 0.8 },
  { id: 'ag_victor_hale', name: 'Victor Hale', email: 'victor.hale@example.com', phone: '+12165550119', role: 'agent', agencyId: null, campaign: 'medicare_transfers', vertical: 'Medicare', states: ['OH', 'PA'], balance: -1500, joined: 75, volume: 3, answer: 0.55, flagged: true, flagReason: 'Low billable rate — below 30% threshold' },
  { id: 'ag_tom_becker', name: 'Tom Becker', email: 'tom.becker@example.com', phone: '+15035550137', role: 'support', agencyId: null, campaign: 'fe_inbounds', vertical: 'Final Expense', states: [], balance: 0, joined: 188, volume: 0, answer: 0 },
  { id: demoUser.uid, name: demoUser.name, email: demoUser.email, phone: '+15550104477', role: 'admin', agencyId: null, campaign: 'fe_inbounds', vertical: 'Final Expense', states: [], balance: 41250, joined: 295, volume: 0, answer: 0 },
];

const person = (id: string) => people.find((p) => p.id === id);
const pausedAgents = new Set<string>(['ag_chris_tran']);

/* ── Campaigns (shared with the agent side through demoCampaigns) ── */

const campaignExtras: Record<string, { allowRefunds: boolean; isRaw: boolean }> = { fe_tv_calls: { allowRefunds: false, isRaw: false } };
const campaignControls: Record<string, { paused: boolean; reason: string; updatedBy: string; updatedAtIso: string }> = {};
demoCampaigns.forEach((c) => {
  if (c.paused) campaignControls[c.id] = { paused: true, reason: c.pauseReason ?? '', updatedBy: demoUser.uid, updatedAtIso: daysAgo(1, 17, 30) };
});

const adminCampaigns = () =>
  demoCampaigns.map((c) => ({
    id: c.id,
    label: c.label,
    buffer: c.buffer,
    price: c.price,
    allowRefunds: campaignExtras[c.id]?.allowRefunds ?? true,
    isRaw: campaignExtras[c.id]?.isRaw ?? false,
    acaTransferEnabled: c.acaTransferEnabled ?? c.id === 'aca_transfers',
    paused: Boolean(campaignControls[c.id]?.paused),
    pauseReason: campaignControls[c.id]?.reason ?? '',
  }));

const campaignOf = (id: string | null | undefined) => demoCampaigns.find((c) => c.id === id);

/* ── Calls: 90 days, generated once ────────────────────────── */

type Log = {
  id: string;
  agentId: string;
  callSid: string;
  campaign: string;
  from: string;
  to: string;
  createdAt: string;
  duration: number;
  status: 'completed' | 'no-answer';
  isBillable: boolean;
  cost: number;
  disposition: string | null;
  recordingSid: string | null;
  refunded: boolean;
  refundReason: string | null;
  contestStatus: string | null;
  forceCharged?: boolean;
  forceChargedAt?: string | null;
  forceChargeCents?: number | null;
};

/** Small seeded generator so the sample numbers are the same on every launch. */
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hex = (rand: () => number, length: number) => Array.from({ length }, () => Math.floor(rand() * 16).toString(16)).join('');
const OUTCOMES = ['policy_closed', 'callback', 'not_interested', 'does_not_qualify', 'not_interested', 'callback', 'thinks_its_free', 'over_age'];
const ROUTED_TO = '+18885550100';
const TRACED_PHONE = '+12145550142';
const TRACED_SID = 'CA4948d2c1a07b4f6e9d3c5b8a1f2e7d60';
const DROP_SID = 'CA7be19f02c4d84a6fb1e35c7d9a024f18';

function generateLogs(): Log[] {
  const rand = seeded(20260302);
  const now = Date.now();
  const out: Log[] = [];
  for (let back = 89; back >= 0; back -= 1) {
    const day = new Date();
    day.setDate(day.getDate() - back);
    const weekday = day.getDay();
    const dayFactor = weekday === 0 ? 0 : weekday === 6 ? 0.5 : 1;
    for (const p of people) {
      if (!p.volume || back > p.joined) continue;
      const count = Math.round(p.volume * dayFactor * (0.6 + rand() * 0.8));
      for (let i = 0; i < count; i += 1) {
        const at = new Date(day);
        at.setHours(9 + Math.floor(rand() * 10), Math.floor(rand() * 60), Math.floor(rand() * 60), 0);
        const camp = campaignOf(p.campaign) ?? demoCampaigns[0];
        const answered = rand() < p.answer;
        // Flagged and struggling agents hang up early more often.
        const short = rand() < (p.answer < 0.7 ? 0.55 : 0.18);
        const duration = answered ? (short ? 3 + Math.floor(rand() * Math.max(4, camp.buffer - 2)) : camp.buffer + 20 + Math.floor(rand() * 420)) : 0;
        const isBillable = answered && duration >= camp.buffer;
        const sid = `CA${hex(rand, 32)}`;
        const recording = answered ? `RE${hex(rand, 32)}` : null;
        const outcome = OUTCOMES[Math.floor(rand() * OUTCOMES.length)];
        const caller = `+1${['214', '305', '404', '602', '713', '919'][Math.floor(rand() * 6)]}555${String(1000 + Math.floor(rand() * 9000))}`;
        if (at.getTime() > now) continue;
        out.push({
          id: `log_${back}_${p.id}_${i}`,
          agentId: p.id,
          callSid: sid,
          campaign: camp.id,
          from: caller,
          to: ROUTED_TO,
          createdAt: at.toISOString(),
          duration,
          status: answered ? 'completed' : 'no-answer',
          isBillable,
          cost: isBillable ? camp.price : 0,
          disposition: answered ? (isBillable ? outcome : short ? 'call_dropped' : outcome) : null,
          recordingSid: recording,
          refunded: false,
          refundReason: null,
          contestStatus: null,
        });
      }
    }
  }

  // The call the design traces, and an earlier short call from the same caller that was never billed.
  const fe = campaignOf('fe_inbounds') ?? demoCampaigns[0];
  out.push(
    { id: 'log_traced', agentId: 'ag_maya_reyes', callSid: TRACED_SID, campaign: fe.id, from: TRACED_PHONE, to: ROUTED_TO, createdAt: new Date(now - 95 * 60_000).toISOString(), duration: 252, status: 'completed', isBillable: true, cost: fe.price, disposition: 'policy_closed', recordingSid: 'RE5d2f8c1b9a3e47d0b6c4f1a2e8d7c935', refunded: false, refundReason: null, contestStatus: null },
    { id: 'log_drop', agentId: 'ag_dana_whitfield', callSid: DROP_SID, campaign: fe.id, from: TRACED_PHONE, to: ROUTED_TO, createdAt: daysAgo(1, 11, 42), duration: Math.max(1, fe.buffer - 3), status: 'completed', isBillable: false, cost: 0, disposition: 'call_dropped', recordingSid: 'RE1c9e7a3b5d2f4086a1b3c5d7e9f02468', refunded: false, refundReason: null, contestStatus: null },
  );
  // One call with an open contest, so "refund" is visibly blocked on it.
  const contested = [...out].reverse().find((l) => l.agentId === 'ag_jordan_kim' && l.isBillable);
  if (contested) contested.contestStatus = 'pending';
  return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

let logCache: Log[] | null = null;
const logs = () => (logCache ??= generateLogs());

const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Calls whose local date falls inside the from/to query (default: the last 7 days). */
function logsInRange(query: Record<string, string>) {
  const to = query.to || localDay(new Date().toISOString());
  const from = query.from || localDay(new Date(Date.now() - 6 * 86_400_000).toISOString());
  if (from > to) throw new ApiError('Invalid date range', 400);
  return { from, to, rows: logs().filter((l) => { const day = localDay(l.createdAt); return day >= from && day <= to; }) };
}

function daysBetween(from: string, to: string) {
  const out: string[] = [];
  const [y, m, d] = from.split('-').map(Number);
  const cursor = new Date(y, m - 1, d);
  while (out.length < 120) {
    const key = localDay(cursor.toISOString());
    if (key > to) break;
    out.push(key);
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
}

const ratio = (a: number, b: number) => (b > 0 ? Number((a / b).toFixed(4)) : 0);

function metrics(rows: Log[]) {
  const calls = rows.length;
  const answeredCalls = rows.filter((r) => r.status === 'completed').length;
  const billableCalls = rows.filter((r) => r.isBillable).length;
  const totalDuration = rows.reduce((sum, r) => sum + r.duration, 0);
  const totalCost = rows.reduce((sum, r) => sum + (r.refunded ? 0 : r.cost), 0);
  return { calls, answeredCalls, billableCalls, totalDuration, totalCost, answerRate: ratio(answeredCalls, calls), billableRate: ratio(billableCalls, calls), avgHandleTime: calls ? Math.round(totalDuration / calls) : 0 };
}

function groupBy<T>(rows: T[], key: (row: T) => string) {
  const map = new Map<string, T[]>();
  rows.forEach((row) => {
    const k = key(row);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(row);
  });
  return map;
}

const logRow = (l: Log, labelAsCampaign: boolean) => ({
  ...l,
  campaign: labelAsCampaign ? campaignOf(l.campaign)?.label ?? l.campaign : l.campaign,
  campaignLabel: campaignOf(l.campaign)?.label ?? l.campaign,
  recordingUrl: l.recordingSid ? `https://api.twilio.com/2010-04-01/Accounts/ACdemo/Recordings/${l.recordingSid}` : null,
  agentName: person(l.agentId)?.name ?? l.agentId,
  phone: person(l.agentId)?.phone ?? null,
});

/* ── Live pool ─────────────────────────────────────────────── */

type LiveRow = { id: string; status: 'AVAILABLE' | 'IN_CALL' | 'RINGING' | 'RESERVED' | 'WRAP_UP'; callSid?: string; from?: string; startedAtMs?: number };

const loadedAt = Date.now();
let live: LiveRow[] = [
  { id: 'ag_jordan_kim', status: 'IN_CALL', callSid: 'CA9a41c7e2b05d4f38a6c1e9b7d3f20c55', from: '+14045557718', startedAtMs: loadedAt - (23 * 60 + 41) * 1000 },
  { id: 'ag_priya_shah', status: 'IN_CALL', callSid: 'CA2f6b8d0e4a1c43579b3d5f7a9c1e3b60', from: '+13055552291', startedAtMs: loadedAt - (4 * 60 + 12) * 1000 },
  { id: 'ag_alex_lopez', status: 'RINGING', callSid: 'CA6d3a9c1f5e7b42d08a4c6e8f0b2d4a71', from: '+16025559034', startedAtMs: loadedAt - 6000 },
  { id: 'ag_dana_whitfield', status: 'WRAP_UP', callSid: 'CA8e5c2a7f9b1d4063b7d9f1a3c5e7092b', from: '+14045553360', startedAtMs: loadedAt - (6 * 60 + 10) * 1000 },
  { id: 'ag_maya_reyes', status: 'AVAILABLE' },
  { id: 'ag_nina_patel', status: 'AVAILABLE' },
  { id: 'ag_marcus_bell', status: 'AVAILABLE' },
  { id: 'ag_elena_garcia', status: 'RESERVED' },
  { id: 'ag_chris_tran', status: 'AVAILABLE' },
];

const dropFromPool = (agentId: string) => {
  live = live.filter((row) => row.id !== agentId);
};

function overview() {
  const liveCalls = live
    .filter((row) => row.callSid && row.startedAtMs)
    .map((row) => {
      const p = person(row.id);
      return {
        agentId: row.id,
        callSid: row.callSid,
        from: row.from,
        to: `client:${row.id}`,
        campaignId: p?.campaign ?? null,
        agencyId: p?.agencyId ?? null,
        startedAt: new Date(row.startedAtMs!).toISOString(),
        durationSec: Math.floor((Date.now() - row.startedAtMs!) / 1000),
        status: row.status,
        state: row.status === 'RINGING' ? 'ringing' : 'in_call',
        agentName: p?.name ?? row.id,
        phone: p?.phone ?? null,
      };
    });
  const byCampaign: Record<string, number> = {};
  live.forEach((row) => {
    const c = person(row.id)?.campaign ?? 'unknown';
    byCampaign[c] = (byCampaign[c] ?? 0) + 1;
  });
  const ids = (...statuses: LiveRow['status'][]) => live.filter((row) => statuses.includes(row.status)).map((row) => row.id);
  return {
    totalAgents: live.length,
    totalSignups: people.length,
    agents: live.map((row) => {
      const p = person(row.id);
      const paused = pausedAgents.has(row.id);
      return {
        id: row.id,
        agentId: row.id,
        campaignId: p?.campaign ?? null,
        agencyId: p?.agencyId ?? null,
        status: paused ? 'PAUSED' : row.status,
        licensedStates: p?.states ?? [],
        pool: row.status === 'IN_CALL' ? 'busy' : row.status === 'RINGING' ? 'ringing' : row.status === 'WRAP_UP' ? 'wrap_up' : 'available',
        displayName: p?.name ?? row.id,
        phone: p?.phone ?? null,
        flagged: Boolean(p?.flagged),
        flagReason: p?.flagReason ?? null,
        paused,
      };
    }),
    pool: { available: ids('AVAILABLE', 'RESERVED'), ringing: ids('RINGING'), busy: ids('IN_CALL') },
    byCampaign,
    campaigns: adminCampaigns(),
    live: { activeCalls: liveCalls.length, generatedAt: new Date().toISOString(), source: 'redis.activeCalls', rowCount: liveCalls.length },
    liveCalls,
  };
}

/* ── Call trace ────────────────────────────────────────────── */

function agentMetaFor(ids: (string | null | undefined)[]) {
  const labels: Record<string, string> = { AVAILABLE: 'Live', RESERVED: 'Live', IN_CALL: 'On call', RINGING: 'Ringing', WRAP_UP: 'Wrap-up' };
  const out: Record<string, unknown> = {};
  [...new Set(ids.filter(Boolean) as string[])].forEach((id) => {
    const p = person(id);
    const row = live.find((r) => r.id === id);
    out[id] = { name: p?.name ?? id, online: Boolean(row), status: row?.status ?? 'OFFLINE', statusLabel: row ? labels[row.status] : 'Offline', campaignId: row ? p?.campaign ?? null : null, balanceCents: p?.balance ?? null };
  });
  return out;
}

/** The routing steps the server records for a call that is in its live store. */
function routedTimeline(l: Log) {
  const end = Date.parse(l.createdAt);
  const start = end - l.duration * 1000;
  const base = { phone: l.from, campaignId: l.campaign, callSid: l.callSid };
  const price = campaignOf(l.campaign)?.price ?? 0;
  const agent = { agentId: l.agentId };
  return [
    { id: `${l.id}-ping`, at: start - 11_000, type: 'ping', phone: l.from, campaignId: l.campaign, available: true, state: 'TX' },
    { id: `${l.id}-confirm`, at: start - 9000, type: 'confirm', phone: l.from, campaignId: l.campaign, available: true, detail: 'Accept' },
    { id: `${l.id}-incoming`, at: start - 4000, type: 'incoming', ...base, to: l.to },
    { id: `${l.id}-campaign`, at: start - 4000, type: 'campaign_resolved', ...base },
    { id: `${l.id}-active`, at: start, type: 'active_snapshot', ...base, ...agent },
    { id: `${l.id}-leg`, at: end, type: 'agent_leg_ended', ...base, ...agent, detail: `completed · ${l.duration}s` },
    { id: `${l.id}-wrap`, at: end + 400, type: 'wrap_up', ...base, ...agent },
    ...(l.isBillable ? [{ id: `${l.id}-wallet`, at: end + 900, type: 'wallet', ...base, ...agent, costCents: price * 100, detail: `Debit $${price.toFixed(2)}` }] : []),
    { id: `${l.id}-billing`, at: end + 1000, type: 'billing', ...base, ...agent, costCents: l.isBillable ? price * 100 : 0, detail: `${l.duration}s ${l.isBillable ? 'billable' : 'not billable'}${l.disposition ? ` · ${l.disposition}` : ''}` },
  ];
}

/** What the server rebuilds from a stored call log when it has no live routing events. */
function rebuiltTimeline(l: Log) {
  const end = Date.parse(l.createdAt);
  const start = end - l.duration * 1000;
  const base = { phone: l.from, campaignId: l.campaign, agentId: l.agentId, callSid: l.callSid, source: 'call_log' };
  return [
    { ...base, id: `clog-in-${l.id}`, at: start, type: 'incoming', to: l.to, detail: 'Reconstructed from call log' },
    { ...base, id: `clog-act-${l.id}`, at: start + 1, type: 'active_snapshot', detail: 'Reconstructed from call log' },
    { ...base, id: `clog-bill-${l.id}`, at: end, type: 'billing', costCents: Math.round(l.cost * 100), detail: `${l.duration}s ${l.isBillable ? 'billable' : 'not billable'}${l.disposition ? ` · ${l.disposition}` : ''}` },
  ];
}

function callTrace(q: string) {
  const raw = q.trim();
  const isSid = /^CA[0-9a-fA-F]{32}$/.test(raw);
  const digits = raw.replace(/\D/g, '');
  const last10 = digits.length >= 10 ? digits.slice(-10) : null;
  if (!isSid && !last10) throw new ApiError('Provide a phone number or CallSid', 400);

  const liveRow = live.find((row) => row.callSid && (isSid ? row.callSid === raw : row.from?.endsWith(last10!)));
  const matched = logs()
    .filter((l) => (isSid ? l.callSid === raw : l.from.endsWith(last10!)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 50);
  const phone = isSid ? matched[0]?.from ?? liveRow?.from ?? null : `+1${last10}`;

  // Only recent calls still have their routing events; older ones are rebuilt from the log.
  const recent = matched.filter((l) => Date.now() - Date.parse(l.createdAt) < 36 * 3600_000);
  const older = matched.filter((l) => !recent.includes(l));
  const timeline: { at: number }[] = [...recent.flatMap(routedTimeline), ...older.flatMap(rebuiltTimeline)];
  if (liveRow?.startedAtMs) {
    const p = person(liveRow.id);
    const base = { phone: liveRow.from, campaignId: p?.campaign, callSid: liveRow.callSid };
    timeline.push(
      { id: `live-ping-${liveRow.id}`, at: liveRow.startedAtMs - 9000, type: 'ping', phone: liveRow.from, campaignId: p?.campaign, available: true } as never,
      { id: `live-in-${liveRow.id}`, at: liveRow.startedAtMs - 3000, type: 'incoming', ...base, to: ROUTED_TO } as never,
      { id: `live-camp-${liveRow.id}`, at: liveRow.startedAtMs - 3000, type: 'campaign_resolved', ...base } as never,
      { id: `live-act-${liveRow.id}`, at: liveRow.startedAtMs, type: 'active_snapshot', ...base, agentId: liveRow.id } as never,
    );
  }
  timeline.sort((a, b) => a.at - b.at);

  const hasRouted = recent.length > 0 || Boolean(liveRow);
  return {
    query: { kind: isSid ? 'sid' : 'phone', last10: phone ? phone.slice(-10) : last10, e164: phone, callSid: isSid ? raw : null },
    timeline,
    timelineSource: !timeline.length ? 'empty' : hasRouted && older.length ? 'mixed' : hasRouted ? 'redis' : 'call_logs',
    live: liveRow ? { agentId: liveRow.id, callSid: liveRow.callSid, campaignId: person(liveRow.id)?.campaign, from: liveRow.from, to: ROUTED_TO, startedAt: new Date(liveRow.startedAtMs ?? Date.now()).toISOString() } : null,
    callLogs: matched.map((l) => logRow(l, false)),
    agentMeta: agentMetaFor([...matched.map((l) => l.agentId), liveRow?.id]),
  };
}

/* ── Endpoints owned by the other admin screens ────────────── */

/** Lets the other admin group's sample data answer when it has the endpoint, so counts match its lists. */
function passOn(req: DemoRequest): { result: unknown } | null {
  for (const h of adminExtraHandlers) {
    if ((h.method ?? 'GET') !== req.method) continue;
    const match = typeof h.path === 'string' ? (h.path === req.path ? [req.path] : null) : req.path.match(h.path);
    if (match) return { result: h.handle({ ...req, params: Array.from(match).slice(1) }) };
  }
  return null;
}

const shared = (path: string | RegExp, fallback: (req: DemoRequest) => unknown, method?: DemoHandler['method']): DemoHandler => ({
  method,
  path,
  handle: (req) => {
    const other = passOn(req);
    return other ? other.result : fallback(req);
  },
});

/** For /agents/:id/… actions: ours when we know the agent, otherwise the other group's handler. */
const forKnownAgent = (path: RegExp, method: DemoHandler['method'], mine: (p: Person, req: DemoRequest) => unknown, fallback: (req: DemoRequest) => unknown): DemoHandler => ({
  method,
  path,
  handle: (req) => {
    const p = person(decodeURIComponent(req.params[0] ?? ''));
    if (p) return mine(p, req);
    return passOn(req)?.result ?? fallback(req);
  },
});

/* ── Handlers ──────────────────────────────────────────────── */

export const adminHandlers: DemoHandler[] = [
  { path: '/api/admin/overview-lite', handle: overview },

  { path: '/api/admin/campaign-controls', handle: () => ({ campaigns: campaignControls }) },
  {
    method: 'PATCH',
    path: /^\/api\/admin\/campaign-controls\/([^/]+)$/,
    handle: ({ params, body }) => {
      const id = decodeURIComponent(params[0]);
      const campaign = campaignOf(id);
      if (!campaign) throw new ApiError('Invalid campaignId', 400);
      const paused = Boolean(body?.paused);
      const reason = String(body?.reason ?? '').trim().slice(0, 280);
      campaignControls[id] = { paused, reason, updatedBy: demoUser.uid, updatedAtIso: new Date().toISOString() };
      campaign.paused = paused;
      campaign.pauseReason = reason;
      // Pausing takes agents who are waiting on that campaign offline.
      if (paused) live = live.filter((row) => !(person(row.id)?.campaign === id && (row.status === 'AVAILABLE' || row.status === 'RESERVED')));
      return { campaigns: campaignControls };
    },
  },
  {
    method: 'POST',
    path: '/api/admin/campaigns',
    handle: ({ body }) => {
      const id = String(body?.id ?? '').trim().toLowerCase();
      const label = String(body?.label ?? '').trim();
      const buffer = Number(body?.buffer);
      const price = Number(body?.price);
      if (!/^[a-z0-9_]+$/.test(id)) throw new ApiError('Invalid campaign ID. Use lowercase letters, numbers, and underscores only.', 400);
      if (!label) throw new ApiError('Label is required.', 400);
      if (!Number.isFinite(buffer) || buffer < 0) throw new ApiError('Buffer must be a non-negative number (seconds).', 400);
      if (!Number.isFinite(price) || price < 0) throw new ApiError('Price must be a non-negative number.', 400);
      const existing = campaignOf(id);
      const acaTransferEnabled = typeof body?.acaTransferEnabled === 'boolean' ? body.acaTransferEnabled : id === 'aca_transfers';
      if (existing) Object.assign(existing, { label, buffer, price, acaTransferEnabled });
      else demoCampaigns.push({ id, label, buffer, price, acaTransferEnabled });
      campaignExtras[id] = { allowRefunds: body?.allowRefunds !== false, isRaw: body?.isRaw === true };
      return { success: true, isNew: !existing, campaign: adminCampaigns().find((c) => c.id === id) };
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/admin\/campaigns\/([^/]+)$/,
    handle: ({ params }) => {
      const id = decodeURIComponent(params[0]).toLowerCase();
      const index = demoCampaigns.findIndex((c) => c.id === id);
      if (index < 0) throw new ApiError(`Campaign "${id}" not found`, 404);
      demoCampaigns.splice(index, 1);
      delete campaignControls[id];
      delete campaignExtras[id];
      return { success: true, deleted: id };
    },
  },

  {
    path: '/api/admin/agents',
    handle: ({ query }) => {
      const byAgent = groupBy(logsInRange(query).rows, (l) => l.agentId);
      const agents = people
        .map((p) => ({
          agentId: p.id,
          agentName: p.name,
          email: p.email,
          phone: p.phone,
          role: p.role,
          agencyId: p.agencyId,
          flagged: Boolean(p.flagged),
          flagReason: p.flagReason ?? null,
          paused: pausedAgents.has(p.id),
          walletBalanceCents: p.balance,
          createdAt: daysAgo(p.joined, 10, 15),
          isMock: false,
          ...metrics(byAgent.get(p.id) ?? []),
        }))
        .sort((a, b) => b.calls - a.calls || b.totalCost - a.totalCost || a.agentName.localeCompare(b.agentName));
      return { agents, total: agents.length };
    },
  },
  forKnownAgent(
    /^\/api\/admin\/agents\/([^/]+)\/pause$/,
    'PATCH',
    (p, { body }) => {
      if (body?.paused) pausedAgents.add(p.id);
      else pausedAgents.delete(p.id);
      return { success: true, paused: Boolean(body?.paused) };
    },
    ({ body }) => ({ success: true, paused: Boolean(body?.paused) }),
  ),
  forKnownAgent(
    /^\/api\/admin\/agents\/([^/]+)\/flag$/,
    'POST',
    (p, { body }) => {
      p.flagged = true;
      p.flagReason = String(body?.reason || 'Low billable rate — below 30% threshold').trim();
      dropFromPool(p.id);
      return { success: true, agentId: p.id, action: 'flagged' };
    },
    ({ params }) => ({ success: true, agentId: params[0], action: 'flagged' }),
  ),
  forKnownAgent(
    /^\/api\/admin\/agents\/([^/]+)\/resume$/,
    'POST',
    (p) => {
      p.flagged = false;
      p.flagReason = null;
      return { success: true, agentId: p.id, action: 'resumed' };
    },
    ({ params }) => ({ success: true, agentId: params[0], action: 'resumed' }),
  ),
  {
    method: 'POST',
    path: /^\/api\/admin\/agents\/([^/]+)\/force-remove$/,
    handle: ({ params }) => {
      const id = decodeURIComponent(params[0]);
      dropFromPool(id);
      return { success: true, agentId: id, action: 'removed' };
    },
  },
  {
    method: 'PATCH',
    path: /^\/api\/admin\/users\/([^/]+)\/support-role$/,
    handle: ({ params, body }) => {
      const p = person(decodeURIComponent(params[0]));
      const role = String(body?.role ?? '');
      if (!p) throw new ApiError('User not found', 404);
      if (!['support', 'agent'].includes(role)) throw new ApiError("role must be 'support' or 'agent'", 400);
      if (p.role === 'admin' || p.role === 'qa') throw new ApiError('Admin and QA accounts cannot be changed through support-role settings.', 403);
      if (role === 'agent' && p.role !== 'support') throw new ApiError('Only support staff can be demoted to agent here.', 400);
      p.role = role;
      if (role === 'support') dropFromPool(p.id);
      return { uid: p.id, role };
    },
  },

  {
    path: '/api/admin/analytics-bundle',
    handle: ({ query }) => {
      const { from, to, rows } = logsInRange(query);
      const byDay = groupBy(rows, (l) => localDay(l.createdAt));
      const all = metrics(rows);
      return {
        from,
        to,
        summary: { totalCalls: all.calls, answeredCalls: all.answeredCalls, missedCalls: all.calls - all.answeredCalls, billableCalls: all.billableCalls, totalDuration: all.totalDuration, totalCost: all.totalCost, answerRate: all.answerRate, billableRate: all.billableRate },
        byDay: daysBetween(from, to).map((day) => {
          const m = metrics(byDay.get(day) ?? []);
          return { day, totalCalls: m.calls, answeredCalls: m.answeredCalls, missedCalls: m.calls - m.answeredCalls, billableCalls: m.billableCalls, totalDuration: m.totalDuration, totalCost: m.totalCost };
        }),
        campaigns: [...groupBy(rows, (l) => l.campaign)].map(([campaign, list]) => ({ campaign, campaignLabel: campaignOf(campaign)?.label ?? campaign, ...metrics(list) })).sort((a, b) => b.calls - a.calls),
        agents: [...groupBy(rows, (l) => l.agentId)]
          .map(([agentId, list]) => {
            const p = person(agentId);
            return { agentId, agentName: p?.name ?? agentId, phone: p?.phone ?? null, walletBalanceCents: p?.balance ?? null, flagged: Boolean(p?.flagged), flagReason: p?.flagReason ?? null, ...metrics(list) };
          })
          .sort((a, b) => b.calls - a.calls),
      };
    },
  },
  {
    path: '/api/admin/signup-analytics',
    handle: ({ query }) => {
      const { from, to, rows } = logsInRange(query);
      const spend = new Map([...groupBy(rows, (l) => l.agentId)].map(([id, list]): [string, number] => [id, metrics(list).totalCost]));
      const joined = people.map((p) => ({ p, day: localDay(daysAgo(p.joined, 10, 15)) })).filter((x) => x.day >= from && x.day <= to);
      const round2 = (n: number) => Math.round(n * 100) / 100;
      const group = (list: typeof joined) => {
        const signups = list.length;
        const spendingAgents = list.filter((x) => (spend.get(x.p.id) ?? 0) > 0).length;
        const revenue = round2(list.reduce((sum, x) => sum + (spend.get(x.p.id) ?? 0), 0));
        return { signups, spendingAgents, conversionRate: ratio(spendingAgents, signups), revenue, revenuePerSignup: signups ? round2(revenue / signups) : 0 };
      };
      return {
        summary: group(joined),
        verticals: [...groupBy(joined, (x) => x.p.vertical)].map(([vertical, list]) => ({ vertical, ...group(list), share: ratio(list.length, joined.length) })).sort((a, b) => b.signups - a.signups),
        byDay: daysBetween(from, to).map((day) => ({ day, total: joined.filter((x) => x.day === day).length, byVertical: {} })),
        meta: { generatedAt: new Date().toISOString(), source: 'firestore.users.onboarding', truncated: false },
      };
    },
  },
  {
    path: '/api/admin/analytics-drilldown',
    handle: ({ query }) => {
      const type = String(query.type ?? '');
      const id = String(query.id ?? '');
      if (!['campaign', 'agent'].includes(type)) throw new ApiError('type must be campaign or agent', 400);
      if (!id) throw new ApiError('id is required', 400);
      const rows = logsInRange(query).rows.filter((l) => (type === 'campaign' ? l.campaign === id : l.agentId === id));
      const m = metrics(rows);
      return {
        type,
        id,
        summary: { calls: m.calls, answerRate: m.answerRate, billableRate: m.billableRate },
        outcomes: { completed: m.answeredCalls, missed: m.calls - m.answeredCalls, billable: m.billableCalls },
        trend: [...groupBy(rows, (l) => localDay(l.createdAt))].map(([day, list]) => { const d = metrics(list); return { day, calls: d.calls, answerRate: d.answerRate, billableRate: d.billableRate }; }).sort((a, b) => a.day.localeCompare(b.day)),
        recentLogs: rows.slice(-50).reverse().map((l) => logRow(l, true)),
      };
    },
  },
  {
    method: 'POST',
    path: '/api/admin/call-logs/refund',
    handle: ({ body }) => {
      const log = logs().find((l) => l.id === body?.callLogId && l.agentId === body?.agentId);
      const reason = String(body?.reason ?? '').trim();
      if (!log) throw new ApiError('Call log not found', 404);
      if (log.contestStatus === 'pending') throw new ApiError('Resolve the pending contest before issuing a direct refund', 409);
      if (reason.length < 10) throw new ApiError('Refund reason must be at least 10 characters', 400);
      if (log.refunded) throw new ApiError('This call has already been refunded', 409);
      if (!log.isBillable) throw new ApiError('Only billable calls can be refunded', 400);
      log.refunded = true;
      log.refundReason = reason;
      const p = person(log.agentId);
      const refundAmountCents = Math.round(log.cost * 100);
      if (p) p.balance += refundAmountCents;
      return { success: true, newBalance: p?.balance ?? refundAmountCents, refundAmountCents, callLogId: log.id };
    },
  },
  {
    method: 'PATCH',
    path: /^\/api\/admin\/users\/([^/]+)\/call-logs\/([^/]+)\/disposition$/,
    handle: ({ params, body }) => {
      const log = logs().find((l) => l.id === decodeURIComponent(params[1]) && l.agentId === decodeURIComponent(params[0]));
      if (!log || typeof body?.disposition !== 'string') throw new ApiError('Call log not found or failed to update', 404);
      log.disposition = body.disposition;
      return { success: true, message: 'Disposition updated' };
    },
  },

  { path: '/api/admin/call-trace', handle: ({ query }) => callTrace(String(query.q ?? '')) },

  // Counts on Overview and More come from lists the other admin screens own.
  shared('/api/admin/call-contests', () => ({ contests: [] })),
  shared('/api/admin/suspicious-agents', () => ({ agents: [] })),
  shared('/api/admin/qa-reviews/pending-count', () => ({ pending: 0 })),
  shared('/api/admin/agencies', () => ({ agencies: [] })),
  shared('/api/support-desk/kpis', () => ({ open: 0, waiting: 0, closed: 0, closedToday: 0, staffOnline: 1 })),
  forKnownAgent(
    /^\/api\/admin\/suspicious-agents\/([^/]+)\/force-charge$/,
    'POST',
    (p, req) => {
      const log = logs().find((l) => l.callSid === req.body?.callSid && l.agentId === p.id);
      // A charge for a call we do not hold belongs to the suspicious-drops sample data.
      if (!log) return passOn(req)?.result ?? { success: true, action: 'force_charged', amountCents: 2500, campaignId: req.body?.campaignId ?? null, callSid: req.body?.callSid ?? null };
      const campaign = campaignOf(req.body?.campaignId ?? log.campaign);
      if (!campaign) throw new ApiError('Could not determine campaign price. Pass campaignId in the request body.', 400);
      const chargeCents = Math.round(campaign.price * 100);
      if (log.forceCharged) return { success: true, alreadyCharged: true, action: 'already_force_charged', amountCents: log.forceChargeCents ?? chargeCents, campaignId: campaign.id, callSid: log.callSid };
      if (p.balance < chargeCents) return { success: false, insufficientBalance: true, chargeCents, currentBalanceCents: p.balance, shortfallCents: chargeCents - p.balance, campaignLabel: campaign.label };
      p.balance -= chargeCents;
      Object.assign(log, { forceCharged: true, forceChargedAt: new Date().toISOString(), forceChargeCents: chargeCents });
      return { success: true, action: 'force_charged', amountCents: chargeCents, campaignId: campaign.id, callSid: log.callSid };
    },
    ({ body }) => ({ success: true, action: 'force_charged', amountCents: 2500, campaignId: body?.campaignId ?? null, callSid: body?.callSid ?? null }),
  ),
  shared(/^\/api\/admin\/suspicious-agents\/([^/]+)\/dismiss$/, ({ params }) => ({ success: true, agentId: params[0], action: 'dismissed' }), 'POST'),
];
