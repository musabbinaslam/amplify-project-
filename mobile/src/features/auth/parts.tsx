import type { ComponentType, ReactNode } from 'react';
import { Image, KeyboardAvoidingView, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft } from 'lucide-react-native';
import { colors } from '@/theme';
import { Screen, T } from '@/components/ui';

type IconType = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/**
 * Frame for sign-in and sign-up pages: 24 px gutters as in the design, content
 * that fills the screen so the last element can sit at the bottom, and room for the keyboard.
 */
export function AuthScreen({ children, gap = 18, hero = false, footer, onRefresh, refreshing }: { children: ReactNode; gap?: number; hero?: boolean; footer?: ReactNode; onRefresh?: () => void; refreshing?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.bg }}>
      <Screen gap={gap} footer={footer} onRefresh={onRefresh} refreshing={refreshing} contentStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: insets.top + (hero ? 20 : 10) }}>
        {children}
      </Screen>
    </KeyboardAvoidingView>
  );
}

/** Pushes what follows to the bottom of a short page. */
export const Spacer = () => <View style={{ flexGrow: 1, minHeight: 4 }} />;

export function Brand() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Image source={require('../../../assets/logo.png')} style={{ width: 38, height: 35 }} resizeMode="contain" accessibilityIgnoresInvertColors />
      <T size={16} weight="700" style={{ letterSpacing: 16 * 0.14 }}>
        CALLSFLOW
      </T>
    </View>
  );
}

export function AuthHeader({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  return (
    <View style={{ gap: 8 }}>
      <T size={13} weight="600" color={colors.green} style={{ letterSpacing: 1.3, textTransform: 'uppercase' }}>
        {eyebrow}
      </T>
      <T size={32} weight="600" lh={1.1} accessibilityRole="header">
        {title}
      </T>
      {sub ? (
        <T size={16} lh={1.4} color={colors.sub}>
          {sub}
        </T>
      ) : null}
    </View>
  );
}

/** Round tinted icon that leads a status page (64 px in the design). */
export function HeroIcon({ icon: Icon, tone = 'green' }: { icon: IconType; tone?: 'green' | 'yellow' | 'red' }) {
  const map = { green: [colors.green, colors.greenDim], yellow: [colors.yellow, colors.yellowDim], red: [colors.red, colors.redDim] } as const;
  const [fg, bg] = map[tone];
  return (
    <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon size={28} color={fg} strokeWidth={2} />
    </View>
  );
}

/** Back button, "Step 2 of 3 · Profile" and the progress bars. */
export function SignupSteps({ step, total, label, onBack }: { step: number; total: number; label: string; onBack: () => void }) {
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 44, marginLeft: -10 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <ChevronLeft size={24} color={colors.text} />
        </Pressable>
        <T size={15} weight="500" color={colors.sub}>
          Step {step} of {total} · {label}
        </T>
      </View>
      <View accessibilityLabel={`Step ${step} of ${total}`} style={{ flexDirection: 'row', gap: 6 }}>
        {Array.from({ length: total }, (_, i) => (
          <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < step ? colors.green : '#333333' }} />
        ))}
      </View>
    </View>
  );
}

export function OrDivider() {
  const line = { flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.12)' } as const;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={line} />
      <T size={14} color={colors.label}>
        or
      </T>
      <View style={line} />
    </View>
  );
}

/** Text-only action with a full-size touch target. */
export function TextLink({ text, onPress, color = colors.green, align = 'center', disabled }: { text: string; onPress: () => void; color?: string; align?: 'center' | 'flex-start' | 'flex-end'; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="link" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} hitSlop={4} style={({ pressed }) => [{ alignSelf: align, minHeight: 44, justifyContent: 'center', paddingHorizontal: align === 'center' ? 12 : 0 }, (pressed || disabled) && { opacity: 0.6 }]}>
      <T size={15} weight="600" color={color}>
        {text}
      </T>
    </Pressable>
  );
}

/** "New to CallsFlow? Sign up" line at the foot of a page. */
export function FooterPrompt({ prompt, link, onPress }: { prompt: string; link: string; onPress: () => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', paddingTop: 8 }}>
      <T size={15} color={colors.sub}>
        {prompt}
      </T>
      <Pressable accessibilityRole="link" onPress={onPress} hitSlop={6} style={({ pressed }) => [{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }, pressed && { opacity: 0.6 }]}>
        <T size={15} weight="600" color={colors.green}>
          {link}
        </T>
      </Pressable>
    </View>
  );
}

/** Numbered row used on the identity check page; `done` swaps the number for a tick colour. */
export function NumberedRow({ n, title, meta, last, done }: { n: number; title: string; meta: string; last?: boolean; done?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, ...(last ? null : { borderBottomWidth: 1, borderBottomColor: colors.lineSoft }) }}>
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: done ? colors.greenDim : colors.avatar, alignItems: 'center', justifyContent: 'center' }}>
        <T size={15} weight="600" color={done ? colors.green : colors.text}>
          {n}
        </T>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={16} weight="600" numberOfLines={1}>
          {title}
        </T>
        <T size={14} color={colors.sub} numberOfLines={1}>
          {meta}
        </T>
      </View>
    </View>
  );
}
