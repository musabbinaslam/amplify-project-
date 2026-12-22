import { useState, type ComponentType } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Bell,
  BookOpenCheck,
  Building2,
  CircleDollarSign,
  ExternalLink,
  FileSpreadsheet,
  Flag,
  GraduationCap,
  Headphones,
  LogOut,
  Mail,
  Megaphone,
  PhoneForwarded,
  Search,
  TrendingDown,
  Users,
  UsersRound,
} from 'lucide-react-native';
import { colors } from '@/theme';
import { Button, Grid, Label, Screen, T, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { WEB_URL } from '@/lib/config';
import { endVoiceSessionForSignOut } from '@/services/voice/session';
import { useAppMode } from '@/store/appMode';
import { displayName, useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { CONTEST_COUNT_CAP, usePendingCount, useRefetchOnFocus } from '@/features/admin/core/api';
import { useManualRefresh } from '@/features/admin/core/hooks';
import { AdminTag, PageTitle } from '@/features/admin/core/parts';

type IconType = ComponentType<{ size?: number; color?: string }>;

/** Admin tools that only exist on the website. */
const WEB_ONLY: { label: string; icon: IconType }[] = [
  { label: 'Manager Teams', icon: UsersRound },
  { label: 'Data Export', icon: FileSpreadsheet },
  { label: 'Email Campaigns', icon: Mail },
  { label: 'AI Training', icon: GraduationCap },
  { label: 'Compliance Rules', icon: BookOpenCheck },
];

/** Every admin module, with a count where something is waiting for a decision. */
export default function AdminMore() {
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const signOut = useAuth((s) => s.signOut);
  const [leaving, setLeaving] = useState(false);

  const contests = usePendingCount('contests');
  const suspicious = usePendingCount('suspicious');
  const aiFlags = usePendingCount('ai-flags');
  const agencies = usePendingCount('agencies');
  const support = usePendingCount('support');
  const counters = [contests, suspicious, aiFlags, agencies, support];
  const { refreshing, onRefresh } = useManualRefresh(...counters.map((c) => c.refetch));
  useRefetchOnFocus(() => counters.forEach((c) => void c.refetch()));

  const modules: { label: string; icon: IconType; to: string; badge?: number; cap?: number; badgeHint?: string }[] = [
    { label: 'Live Operations', icon: Activity, to: '/admin/live' },
    { label: 'Call Trace', icon: Search, to: '/admin/call-trace' },
    { label: 'Analytics', icon: BarChart3, to: '/admin/analytics' },
    { label: 'Agents', icon: Users, to: '/admin/agents' },
    { label: 'Charge Contests', icon: CircleDollarSign, to: '/admin/contests', badge: contests.data, cap: CONTEST_COUNT_CAP, badgeHint: 'pending' },
    { label: 'Suspicious Drops', icon: TrendingDown, to: '/admin/suspicious', badge: suspicious.data, badgeHint: 'agents listed' },
    { label: 'AI Flags', icon: Flag, to: '/admin/ai-flags', badge: aiFlags.data, badgeHint: 'to review' },
    { label: 'Campaigns', icon: Megaphone, to: '/admin/campaigns' },
    { label: 'Agencies', icon: Building2, to: '/admin/agencies', badge: agencies.data, badgeHint: 'applications pending' },
    { label: 'Phone Routing', icon: PhoneForwarded, to: '/admin/routing' },
    { label: 'Notifications', icon: Bell, to: '/admin/notify' },
    { label: 'Support Desk', icon: Headphones, to: '/admin/support', badge: support.data, badgeHint: 'waiting' },
  ];

  const toAgentApp = () => {
    useAppMode.getState().setMode('agent');
    router.replace('/');
  };

  const onSignOut = async () => {
    if (!(await confirm('Sign out?', 'If you are live, you will be taken offline first.', 'Sign out', true))) return;
    setLeaving(true);
    try {
      await endVoiceSessionForSignOut();
      await signOut();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not sign out. Try again.'));
      setLeaving(false);
    }
  };

  return (
    <Screen bottomInset={false} gap={12} onRefresh={onRefresh} refreshing={refreshing}>
      <PageTitle title="All modules" right={<AdminTag />} />

      <Grid cols={2} gap={6}>
        {modules.map((m) => (
          <ModuleTile key={m.label} {...m} onPress={() => router.push(m.to as never)} />
        ))}
      </Grid>

      <View style={{ gap: 8, marginTop: 4 }}>
        <Label>Website only</Label>
        <Grid cols={2} gap={6}>
          {WEB_ONLY.map((m) => (
            <View key={m.label} accessible accessibilityLabel={`${m.label}, available on the website only`} style={{ height: 56, paddingHorizontal: 10, borderRadius: 14, backgroundColor: colors.card, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <m.icon size={18} color={colors.sub} />
              <T size={13} weight="600" lh={1.2} color={colors.sub} numberOfLines={2} style={{ flex: 1 }}>
                {m.label}
              </T>
              <T size={12} weight="500" color={colors.sub}>
                Web
              </T>
            </View>
          ))}
        </Grid>
        <T size={14} color={colors.sub} lh={1.4}>
          These tools need a larger screen. Open them at callsflow.io on a computer.
        </T>
        <Button text="Open the website" kind="soft" height={48} icon={<ExternalLink size={18} color={colors.text} />} onPress={() => Linking.openURL(WEB_URL).catch(() => toast.error('Could not open the website.'))} />
      </View>

      <View style={{ gap: 4, marginTop: 4 }}>
        <Pressable accessibilityRole="button" onPress={toAgentApp} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 12, opacity: pressed ? 0.7 : 1 })}>
          <ArrowLeftRight size={18} color={colors.green} />
          <T size={16} weight="600" color={colors.green}>
            Switch to agent app
          </T>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: leaving, busy: leaving }} disabled={leaving} onPress={onSignOut} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 12, opacity: leaving ? 0.5 : pressed ? 0.7 : 1 })}>
          <LogOut size={18} color={colors.red} />
          <T size={16} weight="600" color={colors.red}>
            {leaving ? 'Signing out…' : 'Sign out'}
          </T>
        </Pressable>
        <T size={13} color={colors.sub} style={{ paddingHorizontal: 12 }}>
          Signed in as {displayName(user, profile)}
          {user?.email ? ` · ${user.email}` : ''}
        </T>
      </View>
    </Screen>
  );
}

type TileProps = { label: string; icon: IconType; badge?: number; cap?: number; badgeHint?: string; onPress: () => void };

function ModuleTile({ label, icon: Icon, badge, cap, badgeHint, onPress }: TileProps) {
  const text = badge ? (cap && badge >= cap ? `${cap}+` : String(badge)) : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text ? `${label}, ${text} ${badgeHint ?? 'pending'}` : label}
      onPress={onPress}
      style={({ pressed }) => ({ height: 56, paddingHorizontal: 10, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', gap: 8, opacity: pressed ? 0.7 : 1 })}
    >
      <Icon size={18} color={colors.text} />
      <T size={14} weight="600" lh={1.2} numberOfLines={2} style={{ flex: 1 }}>
        {label}
      </T>
      {text ? (
        <View style={{ minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, backgroundColor: colors.yellow, alignItems: 'center', justifyContent: 'center' }}>
          <T size={13} weight="700" color={colors.onGreen} tabular>
            {text}
          </T>
        </View>
      ) : null}
    </Pressable>
  );
}
