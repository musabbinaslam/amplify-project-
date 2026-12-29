import { useInfiniteQuery, useQuery, type InfiniteData } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { dispositionLabel } from '@/lib/constants';
import { money, phone, timer, ymd } from '@/lib/format';
import { queryClient } from '@/lib/queryClient';
import type { CallLog } from '@/lib/types';
import type { Tone } from '@/theme';

// ── Date range ──────────────────────────────────────────────────────────────

export type RangeKey = 'today' | 'last7' | 'last30' | 'all' | 'custom';
/** `start`/`end` are local days (YYYY-MM-DD) and only used by the custom range. */
export type LogRange = { key: RangeKey; start?: string; end?: string };

export const RANGE_PRESETS: { key: Exclude<RangeKey, 'custom'>; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'last7', label: 'Last 7 days' },
  { key: 'last30', label: 'Last 30 days' },
  { key: 'all', label: 'All time' },
];

const localDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};

const shortDay = (day: string) => localDay(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export function rangeLabel(range: LogRange) {
  if (range.key !== 'custom') return RANGE_PRESETS.find((p) => p.key === range.key)!.label;
  if (!range.start) return 'Custom';
  return !range.end || range.end === range.start ? shortDay(range.start) : `${shortDay(range.start)} – ${shortDay(range.end)}`;
}

/** startDate/endDate for GET /api/voice/logs. Worked out per request so "Today" survives midnight. */
function rangeParams(range: LogRange): { startDate?: string; endDate?: string } {
  const startOfDay = (back: number) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - back);
    return d.toISOString();
  };
  if (range.key === 'today') return { startDate: startOfDay(0) };
  if (range.key === 'last7') return { startDate: startOfDay(6) };
  if (range.key === 'last30') return { startDate: startOfDay(29) };
  if (range.key === 'custom' && range.start) {
    const end = localDay(range.end ?? range.start);
    end.setDate(end.getDate() + 1); // through the end of the last day, like the website
    return { startDate: localDay(range.start).toISOString(), endDate: end.toISOString() };
  }
  return {};
}

// ── Queries ─────────────────────────────────────────────────────────────────

const PAGE = 50;
type LogsData = InfiniteData<CallLog[], string | undefined>;

const occurredAt = (log: Pick<CallLog, 'createdAt' | 'timestamp'>) => log.createdAt || log.timestamp || '';

/**
 * Call history, newest first. The server filters by date and pages with a
 * `before` cursor (the createdAt of the last row of a full page, which is also
 * what it sends in X-Next-Cursor). Billing/missed filters and search are done
 * on the loaded rows, as on the website.
 */
export function useCallLogs(range: LogRange, enabled = true) {
  return useInfiniteQuery({
    queryKey: ['logs', range.key, range.start ?? null, range.end ?? null],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api<CallLog[]>('/api/voice/logs', { query: { ...rangeParams(range), limit: PAGE, before: pageParam } }),
    getNextPageParam: (last) => (Array.isArray(last) && last.length === PAGE ? occurredAt(last[last.length - 1]) || undefined : undefined),
    refetchInterval: enabled ? 30_000 : false,
    enabled,
  });
}

const matches = (row: CallLog, id: string) => row.id === id || row.callSid === id;

/** A call already loaded by any list, so the detail screen can open instantly. */
export function cachedLog(id: string): CallLog | undefined {
  for (const [, data] of queryClient.getQueriesData<LogsData>({ queryKey: ['logs'] })) {
    for (const page of data?.pages ?? []) {
      const hit = Array.isArray(page) ? page.find((row) => matches(row, id)) : undefined;
      if (hit) return hit;
    }
  }
  return queryClient.getQueryData<CallLog>(['log', id]);
}

/**
 * One call. There is no single-call endpoint, so this asks the list for the
 * second the call happened in when that is known, and otherwise walks back
 * through history until the call turns up.
 */
