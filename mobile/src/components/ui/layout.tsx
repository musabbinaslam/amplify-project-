import type { ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { colors, radius, space } from '@/theme';
import { T } from './Text';

type ScreenProps = {
  children: ReactNode;
  /** Scrolls by default; pass false for screens that manage their own list. */
  scroll?: boolean;
  gap?: number;
  /** Pinned under the content (primary action, tab bar is separate). */
  footer?: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Set false when a tab bar sits below, so no bottom inset is added. */
  bottomInset?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  keyboardPersist?: boolean;
};

/** Page frame: background, safe-area top, 20 px gutters, 16 px rhythm. */
export function Screen({ children, scroll = true, gap = space.gap, footer, onRefresh, refreshing = false, bottomInset = true, contentStyle }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const pad: ViewStyle = { paddingTop: insets.top + 12, paddingHorizontal: space.screen, paddingBottom: 20, gap };
  const bottom = bottomInset ? Math.max(insets.bottom, 12) : 0;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {scroll ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={[pad, !footer && { paddingBottom: 20 + bottom }, contentStyle]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.green} /> : undefined}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, pad, !footer && { paddingBottom: 20 + bottom }, contentStyle]}>{children}</View>
      )}
      {footer ? (
        <View style={{ paddingHorizontal: space.screen, paddingTop: 12, paddingBottom: bottom + 8, gap: 10, backgroundColor: colors.bg }}>
          {footer}
        </View>
      ) : null}
    </View>
  );
}

/** Sub-page header: back button, title, optional right action. */
export function TopBar({ title, right, onBack }: { title: string; right?: ReactNode; onBack?: () => void }) {
  const goBack = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, marginTop: -4, marginLeft: -8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={goBack} hitSlop={6} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <ChevronLeft size={24} color={colors.text} />
      </Pressable>
      <T size={22} weight="600" numberOfLines={1} style={{ flex: 1 }} accessibilityRole="header">
        {title}
      </T>
      {right}
    </View>
  );
}

/** Large page title with an optional helper line. */
export function H1({ title, sub }: { title: string; sub?: string }) {
  return (
    <View style={{ gap: 4 }}>
      <T size={30} weight="600" lh={1.15} accessibilityRole="header">
        {title}
      </T>
      {sub ? (
        <T size={15} lh={1.4} color={colors.sub}>
          {sub}
        </T>
      ) : null}
    </View>
  );
}

/** Small uppercase section label. */
export function Label({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style}>
      <T size={12} weight="500" color={colors.label} upper>
        {children}
      </T>
    </View>
  );
}

export function Card({ children, pad = 16, gap = 12, style }: { children: ReactNode; pad?: number; gap?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ padding: pad, gap, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: radius.xl }, style]}>
      {children}
    </View>
  );
}

/** Equal-width columns that wrap into rows. */
export function Grid({ children, cols = 3, gap = 8 }: { children: ReactNode[] | ReactNode; cols?: number; gap?: number }) {
  const items = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean) as ReactNode[];
  const rows: ReactNode[][] = [];
  for (let i = 0; i < items.length; i += cols) rows.push(items.slice(i, i + cols));
  return (
    <View style={{ gap }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', gap }}>
          {row.map((item, i) => (
            <View key={i} style={{ flex: 1, minWidth: 0 }}>
              {item}
            </View>
          ))}
          {Array.from({ length: cols - row.length }, (_, i) => (
            <View key={`pad${i}`} style={{ flex: 1 }} />
          ))}
        </View>
      ))}
    </View>
  );
}

export function Row({ children, gap = 12, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}
