import { View } from 'react-native';
import { Minus, TrendingDown, TrendingUp } from 'lucide-react-native';
import { colors } from '@/theme';
import { T } from '@/components/ui';
import { ymd } from '@/lib/format';
import type { DashboardSummary } from '@/features/shared/queries';

// ── Periods (same windows as the website) ───────────────────────────────────

export const PERIODS = ['This Week', 'This Month', 'Last 30 Days'] as const;
export type Period = (typeof PERIODS)[number];

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

/** "This Week" is the rolling last 7 days including today, as on the website. */
export function periodRange(period: Period): { start: Date; end: Date } {
  const end = new Date();
  const start = startOfToday();
  if (period === 'This Month') start.setDate(1);
  else start.setDate(start.getDate() - (period === 'Last 30 Days' ? 29 : 6));
  return { start, end };
}

// ── Change vs the previous period ───────────────────────────────────────────

export type Delta = { dir: 'up' | 'down' | 'flat'; pct: number };

/** Percent change. With nothing to compare against, any activity counts as up 100%. */
export function trendDelta(current: number, previous: number): Delta {
  if (!previous) return current ? { dir: 'up', pct: 100 } : { dir: 'flat', pct: 0 };
  const pct = Math.round(((current - previous) / previous) * 100);
  return pct > 0 ? { dir: 'up', pct } : pct < 0 ? { dir: 'down', pct: Math.abs(pct) } : { dir: 'flat', pct: 0 };
}

/** KPI tile: caption, big number, helper line, and the change against the period before. */
export function KpiTile({ label, value, sub, delta, neutral }: { label: string; value: string; sub: string; delta?: Delta; /** Up is not "good" for this number (spend). */ neutral?: boolean }) {
  const Icon = delta?.dir === 'up' ? TrendingUp : delta?.dir === 'down' ? TrendingDown : Minus;
  const color = !delta || delta.dir === 'flat' || neutral ? colors.sub : delta.dir === 'up' ? colors.green : colors.red;
  const change = delta ? (delta.dir === 'flat' ? 'no change' : `${delta.dir} ${delta.pct}%`) : '';
  return (
    <View accessible accessibilityLabel={`${label} ${value}. ${sub}.${change ? ` ${change} from the previous period.` : ''}`} style={{ paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, gap: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <T size={13} color={colors.sub} numberOfLines={1} style={{ flexShrink: 1 }}>
          {label}
        </T>
        {delta ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Icon size={13} color={color} />
            <T size={12} weight="600" color={color} tabular>
              {delta.pct}%
            </T>
          </View>
        ) : null}
      </View>
      <T size={26} weight="600" tabular numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </T>
      <T size={13} color={colors.label} numberOfLines={1}>
        {sub}
      </T>
    </View>
  );
}

// ── Calls and sales per day ─────────────────────────────────────────────────

export type Bucket = { label: string; calls: number; sales: number; a11y: string };

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/**
 * Chart columns for a period: one per day for the week, one per 7 days (W1, W2 …)
 * for the longer periods. `byDay` is keyed by local day because the request sends
 * the device's time zone.
 */
export function buildBuckets(period: Period, byDay: DashboardSummary['byDay'] | undefined): Bucket[] {
  const { start, end } = periodRange(period);
  const days: { date: Date; calls: number; sales: number }[] = [];
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const hit = byDay?.[ymd(d)];
    days.push({ date: new Date(d), calls: hit?.calls ?? 0, sales: hit?.sales ?? 0 });
  }
  const dayName = (d: Date) => d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  if (period === 'This Week') return days.map((d) => ({ label: DAY_LETTERS[d.date.getDay()], calls: d.calls, sales: d.sales, a11y: dayName(d.date) }));
  const weeks: Bucket[] = [];
  for (let i = 0; i < days.length; i += 7) {
    const chunk = days.slice(i, i + 7);
    const total = (key: 'calls' | 'sales') => chunk.reduce((sum, d) => sum + d[key], 0);
    weeks.push({ label: `W${weeks.length + 1}`, calls: total('calls'), sales: total('sales'), a11y: `${dayName(chunk[0].date)} to ${dayName(chunk[chunk.length - 1].date)}` });
  }
  return weeks;
}

const SERIES = { calls: '#4a4a4a', sales: colors.green } as const;

