import { useState, type ComponentType } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Bell, ChartColumn, FileText, Gift, Headphones, LogOut, MessageSquare, PencilLine, Play, ShieldCheck, SlidersHorizontal, Trophy } from 'lucide-react-native';
import { colors } from '@/theme';
import { Avatar, Chevron, Grid, H1, Screen, T, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { displayName, isAdmin, useAuth } from '@/store/auth';
import { useAppMode } from '@/store/appMode';
import { useDialer } from '@/store/dialer';
import { toast } from '@/store/toast';
import { endVoiceSessionForSignOut } from '@/services/voice/session';
import { useNotifications } from '@/features/shared/queries';

type Item = { label: string; href: Href; icon: ComponentType<{ size?: number; color?: string }> };

const ITEMS: Item[] = [
  { label: 'Welcome', href: '/welcome', icon: Play },
  { label: 'Dashboard', href: '/dashboard', icon: ChartColumn },
  { label: 'Leaderboard', href: '/leaderboard', icon: Trophy },
  { label: 'Script', href: '/script', icon: FileText },
  { label: 'Notes', href: '/notes', icon: PencilLine },
  { label: 'AI Training', href: '/ai-training', icon: Headphones },
  { label: 'Support', href: '/support', icon: MessageSquare },
  { label: 'Referrals', href: '/referral', icon: Gift },
  { label: 'Settings', href: '/settings', icon: SlidersHorizontal },
  { label: 'Notifications', href: '/notifications', icon: Bell },
];

/** More tab: profile, the rest of the agent app, the admin app for admins, and log out. */
export default function More() {
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const signOut = useAuth((s) => s.signOut);
  const notifications = useNotifications();
  const [leaving, setLeaving] = useState(false);

  const name = displayName(user, profile);
  const verticals = profile?.onboarding?.verticals;
  const vertical = Array.isArray(verticals) ? verticals[0] : verticals;
  const unread = (notifications.data ?? []).filter((n) => !n.read).length;

  const openAdmin = () => {
    // The admin app takes over the whole screen, so it must not be opened while calls can still ring.
    if (useDialer.getState().callState !== 'offline') return toast.info('Go offline on the Calls tab first, then switch to the admin app.');
    useAppMode.getState().setMode('admin');
    router.replace('/admin');
  };

  const logOut = async () => {
    if (leaving) return;
    const state = useDialer.getState().callState;
    if (state === 'ringing' || state === 'active') return toast.error('You have a call in progress. Finish it before logging out.');
    if (state === 'wrapup') return toast.error('Log the outcome of your last call before logging out.');
    const live = state !== 'offline';
    const ok = await confirm('Log out?', live ? 'You are live right now. Logging out takes you offline and calls will stop ringing this phone.' : 'You will need to sign in again to take calls.', 'Log out', true);
    if (!ok) return;
    setLeaving(true);
    try {
      await endVoiceSessionForSignOut();
      await signOut();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not log out. Try again.'));
      setLeaving(false);
    }
  };

  return (
    <Screen gap={14} bottomInset={false}>
      <H1 title="More" />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Profile, ${name}`}
        onPress={() => router.push('/profile')}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 20, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, opacity: pressed ? 0.8 : 1 })}
      >
        <Avatar name={name} size={48} fg={colors.onGreen} bg={colors.green} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T size={18} weight="600" numberOfLines={1}>
            {name}
          </T>
          <T size={14} color={colors.sub} numberOfLines={1}>
            {[profile?.email || user?.email, vertical].filter(Boolean).join(' · ')}
          </T>
        </View>
        <Chevron />
      </Pressable>

      <Grid cols={2}>
        {ITEMS.map((item) => {
          const badge = item.href === '/notifications' ? unread : 0;
          return (
            <Pressable
              key={item.label}
              accessibilityRole="button"
              accessibilityLabel={badge ? `${item.label}, ${badge} unread` : item.label}
              onPress={() => router.push(item.href)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, height: 60, paddingHorizontal: 12, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, opacity: pressed ? 0.8 : 1 })}
            >
              <View>
                <item.icon size={20} color={colors.green} />
                {badge ? (
                  <View style={{ position: 'absolute', top: -7, right: -7, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.redButton, alignItems: 'center', justifyContent: 'center' }}>
                    <T size={11} weight="700" tabular>
                      {badge > 9 ? '9+' : badge}
                    </T>
                  </View>
                ) : null}
              </View>
              <T size={15} weight="600" numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>
                {item.label}
              </T>
            </Pressable>
          );
        })}
      </Grid>

      {isAdmin(profile) ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Switch to admin app"
          accessibilityHint="Opens the admin control center"
          onPress={openAdmin}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, height: 60, paddingHorizontal: 16, borderRadius: 16, backgroundColor: colors.track, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', opacity: pressed ? 0.8 : 1 })}
        >
          <ShieldCheck size={20} color={colors.text} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={16} weight="600" numberOfLines={1}>
              Admin control center
            </T>
            <T size={13} color={colors.sub} numberOfLines={1}>
              Switch to admin app
            </T>
          </View>
          <Chevron />
        </Pressable>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Log out"
        accessibilityState={{ busy: leaving, disabled: leaving }}
        disabled={leaving}
        onPress={logOut}
        style={({ pressed }) => ({ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 12, opacity: leaving ? 0.5 : pressed ? 0.7 : 1 })}
      >
        {leaving ? <ActivityIndicator color={colors.red} /> : <LogOut size={18} color={colors.red} />}
        <T size={16} weight="600" color={colors.red}>
          {leaving ? 'Logging out…' : 'Log out'}
        </T>
      </Pressable>
    </Screen>
  );
}
