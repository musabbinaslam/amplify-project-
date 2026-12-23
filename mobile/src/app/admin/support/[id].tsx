import { useMemo, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, Info } from 'lucide-react-native';
import { colors } from '@/theme';
import { Avatar, Button, ErrorState, Loading, Pill, T, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/store/auth';
import { customerName, type Conversation, type Message } from '@/features/admin/desk/api';
import { Composer } from '@/features/admin/desk/Composer';
import { MessageBubble, dayLabel } from '@/features/admin/desk/parts';
import { CustomerSheet } from '@/features/admin/desk/sheets';
import { useThread } from '@/features/admin/desk/useThread';
import { useRecordingPlayer } from '@/features/admin/review/useRecordingPlayer';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/admin/support'));

function statusPill(c: Conversation) {
  if (c.status === 'closed') return <Pill text="Closed" tone="neutral" />;
  if (c.status === 'waiting' || c.lastSenderRole === 'user') return <Pill text="Needs reply" tone="yellow" dot />;
  return <Pill text="Open" tone="green" />;
}

type Item = { key: string; day?: string; message?: Message };

/** One support conversation: read, reply with attachments, assign and close. */
export default function SupportConversation() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = String(Array.isArray(params.id) ? params.id[0] : params.id ?? '');
  const insets = useSafeAreaInsets();
  const myUid = useAuth((s) => s.user?.uid);
  const { query, thread, loadEarlier, loadingEarlier, send, claim, close, busy, customerTyping, setTyping } = useThread(id);
  const player = useRecordingPlayer();
  const [infoOpen, setInfoOpen] = useState(false);
  const listRef = useRef<FlatList<Item>>(null);
  // Follow new messages unless the reader has scrolled up into the history.
  const stick = useRef(true);

  const conversation = thread?.conversation;
  const items = useMemo(() => {
    const out: Item[] = [];
    let lastDay = '';
    (thread?.messages ?? []).forEach((m) => {
      const day = dayLabel(m.createdAt);
      if (day && day !== lastDay) {
        out.push({ key: `day-${day}-${m.id}`, day });
        lastDay = day;
      }
      out.push({ key: m.id, message: m });
    });
    return out;
  }, [thread?.messages]);

  const closed = conversation?.status === 'closed';
  const mine = Boolean(conversation?.assignedTo && conversation.assignedTo === myUid);
  const name = customerName(conversation);

  const onClose = async () => {
    if (!(await confirm('Close this conversation?', `${name} can still write back, which opens it again.`, 'Close conversation'))) return;
    if (await close()) goBack();
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : 'padding'} style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 12, paddingBottom: 8, gap: 8, borderBottomWidth: 1, borderBottomColor: colors.lineSoft }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back to inbox" onPress={goBack} hitSlop={6} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <ChevronLeft size={24} color={colors.text} />
          </Pressable>
          <Avatar name={name} size={36} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={17} weight="600" numberOfLines={1} accessibilityRole="header">
              {conversation ? name : 'Conversation'}
            </T>
            {customerTyping || (conversation?.userEmail && conversation.userName) ? (
              <T size={13} color={customerTyping ? colors.green : colors.sub} numberOfLines={1}>
                {customerTyping ? 'Typing…' : conversation?.userEmail}
              </T>
            ) : null}
          </View>
          {conversation ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Customer details" onPress={() => setInfoOpen(true)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Info size={22} color={colors.text} />
            </Pressable>
          ) : null}
        </View>

        {conversation ? (
          <View style={{ gap: 8, paddingHorizontal: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {statusPill(conversation)}
              <T size={13} color={colors.sub} numberOfLines={1} style={{ flex: 1 }}>
                {mine ? 'Assigned to you' : conversation.assignedName ? `Assigned to ${conversation.assignedName}` : 'Unassigned'}
              </T>
            </View>
            {!closed ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {!mine ? <Button text="Assign to me" kind="soft" height={44} loading={busy === 'claim'} disabled={busy !== null} onPress={claim} style={{ flex: 1 }} /> : null}
                <Button text="Close" kind="ghost" height={44} loading={busy === 'close'} disabled={busy !== null} onPress={onClose} style={{ flex: 1 }} />
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      {query.isLoading ? (
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <Loading label="Loading messages" />
        </View>
      ) : query.isError || !thread ? (
        <View style={{ flex: 1, justifyContent: 'center', padding: 20 }}>
          <ErrorState message={query.error ? errorMessage(query.error) : 'Conversation not found.'} onRetry={() => query.refetch()} />
        </View>
      ) : (
        <>
          <FlatList
            ref={listRef}
            data={items}
            keyExtractor={(item) => item.key}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 14, gap: 10, flexGrow: 1, justifyContent: items.length ? 'flex-end' : 'center' }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            maintainVisibleContentPosition={{ minIndexForVisible: 1 }}
            scrollEventThrottle={64}
            onScroll={({ nativeEvent: e }) => {
              stick.current = e.contentSize.height - e.layoutMeasurement.height - e.contentOffset.y < 120;
            }}
            onContentSizeChange={() => {
              if (stick.current) listRef.current?.scrollToEnd({ animated: false });
            }}
            onLayout={() => {
              if (stick.current) listRef.current?.scrollToEnd({ animated: false });
            }}
            ListHeaderComponent={
              thread.nextCursor ? (
                <Button text="Load earlier messages" kind="ghost" height={44} loading={loadingEarlier} onPress={loadEarlier} style={{ alignSelf: 'center', paddingHorizontal: 16 }} />
              ) : items.length ? (
                <T size={12} color={colors.label} center>
                  Start of the conversation
                </T>
              ) : undefined
            }
            ListEmptyComponent={
              <T size={15} color={colors.sub} center>
                No messages yet. Say hello to {name}.
              </T>
            }
            renderItem={({ item }) =>
              item.message ? (
                <MessageBubble m={item.message} myUid={myUid} player={player} />
              ) : (
                <T size={12} weight="500" color={colors.label} center upper style={{ marginTop: 6 }}>
                  {item.day ?? ''}
                </T>
              )
            }
          />
          {closed ? (
            <T size={13} color={colors.sub} center style={{ paddingHorizontal: 20, paddingBottom: 6 }}>
              This conversation is closed. Sending a reply opens it again.
            </T>
          ) : null}
          <Composer
            conversationId={id}
            onTyping={setTyping}
            placeholder={closed ? 'Reply to reopen…' : 'Type your reply…'}
            onSend={(text, attachments) => {
              stick.current = true;
              return send(text, attachments);
            }}
          />
        </>
      )}

      <CustomerSheet conversationId={id} visible={infoOpen} onClose={() => setInfoOpen(false)} />
    </KeyboardAvoidingView>
  );
}