function LegendDot({ color, text }: { color: string; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <T size={13} color={colors.sub}>
        {text}
      </T>
    </View>
  );
}

export function ChartLegend() {
  return (
    <View style={{ flexDirection: 'row', gap: 14 }}>
      <LegendDot color={SERIES.calls} text="Calls" />
      <LegendDot color={SERIES.sales} text="Sales" />
    </View>
  );
}

/** Two bars per column (calls, sales) on a shared scale, with the count written above the calls bar. */
export function PairedBars({ buckets, height = 84 }: { buckets: Bucket[]; height?: number }) {
  const top = Math.max(1, ...buckets.map((b) => b.calls), ...buckets.map((b) => b.sales));
  const bar = (value: number) => (value > 0 ? Math.max(3, Math.round((value / top) * height)) : 3);
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {buckets.map((b, i) => (
        <View key={i} accessible accessibilityLabel={`${b.a11y}: ${b.calls} ${b.calls === 1 ? 'call' : 'calls'}, ${b.sales} ${b.sales === 1 ? 'sale' : 'sales'}`} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
          <T size={11} color={colors.sub} tabular numberOfLines={1}>
            {b.calls || ''}
          </T>
          <View style={{ width: '100%', height, flexDirection: 'row', alignItems: 'flex-end', gap: 3 }}>
            <View style={{ flex: 1, height: bar(b.calls), borderTopLeftRadius: 4, borderTopRightRadius: 4, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, backgroundColor: SERIES.calls }} />
            <View style={{ flex: 1, height: bar(b.sales), borderTopLeftRadius: 4, borderTopRightRadius: 4, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, backgroundColor: b.sales > 0 ? SERIES.sales : '#2c2c2c' }} />
          </View>
          <T size={12} color={colors.label} numberOfLines={1}>
            {b.label}
          </T>
        </View>
      ))}
    </View>
  );
}

// ── Dispositions ────────────────────────────────────────────────────────────

/** Labels the server groups calls under, in display order, each with its own colour. */
const DISPOSITION_COLORS: [string, string][] = [
  ['Sold', colors.green],
  ['Callback', colors.cyan],
  ['Answered', colors.textDim],
  ['Not Interested', colors.yellow],
  ['No Answer', '#8a8a8a'],
  ['Missed', colors.red],
];

export function dispositionParts(counts: Record<string, number> | undefined) {
  const known = DISPOSITION_COLORS.map(([label, color]) => ({ label, color, count: counts?.[label] ?? 0 }));
  // Anything the server adds later still gets counted.
  const other = Object.entries(counts ?? {})
    .filter(([label]) => !DISPOSITION_COLORS.some(([known]) => known === label))
    .reduce((sum, [, count]) => sum + count, 0);
  const parts = [...known, { label: 'Other', color: '#4a4a4a', count: other }].filter((p) => p.count > 0);
  const total = parts.reduce((sum, p) => sum + p.count, 0);
  return { total, parts: parts.map((p) => ({ ...p, pct: total ? Math.round((p.count / total) * 100) : 0 })) };
}

/** One stacked bar plus a legend that repeats every share as text. */
export function DispositionBreakdown({ counts }: { counts: Record<string, number> | undefined }) {
  const { parts } = dispositionParts(counts);
  const rows: (typeof parts)[] = [];
  for (let i = 0; i < parts.length; i += 2) rows.push(parts.slice(i, i + 2));
  return (
    <View style={{ gap: 12 }}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: 3, height: 12 }}>
        {parts.map((p) => (
          <View key={p.label} style={{ flex: p.count, minWidth: 4, borderRadius: 4, backgroundColor: p.color }} />
        ))}
      </View>
      <View style={{ gap: 6 }}>
        {rows.map((row, r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 12 }}>
            {row.map((p) => (
              <View key={p.label} accessible accessibilityLabel={`${p.label}: ${p.count}, ${p.pct}%`} style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: p.color }} />
                <T size={14} color={colors.textDim} numberOfLines={1} style={{ flex: 1 }}>
                  {p.label}
                </T>
                <T size={14} color={colors.sub} tabular>
                  {p.pct}%
                </T>
              </View>
            ))}
            {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
          </View>
        ))}
      </View>
    </View>
  );
}
