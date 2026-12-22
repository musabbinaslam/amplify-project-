import type { ComponentType, ReactNode } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { colors, tones, type Tone } from '@/theme';
import { T } from './Text';

type IconType = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/** Number with a caption. `big` puts the number first on a bordered tile. */
export function Stat({ label, value, color = colors.text, big, bg = colors.card2 }: { label: string; value: string | number; color?: string; big?: boolean; bg?: string }) {
  const number = (
    <T size={big ? 24 : 15} weight="600" color={color} tabular numberOfLines={1} adjustsFontSizeToFit>
      {value}
    </T>
  );
  const caption = (
    <T size={big ? 13 : 12} color={big ? colors.sub : colors.label} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
      {label}
    </T>
  );
  return (
    <View style={{ paddingVertical: big ? 12 : 10, paddingHorizontal: 12, borderRadius: big ? 16 : 12, backgroundColor: bg, gap: 2, ...(big ? { borderWidth: 1, borderColor: colors.line } : null) }}>
      {big ? number : caption}
      {big ? caption : number}
    </View>
  );
}

export function Pill({ text, tone = 'green', dot, height = 28 }: { text: string; tone?: Tone; dot?: boolean; height?: number }) {
  const { fg, bg } = tones[tone];
  return (
    // The outer view takes the parent's alignment (so a pill centres in a row); the inner one keeps its natural width.
    <View style={{ flexShrink: 0 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height, paddingHorizontal: 10, borderRadius: height / 2, backgroundColor: bg, alignSelf: 'flex-start' }}>
        {dot ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: fg }} /> : null}
        <T size={13} weight="600" color={fg} numberOfLines={1}>
          {text}
        </T>
      </View>
    </View>
  );
}

/** Round tinted icon holder used at the start of list rows. */
export function Bubble({ icon: Icon, tone = 'green', size = 42, iconSize = 18 }: { icon: IconType; tone?: Tone; size?: number; iconSize?: number }) {
  const { fg, bg } = tones[tone];
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <Icon size={iconSize} color={fg} strokeWidth={2.2} />
    </View>
  );
}

export const initialsOf = (name?: string | null) =>
  (name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || '?';

export function Avatar({ name, size = 42, fg = colors.text, bg = colors.avatar }: { name?: string | null; size?: number; fg?: string; bg?: string }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <T size={Math.round(size * 0.36)} weight="600" color={fg}>
        {initialsOf(name)}
      </T>
    </View>
  );
}

export function Chevron() {
  return <ChevronRight size={20} color={colors.label} />;
}

export function Money({ text, color = colors.text }: { text: string; color?: string }) {
  return (
    <T size={16} weight="600" color={color} tabular style={{ flexShrink: 0 }}>
      {text}
    </T>
  );
}

type ListRowProps = {
  lead?: ReactNode;
  title: string;
  meta?: string;
  trail?: ReactNode;
  height?: number;
  onPress?: () => void;
  last?: boolean;
  accessibilityLabel?: string;
};

/** List row: lead element, two text lines, trailing element. Tappable when onPress is given. */
export function ListRow({ lead, title, meta, trail, height = 68, onPress, last, accessibilityLabel }: ListRowProps) {
  const style: StyleProp<ViewStyle> = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: height,
    ...(last ? null : { borderBottomWidth: 1, borderBottomColor: colors.lineSoft }),
  };
  const body = (
    <>
      {lead}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={16} weight="600" numberOfLines={1}>
          {title}
        </T>
        {meta ? (
          <T size={14} color={colors.sub} tabular numberOfLines={1}>
            {meta}
          </T>
        ) : null}
      </View>
      {trail}
    </>
  );
  if (!onPress) return <View style={style}>{body}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? title} onPress={onPress} style={({ pressed }) => [style, pressed && { opacity: 0.7 }]}>
      {body}
    </Pressable>
  );
}

/** Key on the left, value on the right. */
export function KV({ k, v, last, color = colors.text }: { k: string; v: ReactNode; last?: boolean; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, minHeight: 46, ...(last ? null : { borderBottomWidth: 1, borderBottomColor: colors.lineSoft }) }}>
      <T size={15} color={colors.sub}>
        {k}
      </T>
      {typeof v === 'string' || typeof v === 'number' ? (
        <T size={15} weight="500" color={color} tabular style={{ flexShrink: 1, textAlign: 'right' }}>
          {v}
        </T>
      ) : (
        v
      )}
    </View>
  );
}

/** Simple bar chart. `highlight` is the index drawn in green. */
export function Bars({ values, height = 96, highlight, labels }: { values: number[]; height?: number; highlight?: number; labels?: string[] }) {
  const max = Math.max(1, ...values);
  const hi = highlight ?? values.length - 1;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height }}>
        {values.map((v, i) => (
          <View key={i} style={{ flex: 1, height: Math.max(4, Math.round((v / max) * height)), borderRadius: 6, backgroundColor: i === hi ? colors.green : '#2c2c2c' }} />
        ))}
      </View>
      {labels ? (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {labels.map((l, i) => (
            <T key={i} size={11} color={colors.label} center style={{ flex: 1 }} numberOfLines={1}>
              {l}
            </T>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function Progress({ pct, color = colors.green, height = 8 }: { pct: number; color?: string; height?: number }) {
  const width = `${Math.max(0, Math.min(100, pct))}%` as const;
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: '#262626', overflow: 'hidden' }}>
      <View style={{ width, height, borderRadius: height / 2, backgroundColor: color }} />
    </View>
  );
}
