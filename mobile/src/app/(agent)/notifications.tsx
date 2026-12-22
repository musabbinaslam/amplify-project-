import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { BellOff } from 'lucide-react-native';
import { colors } from '@/theme';
import { Bubble, Button, EmptyState, ErrorState, Loading, Screen, Sheet, T, TopBar } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { toast } from '@/store/toast';
import { useNotifications } from '@/features/shared/queries';
import { markAllRead, markRead, notificationLook, notificationTarget, sentAt, shortAgo, type NotificationRow } from '@/features/more/notifications';

/** Bell inbox: announcements, contest results and account messages, newest first. */
export default function Notifications() {
  const query = useNotifications();
  const rows = (query.data ?? []) as NotificationRow[];
  const unread = rows.filter((row) => !row.read).length;
  const [marking, setMarking] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [reading, setReading] = useState<NotificationRow | null>(null);

  const refresh = async () => {
    setPulling(true);
    await query.refetch();
    setPulling(false);
  };

  const readAll = async () => {
    if (marking || !unread) return;
    setMarking(true);
    try {
      await markAllRead();
    } catch (err) {
      toast.error(errorMessage(err, 'Notifications could not be marked as read. Try again.'));
    } finally {
      setMarking(false);
    }
  };

  const open = (row: NotificationRow) => {
    if (!row.read) markRead(row.id).catch((err) => toast.error(errorMessage(err, 'That notification could not be marked as read.')));
    const target = notificationTarget(row);
    if (target) router.push(target);
    else setReading(row);
  };

  return (
    <>
      <Screen gap={12} onRefresh={refresh} refreshing={pulling}>
        <TopBar
          title="Notifications"
          right={
            rows.length ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Mark all read"
                accessibilityState={{ disabled: !unread || marking, busy: marking }}
                disabled={!unread || marking}
                onPress={readAll}
                style={{ height: 44, paddingHorizontal: 4, justifyContent: 'center', opacity: !unread || marking ? 0.4 : 1 }}
              >
                <T size={15} weight="600" color={colors.green}>
                  Mark all read
                </T>
              </Pressable>
            ) : null
          }
        />

        {query.isPending ? (
          <Loading label="Loading notifications" />
        ) : query.isError && !query.data ? (
          <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState icon={BellOff} title="No notifications yet" body="Announcements, contest results and account updates will show up here." />
        ) : (
          <View>
            {rows.map((row, i) => {
              const look = notificationLook(row);
              const stamp = shortAgo(sentAt(row));
              return (
                <Pressable
                  key={row.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${row.read ? '' : 'Unread. '}${row.title || 'Notification'}. ${row.body ?? ''} ${stamp}`}
                  onPress={() => open(row)}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72, borderBottomWidth: i === rows.length - 1 ? 0 : 1, borderBottomColor: colors.lineSoft, opacity: pressed ? 0.7 : 1 })}
                >
                  <Bubble icon={look.icon} tone={look.tone} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <T size={16} weight="600" numberOfLines={1}>
                      {row.title || 'Notification'}
                    </T>
                    {row.body ? (
                      <T size={14} color={colors.sub} numberOfLines={1}>
                        {row.body}
                      </T>
                    ) : null}
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <T size={13} color={colors.sub} tabular>
                      {stamp}
                    </T>
                    {row.read ? null : <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.green }} />}
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </Screen>

      <Sheet visible={!!reading} onClose={() => setReading(null)} title={reading?.title || 'Notification'} footer={<Button text="Done" kind="soft" height={52} onPress={() => setReading(null)} />}>
        {reading?.body ? (
          <T size={16} color={colors.textDim} lh={1.45}>
            {reading.body}
          </T>
        ) : null}
        <T size={13} color={colors.sub}>
          {reading ? dateTime(sentAt(reading)) : ''}
        </T>
      </Sheet>
    </>
  );
}