async function fetchLog(id: string, at?: string): Promise<CallLog> {
  const known = at || occurredAt(cachedLog(id) ?? {});
  const time = known ? new Date(known).getTime() : NaN;
  if (!Number.isNaN(time)) {
    const rows = await api<CallLog[]>('/api/voice/logs', { query: { startDate: new Date(time - 1000).toISOString(), endDate: new Date(time + 1000).toISOString(), limit: 20 } });
    const hit = rows.find((row) => matches(row, id));
    if (hit) return hit;
  }
  let before: string | undefined;
  let historyEnded = false;
  for (let page = 0; page < 4; page += 1) {
    const rows = await api<CallLog[]>('/api/voice/logs', { query: { limit: 500, before } });
    const hit = rows.find((row) => matches(row, id));
    if (hit) return hit;
    if (rows.length < 500) {
      historyEnded = true;
      break;
    }
    before = occurredAt(rows[rows.length - 1]) || undefined;
    if (!before) {
      historyEnded = true;
      break;
    }
  }
  throw new Error(
    historyEnded
      ? 'This call is no longer in your history.'
      : "Couldn't find this call in your most recent 2,000 calls. Open it from the call list instead.",
  );
}

export const useCallLog = (id: string, at?: string) =>
  useQuery({ queryKey: ['log', id], queryFn: () => fetchLog(id, at), placeholderData: () => cachedLog(id), enabled: !!id, retry: false });

/** Applies a change to a call everywhere it is cached (lists and detail). */
export function patchCachedLog(id: string, patch: Partial<CallLog>) {
  queryClient.setQueriesData<LogsData>({ queryKey: ['logs'] }, (data) =>
    data ? { ...data, pages: data.pages.map((page) => page.map((row) => (row.id === id ? { ...row, ...patch } : row))) } : data,
  );
  queryClient.setQueryData<CallLog>(['log', id], (row) => (row ? { ...row, ...patch } : row));
  void queryClient.invalidateQueries({ queryKey: ['log', id] });
}

// ── Mutations ───────────────────────────────────────────────────────────────

/**
 * Changes the outcome of a past call. This is the website's call-log endpoint;
 * PATCH /api/voice/logs/:callSid is the post-call wrap-up one and also puts the
 * agent back in the routing pool, so it must not be used here.
 */
export async function updateDisposition(log: CallLog, disposition: string) {
  await api(`/api/users/me/call-logs/${encodeURIComponent(log.id)}/disposition`, { method: 'PATCH', body: { disposition } });
  patchCachedLog(log.id, { disposition });
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
}

export type ProofFile = { uri: string; name: string; mimeType: string; size?: number; file?: File };

export const MAX_PROOF_FILES = 3;
export const MAX_PROOF_BYTES = 5 * 1024 * 1024;
export const MAX_PROOF_TOTAL_BYTES = 12 * 1024 * 1024;
export const MIN_CONTEST_REASON = 10;

export async function submitContest(log: CallLog, input: { category: string; reason: string; proof: ProofFile[] }) {
  const form = new FormData();
  form.append('reason', input.reason.trim());
  form.append('category', input.category);
  for (const file of input.proof) {
    // Web gives a real File; native uploads straight from the picked file's URI.
    if (file.file) form.append('proof', file.file);
    else form.append('proof', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
  }
  const res = await api<{ contestId?: string; status?: string }>(`/api/voice/logs/${encodeURIComponent(log.id)}/contest`, { method: 'POST', body: form });
  patchCachedLog(log.id, { contestStatus: 'pending', contestId: res?.contestId ?? log.contestId ?? null });
  return res;
}

// ── What a call is, in the app's words ──────────────────────────────────────

export type CallKind = 'billed' | 'under' | 'missed';

const NOT_ANSWERED = new Set(['missed', 'busy', 'failed', 'no-answer', 'no_answer', 'canceled', 'cancelled']);

type KindInput = Pick<CallLog, 'isBillable' | 'status' | 'duration'>;

export function callKind(log: KindInput): CallKind {
  if (log.isBillable) return 'billed';
  if (NOT_ANSWERED.has(String(log.status ?? '').toLowerCase())) return 'missed';
  return 'under';
}

export const KIND_TONE: Record<CallKind, Tone> = { billed: 'green', under: 'yellow', missed: 'red' };

export const campaignName = (log: Pick<CallLog, 'campaignLabel' | 'campaign'>) => log.campaignLabel || log.campaign || 'Inbound call';

/** The pill at the end of a row: what the call cost, or why it cost nothing. */
export function callBadge(log: KindInput & Pick<CallLog, 'cost' | 'refunded' | 'contestStatus'>): { text: string; tone: Tone } {
  const kind = callKind(log);
  if (log.refunded) return { text: 'Credited', tone: 'cyan' };
  if (log.contestStatus === 'pending') return { text: 'Under review', tone: 'yellow' };
  if (kind === 'billed') return { text: Number(log.cost) > 0 ? `Billed ${money(log.cost)}` : 'Billed', tone: 'green' };
  return kind === 'missed' ? { text: 'Missed', tone: 'red' } : { text: 'Under buffer', tone: 'yellow' };
}

const timeOnly = (value: string) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
};

