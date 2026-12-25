import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Megaphone, Send, Wrench } from 'lucide-react-native';
import { colors } from '@/theme';
import { Bubble, Button, EmptyState, ErrorState, Field, ListRow, Loading, Screen, Segmented, T, TopBar, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { titleCase } from '@/lib/format';
import { toast } from '@/store/toast';
import { broadcastsKey, listBroadcasts, maintenanceKey, sendBroadcast, sendTargeted, type Broadcast, type LiteUser, type Priority } from '@/features/admin/review/api';
import { MaintenanceCard } from '@/features/admin/review/MaintenanceCard';
import { BODY_MAX, BroadcastSheet, PRIORITIES, TITLE_MAX, TimeChips, UserPickerSheet, broadcastSentAt, broadcastStatus, isoIn, type TimeChoice } from '@/features/admin/review/notifyParts';
import { MiniLabel, backToAdmin } from '@/features/admin/review/parts';

const AUDIENCES = [
  { value: 'all', label: 'All users' },
  { value: 'selected', label: 'Selected users' },
] as const;
type Audience = (typeof AUDIENCES)[number]['value'];

const EXPIRY: TimeChoice[] = [
  { value: 'never', label: 'Never', minutes: null },
  { value: '60', label: '1 hour', minutes: 60 },
  { value: '1440', label: '1 day', minutes: 1440 },
  { value: '10080', label: '1 week', minutes: 10080 },
];

/** "Mon" within the last week, otherwise "Mar 4". */
function shortDay(value: unknown) {
  const d = value ? new Date(value as string) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const days = (Date.now() - d.getTime()) / 86_400_000;
  if (days < 1 && d.getDate() === new Date().getDate()) return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return days < 7 ? d.toLocaleDateString('en-US', { weekday: 'short' }) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function historyMeta(row: Broadcast) {
  const status = broadcastStatus(row);
  return [status === 'active' ? null : titleCase(status), row.type === 'maintenance' ? 'Maintenance' : 'Broadcast', titleCase(row.priority || 'normal'), row.recipientCount != null ? `${row.recipientCount} recipient${row.recipientCount === 1 ? '' : 's'}` : null]
    .filter(Boolean)
    .join(' · ');
}

/** Notifications: send a broadcast or targeted notification, run the maintenance banner, manage what was sent. */
export default function AdminNotify() {
  const qc = useQueryClient();
  const history = useQuery({ queryKey: broadcastsKey, queryFn: listBroadcasts });
  const [audience, setAudience] = useState<Audience>('all');
  const [recipients, setRecipients] = useState<LiteUser[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [priority, setPriority] = useState<Priority>('normal');
  const [expiry, setExpiry] = useState('never');
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const rows = useMemo(
    () => [...(history.data ?? [])].sort((a, b) => new Date((broadcastSentAt(b) as string) || 0).getTime() - new Date((broadcastSentAt(a) as string) || 0).getTime()),
    [history.data],
  );
  const opened = rows.find((r) => r.id === openId) ?? null;

  const titleError = title.trim() ? null : 'Enter a title.';
  const bodyError = body.trim() ? null : 'Enter a message.';
  const audienceError = audience === 'selected' && recipients.length === 0 ? 'Choose at least one user.' : null;

  const onSend = async () => {
    setTried(true);
    if (titleError || bodyError || audienceError) return;
    const targeted = audience === 'selected';
    const ok = targeted
      ? await confirm(`Send to ${recipients.length} user${recipients.length === 1 ? '' : 's'}?`, `“${title.trim()}” appears in their notifications right away.`, 'Send')
      : await confirm('Send to all users?', `“${title.trim()}” appears in every user's notifications right away.`, 'Send broadcast');
    if (!ok) return;
    setSending(true);
    try {
      const draft = { title: title.trim(), body: body.trim(), priority, expiresAt: isoIn(EXPIRY, expiry) };
      const out = targeted ? await sendTargeted({ ...draft, userIds: recipients.map((u) => u.id) }) : await sendBroadcast(draft);
      toast.success(`${targeted ? 'Sent' : 'Broadcast sent'} to ${out?.recipientCount ?? 0} user${out?.recipientCount === 1 ? '' : 's'}.`);
      setTitle('');
      setBody('');
      setExpiry('never');
      setRecipients([]);
      setTried(false);
      await qc.invalidateQueries({ queryKey: broadcastsKey });
    } catch (err) {
      toast.error(errorMessage(err, 'Could not send the notification.'));
    } finally {
      setSending(false);
    }
  };

  const refresh = () => {
    void history.refetch();
    void qc.invalidateQueries({ queryKey: maintenanceKey });
  };

  const recipientNames = recipients.slice(0, 3).map((u) => u.name || u.email || u.id).join(', ');

  return (
    <Screen gap={12} onRefresh={refresh} refreshing={history.isRefetching && !history.isLoading}>
      <TopBar title="Notifications" onBack={backToAdmin} />

      <View style={{ backgroundColor: colors.card, borderRadius: 20, padding: 16, gap: 12 }}>
        <MiniLabel>{audience === 'all' ? 'Broadcast to all users' : 'Send to selected users'}</MiniLabel>
        <Segmented options={AUDIENCES} value={audience} onChange={setAudience} />
        {audience === 'selected' ? (
          <View style={{ gap: 6 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Choose users"
              disabled={sending}
              onPress={() => setPickerOpen(true)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: tried && audienceError ? colors.red : colors.lineStrong, opacity: pressed ? 0.7 : 1 })}
            >
              <T size={16} style={{ flex: 1 }} numberOfLines={1} color={recipients.length ? colors.text : colors.sub}>
                {recipients.length ? `${recipientNames}${recipients.length > 3 ? ` +${recipients.length - 3} more` : ''}` : 'Choose users'}
              </T>
              <ChevronRight size={20} color={colors.label} />
            </Pressable>
            {tried && audienceError ? (
              <T size={13} color={colors.red}>
                {audienceError}
              </T>
            ) : null}
          </View>
        ) : null}
        <Field label="Title" placeholder="Notification title" value={title} onChangeText={setTitle} maxLength={TITLE_MAX} editable={!sending} error={tried ? titleError : null} />
        <Field label="Message" placeholder="Dialer offline 11:00 PM – 11:30 PM EST." value={body} onChangeText={setBody} maxLength={BODY_MAX} multiline editable={!sending} error={tried ? bodyError : null} style={{ minHeight: 76, backgroundColor: colors.bg }} />
        <View style={{ gap: 6 }}>
          <T size={14} weight="500" color={colors.textDim}>
            Priority
          </T>
          <Segmented options={PRIORITIES} value={priority} onChange={setPriority} />
        </View>
        <TimeChips label="Expires" options={EXPIRY} value={expiry} onChange={setExpiry} disabled={sending} />
        <Button text={audience === 'all' ? 'Send broadcast' : 'Send notification'} height={52} icon={<Send size={18} color={colors.onGreen} />} loading={sending} onPress={onSend} />
      </View>

      <MaintenanceCard />

      <View style={{ gap: 2 }}>
        <MiniLabel>Notification history</MiniLabel>
        {history.isLoading ? (
          <Loading label="Loading history" />
        ) : history.isError ? (
          <ErrorState message={errorMessage(history.error)} onRetry={() => history.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState icon={Megaphone} title="Nothing sent yet" body="Broadcasts and maintenance notices you send are listed here." />
        ) : (
          rows.map((row, i) => (
            <ListRow
              key={row.id}
              lead={<Bubble icon={row.type === 'maintenance' ? Wrench : Megaphone} tone={broadcastStatus(row) === 'active' ? 'neutral' : 'red'} />}
              title={row.title || 'Untitled'}
              meta={historyMeta(row)}
              trail={
                <T size={13} color={colors.sub} tabular>
                  {shortDay(broadcastSentAt(row))}
                </T>
              }
              last={i === rows.length - 1}
              onPress={() => {
                setOpenId(row.id);
                setSheetOpen(true);
              }}
            />
          ))
        )}
      </View>

      <UserPickerSheet
        visible={pickerOpen}
        selected={recipients.map((u) => u.id)}
        onClose={() => setPickerOpen(false)}
        onDone={(_ids, users) => {
          setRecipients(users);
          setPickerOpen(false);
        }}
      />
      <BroadcastSheet row={opened} visible={sheetOpen && opened !== null} onClose={() => setSheetOpen(false)} onChanged={() => void qc.invalidateQueries({ queryKey: broadcastsKey })} />
    </Screen>
  );
}
