import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { colors } from '@/theme';
import { T } from '@/components/ui';

/** Colours of the three call outcomes, as in the design's "Call trends" chart. */
export const OUTCOME_COLORS = { billable: colors.green, answered: '#6a6a6a', missed: colors.red } as const;

export type StackedDatum = { label: string; parts: { value: number; color: string }[] };

/** Show at most ~7 axis labels however many bars there are. */
const labelEvery = (count: number) => Math.max(1, Math.ceil(count / 7));

/** One column per entry, segments stacked bottom-up in the order given. */
export function StackedBars({ data, height = 110, summary }: { data: StackedDatum[]; height?: number; summary: string }) {
  const max = Math.max(1, ...data.map((d) => d.parts.reduce((sum, p) => sum + p.value, 0)));
  const step = labelEvery(data.length);
  const gap = data.length > 14 ? 2 : 6;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={summary} style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap, height }}>
        {data.map((d, i) => (
          <View key={i} style={{ flex: 1, height, justifyContent: 'flex-end', gap: 2 }}>
            {[...d.parts].reverse().map((p, j) => (p.value > 0 ? <View key={j} style={{ height: Math.max(2, (p.value / max) * (height - 4)), borderRadius: 3, backgroundColor: p.color }} /> : null))}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap }}>
        {data.map((d, i) => (
          <View key={i} style={{ flex: 1, alignItems: 'center', overflow: 'visible' }}>
            {i % step === 0 ? (
              <T size={11} color={colors.label} numberOfLines={1} style={{ minWidth: 44, textAlign: 'center' }}>
                {d.label}
              </T>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
}

/** One horizontal bar split into parts (outcome mix, pool mix). */
export function SplitBar({ parts, summary }: { parts: { value: number; color: string }[]; summary: string }) {
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={summary} style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: '#262626', gap: total ? 2 : 0 }}>
      {parts.map((p, i) => (p.value > 0 ? <View key={i} style={{ flexGrow: p.value, flexBasis: 0, backgroundColor: p.color }} /> : null))}
    </View>
  );
}

/** Area line chart for one series. Measures its own width so it fills the card. */
export function LineChart({ values, labels, height = 96, color = colors.green, summary }: { values: number[]; labels: string[]; height?: number; color?: string; summary: string }) {
  const [width, setWidth] = useState(0);
  const max = Math.max(1, ...values);
  const pad = 6;
  const points = values.map((v, i) => ({
    x: values.length === 1 ? width / 2 : pad + (i / (values.length - 1)) * Math.max(0, width - pad * 2),
    y: pad + (1 - v / max) * (height - pad * 2),
  }));
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = points.length > 1 ? `${line} L${points[points.length - 1].x.toFixed(1)},${height} L${points[0].x.toFixed(1)},${height} Z` : '';
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={summary} style={{ gap: 6 }}>
      <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 ? (
          <Svg width={width} height={height}>
            <Defs>
              <LinearGradient id="adminLineFill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={color} stopOpacity={0.28} />
                <Stop offset="1" stopColor={color} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            {area ? <Path d={area} fill="url(#adminLineFill)" /> : null}
            {points.length > 1 ? <Path d={line} stroke={color} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" /> : null}
            {points.length <= 14 ? points.map((p, i) => <Circle key={i} cx={p.x} cy={p.y} r={3} fill={color} />) : null}
          </Svg>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T size={11} color={colors.label}>
          {labels[0] ?? ''}
        </T>
        <T size={11} color={colors.label}>
          {labels.length > 1 ? labels[labels.length - 1] : ''}
        </T>
      </View>
    </View>
  );
}
