import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, LogOut, MessageSquare, MessageSquarePlus } from 'lucide-react-native';
import { colors } from '@/theme';
import { Button, EmptyState, ErrorState, Grid, Loading, Screen, Segmented, Stat, T, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { isSupport, useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { endVoiceSessionForSignOut } from '@/services/voice/session';
import { getKpis, inboxKey, kpisKey, listConversations, type Box, type Conversation } from '@/features/admin/desk/api';
import { upsertConversation, useDeskSocket } from '@/features/admin/desk/live';
import { ConversationRow, needsReply } from '@/features/admin/desk/parts';
import { OutboundSheet } from '@/features/admin/desk/sheets';
import { SearchField, backToAdmin } from '@/features/admin/review/parts';

type Filter = 'inbox' | 'mine' | 'closed';

function IconButton({ icon: Icon, label, onPress, disabled }: { icon: typeof LogOut; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card2, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : pressed ? 0.7 : 1 })}>
      <Icon size={20} color={colors.text} />
    </Pressable>
  );
}

/** Support desk inbox. Works on its own for support staff, who cannot open the rest of the admin app. */
export default function SupportDesk() {
  const qc = useQueryClient();
  const myUid = useAuth((s) => s.user?.uid);
  const supportOnly = useAuth((s) => isSupport(s.profile));
  const [filter, setFilter] = useState<Filter>('inbox');
  const [search, setSearch] = useState('');
  const [composeOpen, setComposeOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [liveStaff, setLiveStaff] = useState<number | null>(null);

  const box: Box = filter === 'closed' ? 'closed' : 'inbox';
  // The 30 s poll is a safety net; the socket normally delivers changes first.
  const list = useQuery({ queryKey: inboxKey(box), queryFn: () => listConversations(box), refetchInterval: 30_000 });
  const kpis = useQuery({ queryKey: kpisKey, queryFn: getKpis, refetchInterval: 30_000 });

  useDeskSocket({
    onMessage: (conversation) => {
      upsertConversation(qc, conversation);
      void qc.invalidateQueries({ queryKey: kpisKey });
    },
    onConversation: (conversation) => {
      upsertConversation(qc, conversation);
      void qc.invalidateQueries({ queryKey: kpisKey });
    },
    onPresence: setLiveStaff,
    onConnect: () => void qc.invalidateQueries({ queryKey: ['desk'] }),
  });

  const rows = useMemo(() => list.data?.rows ?? [], [list.data]);
  const mineCount = useMemo(() => rows.filter((r) => r.assignedTo && r.assignedTo === myUid).length, [rows, myUid]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r: Conversation) => filter !== 'mine' || (r.assignedTo && r.assignedTo === myUid))
      .filter((r) => !q || [r.userName, r.userEmail, r.lastMessagePreview].some((v) => String(v ?? '').toLowerCase().includes(q)));
  }, [rows, filter, myUid, search]);

  const waiting = kpis.data?.waiting ?? (box === 'inbox' && list.data ? rows.filter(needsReply).length : null);
  const open = kpis.data?.open ?? null;
  const staffOnline = liveStaff ?? list.data?.staffOnline ?? null;
  const oldest = kpis.data?.oldestWaitLabel && kpis.data.oldestWaitLabel !== '—' ? kpis.data.oldestWaitLabel : waiting === 0 ? 'None' : null;

  const signOut = async () => {
    if (!(await confirm('Sign out?', 'You will stop receiving support messages on this device.', 'Sign out'))) return;
    setSigningOut(true);
    try {
      await endVoiceSessionForSignOut();
      await useAuth.getState().signOut();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not sign out. Try again.'));
      setSigningOut(false);
    }
  };

  const refresh = () => {
    void list.refetch();
    void kpis.refetch();
  };

  const filters = [
    { value: 'inbox' as const, label: 'Inbox' },
    { value: 'mine' as const, label: box === 'inbox' && mineCount ? `Mine (${mineCount})` : 'Mine' },
    { value: 'closed' as const, label: 'Closed' },
  ];

  return (
    <Screen gap={12} onRefresh={refresh} refreshing={list.isRefetching && !list.isLoading}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, marginTop: -4 }}>
        {supportOnly ? null : (
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={backToAdmin} hitSlop={6} style={{ width: 44, height: 44, marginLeft: -8, alignItems: 'center', justifyContent: 'center' }}>
            <ChevronLeft size={24} color={colors.text} />
          </Pressable>
        )}
        <T size={supportOnly ? 30 : 22} weight="600" numberOfLines={1} style={{ flex: 1 }} accessibilityRole="header">
          Support desk
        </T>
        <IconButton icon={MessageSquarePlus} label="Message a user" onPress={() => setComposeOpen(true)} />
        {supportOnly ? <IconButton icon={LogOut} label="Sign out" disabled={signingOut} onPress={signOut} /> : null}
      </View>

      <Grid cols={4} gap={6}>
        <Stat label="Waiting" value={waiting ?? '–'} color={waiting ? colors.yellow : colors.text} />
        <Stat label="Open" value={open ?? '–'} />
        <Stat label="Oldest" value={oldest ?? '–'} />
        <Stat label="Staff on" value={staffOnline ?? '–'} color={staffOnline ? colors.green : colors.text} />
      </Grid>

      <Segmented options={filters} value={filter} onChange={setFilter} />
      <SearchField value={search} onChange={setSearch} placeholder="Search name, email or message" />

      {list.isLoading ? (
        <Loading label="Loading conversations" />
      ) : list.isError ? (
        <ErrorState message={errorMessage(list.error)} onRetry={refresh} />
      ) : shown.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title={search.trim() ? 'No conversations match' : filter === 'closed' ? 'No closed conversations' : filter === 'mine' ? 'Nothing assigned to you' : 'Inbox is clear'}
          body={search.trim() ? 'Search looks at the name, email and last message.' : filter === 'mine' ? 'Open a conversation and tap “Assign to me” to keep it here.' : filter === 'closed' ? 'Conversations you close are kept here.' : 'New messages from agents show up here right away.'}
          action={search.trim() ? <Button text="Clear search" kind="soft" height={44} onPress={() => setSearch('')} /> : undefined}
        />
      ) : (
        <View>
          {shown.map((c, i) => (
            <ConversationRow key={c.id} c={c} myUid={myUid} last={i === shown.length - 1} onPress={() => router.push(`/admin/support/${encodeURIComponent(c.id)}`)} />
          ))}
        </View>
      )}

      <T size={13} color={colors.sub} center style={{ marginTop: 4 }}>
        Shared inbox. Admin and support can both reply live.
      </T>

      <OutboundSheet
        visible={composeOpen}
        onClose={() => setComposeOpen(false)}
        onStarted={(conversationId) => {
          setComposeOpen(false);
          void qc.invalidateQueries({ queryKey: ['desk'] });
          router.push(`/admin/support/${encodeURIComponent(conversationId)}`);
        }}
      />
    </Screen>
  );
}
