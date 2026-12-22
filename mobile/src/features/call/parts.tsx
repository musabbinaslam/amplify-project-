import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Image, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Bell, ChevronLeft, Wallet as WalletIcon } from 'lucide-react-native';
import { colors } from '@/theme';
import { T } from '@/components/ui';
import { cents, phone } from '@/lib/format';
import { useNotifications, useWallet } from '@/features/shared/queries';

/** Seconds since `since` (epoch ms), ticking once a second. */
export function useElapsed(since: number | null | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!since) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [since]);
  return since ? Math.max(0, Math.floor((now - since) / 1000)) : 0;
}

/** Caller number with the middle hidden, as on the call screens: (214) •••-0142. */
export function maskedPhone(raw: string | null | undefined) {
  const formatted = phone(raw);
  const m = formatted.match(/^\((\d{3})\) \d{3}-(\d{4})$/);
  return m ? `(${m[1]}) •••-${m[2]}` : formatted;
}

/** "FE Inbounds · TX" style heading for a call. */
export const callTitle = (campaignLabel: string | null | undefined, lead: Record<string, string>) =>
  [campaignLabel || 'Inbound call', lead.state?.toUpperCase()].filter(Boolean).join(' · ');

export const callSubtitle = (from: string, lead: Record<string, string>) =>
  [maskedPhone(from), [lead.city, lead.state?.toUpperCase()].filter(Boolean).join(', ')].filter(Boolean).join(' · ');

/** Logo, wordmark, notification bell and wallet pill. */
export function BrandHeader({ showBell = true }: { showBell?: boolean }) {
  const wallet = useWallet();
  const notifications = useNotifications();
  const unread = (notifications.data ?? []).filter((n) => !n.read).length;
  const balance = wallet.data ? cents(wallet.data.balance) : '$—';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 44 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Image source={require('../../../assets/logo.png')} style={{ width: 34, height: 31 }} resizeMode="contain" accessibilityIgnoresInvertColors />
        <T size={15} weight="700" style={{ letterSpacing: 2.1 }}>
          CALLSFLOW
        </T>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {showBell ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'}
            onPress={() => router.push('/notifications')}
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.track, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' }}
          >
            <Bell size={20} color={colors.text} />
            {unread ? <View style={{ position: 'absolute', top: 10, right: 11, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.green }} /> : null}
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Wallet balance, ${balance}`}
          onPress={() => router.push('/wallet')}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: colors.track, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }}
        >
          <WalletIcon size={18} color={colors.green} />
          <T size={15} weight="600" tabular>
            {balance}
          </T>
        </Pressable>
      </View>
    </View>
  );
}

/** Expanding rings behind the live button and the incoming-call icon. */
export function PulseRings({ size, color = colors.green, count = 2, children }: { size: number; color?: string; count?: number; children: ReactNode }) {
  const [anims] = useState(() => Array.from({ length: count }, () => new Animated.Value(0)));
  useEffect(() => {
    const loops = anims.map((value, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 700),
          Animated.timing(value, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(value, { toValue: 0, duration: 0, useNativeDriver: true }),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [anims]);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {anims.map((value, i) => (
        <Animated.View
          key={i}
          pointerEvents="none"
          style={{
            position: 'absolute',
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: 2,
            borderColor: color,
            opacity: value.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
            transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [1, 1.4] }) }],
          }}
        />
      ))}
      {children}
    </View>
  );
}

/** Wizard header: back, "step n of 4", progress segments, title and helper. */
export function StepHeader({ step, title, sub }: { step: 1 | 2 | 3 | 4; title: string; sub: string }) {
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 44, marginLeft: -10 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <ChevronLeft size={24} color={colors.text} />
        </Pressable>
        <T size={15} weight="500" color={colors.sub}>
          Go-live setup · step {step} of 4
        </T>
      </View>
      <View accessibilityLabel={`Step ${step} of 4`} style={{ flexDirection: 'row', gap: 6 }}>
        {[1, 2, 3, 4].map((n) => (
          <View key={n} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: n <= step ? colors.green : '#333333' }} />
        ))}
      </View>
      <View style={{ gap: 6 }}>
        <T size={28} weight="600" lh={1.15} accessibilityRole="header">
          {title}
        </T>
        <T size={15} lh={1.4} color={colors.sub}>
          {sub}
        </T>
      </View>
    </View>
  );
}