const isToday = (value: string) => ymd(new Date(value)) === ymd();

/** "2:41 PM · 04:12 · Policy Closed", with the day in front when it is not today. */
export function callMeta(log: KindInput & Pick<CallLog, 'createdAt' | 'timestamp' | 'disposition'>) {
  const at = occurredAt(log);
  const day = at && !isToday(at) ? new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
  const head = [day, at ? timeOnly(at) : ''].filter(Boolean).join(', ');
  if (callKind(log) === 'missed') return [head, 'not answered'].filter(Boolean).join(' · ');
  return [head, timer(Number(log.duration) || 0), dispositionLabel(log.disposition)].filter(Boolean).join(' · ');
}

/**
 * Privacy rule (same as the website): the caller's number is only shown for calls
 * the agent paid for. The server sends it for every call, so it is hidden here.
 */
export function callerNumber(log: Pick<CallLog, 'from' | 'isBillable'>) {
  const raw = String(log.from ?? '').trim();
  if (!raw || raw.toLowerCase() === 'hidden') return 'Hidden';
  return log.isBillable ? phone(raw) : 'Hidden';
}

/** Search over what the agent may see: campaign, outcome, and the number only on billed calls. */
export function matchesSearch(log: CallLog, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/\D/g, '');
  const text = [log.campaignLabel, log.campaign, dispositionLabel(log.disposition), log.type].filter(Boolean).join(' ').toLowerCase();
  if (text.includes(q)) return true;
  return Boolean(log.isBillable && digits.length >= 3 && String(log.from ?? '').replace(/\D/g, '').includes(digits));
}

// ── Contest rules (same as the website and callContestService) ──────────────

export const CONTEST_WINDOW_HOURS = 24;

export type ContestState =
  | { kind: 'credited' }
  | { kind: 'pending' }
  | { kind: 'denied' }
  | { kind: 'open' }
  | { kind: 'closed' }
  | { kind: 'not_allowed' }
  | { kind: 'none' };

export function withinContestWindow(log: Pick<CallLog, 'createdAt' | 'timestamp'>) {
  const at = occurredAt(log);
  const time = at ? new Date(at).getTime() : NaN;
  return Number.isNaN(time) ? true : Date.now() - time <= CONTEST_WINDOW_HOURS * 3_600_000;
}

/** Order matters and matches the website's billing column. */
export function contestState(log: CallLog): ContestState {
  if (log.refunded) return { kind: 'credited' };
  if (log.contestStatus === 'pending') return { kind: 'pending' };
  if (log.contestStatus === 'denied') return { kind: 'denied' };
  if (!log.isBillable || !(Number(log.cost) > 0)) return { kind: 'none' };
  if (!withinContestWindow(log)) return { kind: 'closed' };
  if (log.allowRefunds === false) return { kind: 'not_allowed' };
  return { kind: 'open' };
}

/** The website only lets an outcome be changed once one exists (or the call was billed). */
export const canEditDisposition = (log: CallLog) => Boolean(log.disposition || log.isBillable);
