import { deviceTimeZone, ymd } from '@/lib/format';
import type { Tone } from '@/theme';
import type { AgentStatus, DateRange, LiveAgent, LiveCall, RangeKey } from './types';

export const ADMIN_TZ = 'America/New_York';

/** Today's date in Eastern time, the day the admin overview reports on. */
export function todayEastern(): DateRange {
  let day = ymd();
  try {
    day = new Intl.DateTimeFormat('en-CA', { timeZone: ADMIN_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch {
    // Old JS engines without time zone data: fall back to the device's date.
  }
  return { from: day, to: day, tz: ADMIN_TZ };
}

/** A window of `days` days ending today, in Eastern time. */
export function easternRange(days: number): DateRange {
  const today = todayEastern();
  const [y, m, d] = today.to.split('-').map(Number);
  // Date-only maths in UTC so daylight saving never shifts the day.
  const start = new Date(Date.UTC(y, m - 1, d - (days - 1)));
  return { ...today, from: start.toISOString().slice(0, 10) };
}

export const RANGE_LABELS: Record<RangeKey, string> = { today: 'Today', yesterday: 'Yesterday', '7d': 'Last 7 days', '30d': 'Last 30 days', '90d': 'Last 90 days' };

/** from/to in the device's time zone for a preset. */
export function rangeFor(key: RangeKey): DateRange {
  const tz = deviceTimeZone();
  const end = new Date();
  const start = new Date();
  if (key === 'yesterday') {
    start.setDate(start.getDate() - 1);
    end.setDate(end.getDate() - 1);
  } else {
    const back = key === 'today' ? 0 : key === '30d' ? 29 : key === '90d' ? 89 : 6;
    start.setDate(start.getDate() - back);
  }
  return { from: ymd(start), to: ymd(end), tz };
}

export const isRangeKey = (value: unknown): value is RangeKey => typeof value === 'string' && value in RANGE_LABELS;

export type StatusKey = 'incall' | 'ringing' | 'wrapup' | 'available' | 'paused' | 'unknown';

/** Bucket used for colour, filters and ordering. RESERVED is shown as Available, like the website. */
export function statusKey(status: AgentStatus | string | undefined): StatusKey {
  switch (status) {
    case 'AVAILABLE':
    case 'RESERVED':
      return 'available';
    case 'IN_CALL':
      return 'incall';
    case 'RINGING':
      return 'ringing';
    case 'WRAP_UP':
      return 'wrapup';
    case 'PAUSED':
      return 'paused';
    default:
      return 'unknown';
  }
}

export const STATUS_ORDER: StatusKey[] = ['incall', 'ringing', 'wrapup', 'available', 'paused', 'unknown'];
export const STATUS_LABEL: Record<StatusKey, string> = { incall: 'In call', ringing: 'Ringing', wrapup: 'Wrap up', available: 'Available', paused: 'Paused', unknown: 'Unknown' };
export const STATUS_TONE: Record<StatusKey, Tone> = { incall: 'green', ringing: 'cyan', wrapup: 'yellow', available: 'neutral', paused: 'red', unknown: 'neutral' };

/** The API falls back to the user id when a profile has no name; treat that as "no name". */
export function realName(...rows: (LiveAgent | LiveCall | null | undefined)[]): string | null {
  for (const row of rows) {
    if (!row) continue;
    const id = (row as LiveAgent).id ?? row.agentId;
    const name = [(row as LiveCall).agentName, (row as LiveAgent).displayName].find((n) => n && String(n).trim() && n !== id && n !== row.agentId);
    if (name) return String(name).trim();
  }
  return null;
}

/**
 * Seconds a call has been live. Uses `startedAt` corrected for the gap between
 * the server's clock and this phone's, else the server's `durationSec` plus
 * the time since that answer arrived.
 */
export function liveSeconds(call: LiveCall, now: number, sync: { offsetMs: number; receivedAt: number }) {
  const started = call.startedAt ? Date.parse(call.startedAt) : NaN;
  if (Number.isFinite(started)) return Math.max(0, Math.floor((now + sync.offsetMs - started) / 1000));
  const since = sync.receivedAt ? Math.max(0, now - sync.receivedAt) : 0;
  return Math.max(0, Math.floor((Number(call.durationSec) || 0) + since / 1000));
}

export const LONG_CALL_SEC = 10 * 60;
export const VERY_LONG_CALL_SEC = 20 * 60;

/** Twilio party → readable label ("client:<uid>" is the agent's app, "sip:" a trunk). */
export function partyLabel(raw: string | null | undefined, phoneFormat: (value: string) => string) {
  if (!raw) return 'Unknown';
  const value = String(raw);
  if (value.startsWith('client:')) return 'Agent app';
  if (value.startsWith('sip:')) return value.slice(4).split('@')[0] || value;
  return phoneFormat(value);
}

export const shortSid = (sid: string | null | undefined) => {
  const s = String(sid ?? '');
  return s.length <= 14 ? s : `${s.slice(0, 6)}…${s.slice(-4)}`;
};

/** "Mon 12" style label for a YYYY-MM-DD day key (parsed as a local date, not UTC). */
export function dayLabel(day: string, short = false) {
  const [y, m, d] = day.split('-').map(Number);
  if (!y || !m || !d) return day;
  const date = new Date(y, m - 1, d);
  return short ? date.toLocaleDateString('en-US', { weekday: 'narrow' }) : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export const roleLabel = (role: string | null | undefined) =>
  ({ agent: 'Agent', agency_agent: 'Agency agent', agency_admin: 'Agency admin', admin: 'Admin', qa: 'QA', manager: 'Manager', support: 'Support' })[String(role || 'agent')] ?? String(role);
