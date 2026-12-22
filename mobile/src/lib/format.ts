/** $1,234.50 from dollars. */
export function money(dollars: number | null | undefined, opts: { cents?: boolean } = {}) {
  const n = Number(dollars ?? 0);
  const showCents = opts.cents ?? !Number.isInteger(n);
  return `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: showCents ? 2 : 0, maximumFractionDigits: showCents ? 2 : 0 })}`;
}

/** $12.34 from integer cents. */
export const cents = (value: number | null | undefined, opts: { cents?: boolean } = { cents: true }) => money(Number(value ?? 0) / 100, opts);

/** 3:07 or 1:02:09 from seconds. */
export function clock(totalSeconds: number | null | undefined) {
  const s = Math.max(0, Math.floor(Number(totalSeconds ?? 0)));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** 00:07 style timer (always two-digit minutes). */
export const timer = (totalSeconds: number) => {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

/** "4m 12s" / "1h 5m" for totals. */
export function duration(totalSeconds: number | null | undefined) {
  const s = Math.max(0, Math.round(Number(totalSeconds ?? 0)));
  if (s < 60) return `${s}s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m ${s % 60}s`;
}

/** 0.4567 → "46%". */
export const pct = (fraction: number | null | undefined) => `${Math.round(Number(fraction ?? 0) * 100)}%`;

/** (555) 010-1234 for US numbers; other input is returned trimmed. */
export function phone(raw: string | null | undefined) {
  const value = String(raw ?? '').trim();
  if (!value) return 'Unknown';
  if (/^client:/i.test(value)) return 'Agent app';
  const digits = value.replace(/\D/g, '');
  const ten = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  return ten.length === 10 ? `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}` : value;
}

const toDate = (value: unknown): Date | null => {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'object') {
    const v = value as { _seconds?: number; seconds?: number };
    const secs = v._seconds ?? v.seconds;
    if (typeof secs === 'number') return new Date(secs * 1000);
  }
  const d = new Date(value as string | number);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** "Today 2:41 PM", "Yesterday 9:05 AM", "Mar 4, 2:41 PM". */
export function dateTime(value: unknown) {
  const d = toDate(value);
  if (!d) return '';
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const today = new Date();
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(today) - start(d)) / 86_400_000);
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Yesterday ${time}`;
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : null) })}, ${time}`;
}

export function dateOnly(value: unknown) {
  const d = toDate(value);
  return d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
}

/** "just now", "5m ago", "3h ago", "2d ago", then a date. */
export function ago(value: unknown) {
  const d = toDate(value);
  if (!d) return '';
  const s = Math.max(0, Math.round((Date.now() - d.getTime()) / 1000));
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86_400) return `${Math.round(s / 3600)}h ago`;
  if (s < 7 * 86_400) return `${Math.round(s / 86_400)}d ago`;
  return dateOnly(d);
}

/** YYYY-MM-DD in the device's time zone. */
export function ymd(d: Date = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const deviceTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York';
  } catch {
    return 'America/New_York';
  }
};

/** from/to (YYYY-MM-DD) for the last N days including today. */
export function lastDays(n: number) {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - (n - 1));
  return { from: ymd(from), to: ymd(to) };
}

export const titleCase = (value: string | null | undefined) =>
  String(value ?? '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
