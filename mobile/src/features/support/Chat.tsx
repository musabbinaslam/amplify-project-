import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';
import { ArrowUp, FileText, Headset, ImageIcon, Paperclip, X } from 'lucide-react-native';
import { useQuery } from '@tanstack/react-query';
import { colors, fontFor } from '@/theme';
import { Bubble, Button, ErrorState, ListRow, Loading, Screen, Sheet, T } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { deviceTimeZone } from '@/lib/format';
import { acquireSupportSocket, releaseSupportSocket, type SupportSocket } from '@/services/supportSocket';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { KeyboardFrame } from '@/features/profile/kit';
import { loadEarlier, loadThread, markRead, sendMessage, uploadMedia, type Conversation, type Media, type Message } from './api';
import { checkFiles, pickDocuments, pickImages, UPLOAD_LIMITS, type PickedFile } from './files';
import { MessageBubble } from './MessageBubble';

const POLL_MS = 15_000;

const byTime = (a: Message, b: Message) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();

/** Adds messages that are not in the list yet, keeping local unsent ones at the end. */
function merge(current: Message[], incoming: Message[]) {
  const known = new Set(current.map((m) => m.id));
  const fresh = incoming.filter((m) => !known.has(m.id));
  if (fresh.length === 0) return current;
  const sent = [...current.filter((m) => !m.pending), ...fresh].sort(byTime);
  return [...sent, ...current.filter((m) => m.pending)];
}

/** Live chat with the support desk: one thread per agent, updates over the support socket. */
export function Chat({ header }: { header: ReactNode }) {
  const uid = useAuth((s) => s.user?.uid) ?? '';
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [sending, setSending] = useState(false);
  const [picker, setPicker] = useState(false);
  const [staffOnline, setStaffOnline] = useState<boolean | null>(null);
  const [staffTyping, setStaffTyping] = useState(false);

  const scroller = useRef<ScrollViewInstance>(null);
  const stick = useRef(true); // follow new messages while the user is at the bottom
  const socket = useRef<SupportSocket | null>(null);
  const conversationId = conversation?.id ?? null;
  const typingSent = useRef(0);
  const typingOff = useRef<ReturnType<typeof setTimeout> | null>(null);
  const staffTypingOff = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Local files for attachments sent from this phone, so they show without downloading. */
  const [localUris, setLocalUris] = useState<Record<string, string>>({});

  const read = useCallback((id: string) => {
    markRead(id)
      .then((out) => setConversation((c) => (c ? { ...c, ...out.conversation } : out.conversation)))
      .catch(() => {}); // unread state is corrected by the next refresh
  }, []);

  const loaded = useRef(false);
  // The query only fetches; messages live in state so socket updates and unsent messages can be merged in.
  const thread = useQuery({
    queryKey: ['support-thread'],
    gcTime: 0,
    refetchInterval: POLL_MS, // safety net for a dropped socket; the thread is one small request
    queryFn: async () => {
      const out = await loadThread();
      setConversation(out.conversation);
      setMessages((current) => merge(current, out.messages));
      if (!loaded.current) {
        loaded.current = true;
        setCursor(out.nextCursor);
      }
      if (out.conversation.unreadForUser > 0) read(out.conversation.id);
      return out.conversation.id;
    },
  });
  const phase = thread.isLoading ? 'loading' : thread.isError && !conversation ? 'error' : 'ready';

  useEffect(() => {
    if (!conversationId) return;
    const s = acquireSupportSocket();
    socket.current = s;
    const join = () => s.emit('support:join', { conversationId, timeZone: deviceTimeZone() });
    const onMessage = (payload: { conversation?: Conversation; message?: Message }) => {
      const message = payload?.message;
      if (!message || message.conversationId !== conversationId) return;
      setMessages((current) => merge(current, [message]));
      if (payload.conversation) setConversation(payload.conversation);
      if (message.senderRole !== 'user') {
        setStaffTyping(false);
        read(conversationId);
      }
    };
    const onRead = (payload: { conversation?: Conversation }) => {
      if (payload?.conversation?.id === conversationId) setConversation(payload.conversation);
    };
    const onTyping = (payload: { conversationId?: string; uid?: string; typing?: boolean }) => {
      if (payload?.conversationId !== conversationId || payload.uid === uid) return;
      setStaffTyping(!!payload.typing);
      if (staffTypingOff.current) clearTimeout(staffTypingOff.current);
      if (payload.typing) staffTypingOff.current = setTimeout(() => setStaffTyping(false), 3000);
    };
    const onPresence = (payload: { online?: boolean }) => setStaffOnline(!!payload?.online);
    s.on('connect', join);
    s.on('support:message:new', onMessage);
    s.on('support:read', onRead);
    s.on('support:typing', onTyping);
    s.on('support:presence', onPresence);
    join();
    return () => {
      s.emit('support:leave', { conversationId });
      s.off('connect', join);
      s.off('support:message:new', onMessage);
      s.off('support:read', onRead);
      s.off('support:typing', onTyping);
      s.off('support:presence', onPresence);
      if (staffTypingOff.current) clearTimeout(staffTypingOff.current);
      if (typingOff.current) clearTimeout(typingOff.current);
      socket.current = null;
      releaseSupportSocket();
    };
  }, [conversationId, uid, read]);

  const typing = (next: string) => {
    setText(next);
    if (!conversationId || !socket.current) return;
    const now = Date.now();
    if (now - typingSent.current > 2000) {
      typingSent.current = now;
      socket.current.emit('support:typing', { conversationId, typing: true });
    }
    if (typingOff.current) clearTimeout(typingOff.current);
    typingOff.current = setTimeout(() => {
      typingSent.current = 0;
      socket.current?.emit('support:typing', { conversationId, typing: false });
    }, 2500);
  };

  const add = async (kind: 'image' | 'file') => {
    setPicker(false);
    try {
      const picked = kind === 'image' ? await pickImages(true) : await pickDocuments(undefined, true);
      if (picked.length === 0) return;
      const next = [...files, ...picked];
      const problem = checkFiles(next);
      if (problem) return toast.error(problem);
      setFiles(next);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not open your files. Check the app permissions and try again.'));
    }
  };

  const send = async () => {
    const body = text.trim();
    if (!conversationId || sending || (!body && files.length === 0)) return;
    const queued = files;
    const tempId = `temp-${Date.now()}`;
    const temp: Message = {
      id: tempId,
      senderId: uid,
      senderRole: 'user',
      senderName: '',
      text: body,
      createdAt: new Date().toISOString(),
      attachments: queued.map((f, i) => ({ id: `${tempId}-${i}`, name: f.name, mimeType: f.mimeType, size: f.size ?? 0, kind: f.mimeType.startsWith('image/') ? 'image' : 'file', url: '' })),
      conversationId,
      pending: true,
    };
    setLocalUris((map) => ({ ...map, ...Object.fromEntries(queued.map((f, i) => [`${tempId}-${i}`, f.uri])) }));
    stick.current = true;
    setMessages((current) => [...current, temp]);
    setText('');
    setFiles([]);
    setSending(true);
    if (typingOff.current) clearTimeout(typingOff.current);
    socket.current?.emit('support:typing', { conversationId, typing: false });
    try {
      const media: Media[] = [];
      for (const file of queued) {
        const uploaded = await uploadMedia(conversationId, file);
        setLocalUris((map) => ({ ...map, [uploaded.id]: file.uri }));
        media.push(uploaded);
      }
      const out = await sendMessage(conversationId, body, media);
      // The socket may have delivered the same message already.
      setMessages((current) => merge(current.filter((m) => m.id !== tempId), [out.message]));
      setConversation((c) => (c ? { ...c, ...out.conversation } : out.conversation));
    } catch (err) {
      setMessages((current) => current.filter((m) => m.id !== tempId));
      setText((now) => now || body);
      setFiles((now) => (now.length ? now : queued));
      toast.error(errorMessage(err, 'Message not sent. Check your connection and try again.'));
    } finally {
      setSending(false);
    }
  };

  const earlier = async () => {
    if (!conversationId || !cursor || loadingEarlier) return;
    setLoadingEarlier(true);
    stick.current = false;
    try {
      const page = await loadEarlier(conversationId, cursor);
      setMessages((current) => merge(current, page.messages));
      setCursor(page.nextCursor);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not load earlier messages.'));
    } finally {
      setLoadingEarlier(false);
    }
  };

  const canSend = phase === 'ready' && !sending && (text.trim().length > 0 || files.length > 0);
  const status = staffOnline === null ? 'Live thread' : staffOnline ? 'Live thread · Online' : 'Live thread · Away';

  const composer = (
    <View style={{ gap: 8 }}>
      {files.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {files.map((file, i) => (
            <View key={`${file.uri}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingLeft: 12, borderRadius: 12, backgroundColor: colors.card2, maxWidth: '100%' }}>
              {file.mimeType.startsWith('image/') ? <ImageIcon size={16} color={colors.sub} /> : <FileText size={16} color={colors.sub} />}
              <T size={14} numberOfLines={1} style={{ flexShrink: 1, maxWidth: 180 }}>
                {file.name}
              </T>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${file.name}`} onPress={() => setFiles((list) => list.filter((_, j) => j !== i))} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <X size={16} color={colors.sub} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Attach a photo or file"
          disabled={phase !== 'ready' || sending || files.length >= UPLOAD_LIMITS.maxFiles}
          onPress={() => setPicker(true)}
          style={({ pressed }) => ({ width: 44, height: 48, alignItems: 'center', justifyContent: 'center', opacity: phase !== 'ready' || sending || files.length >= UPLOAD_LIMITS.maxFiles ? 0.4 : pressed ? 0.7 : 1 })}
        >
          <Paperclip size={22} color={colors.text} />
        </Pressable>
        <TextInput
          accessibilityLabel="Message"
          value={text}
          onChangeText={typing}
          placeholder="Type your message..."
          placeholderTextColor="#6f6c6c"
          selectionColor={colors.green}
          multiline
          maxLength={4000}
          editable={phase === 'ready'}
          style={{ flex: 1, minHeight: 48, maxHeight: 120, paddingHorizontal: 18, paddingTop: 13, paddingBottom: 13, borderRadius: 24, backgroundColor: colors.card, fontSize: 16, fontFamily: fontFor('400'), color: colors.text }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send message"
          accessibilityState={{ disabled: !canSend }}
          disabled={!canSend}
          onPress={send}
          style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center', opacity: !canSend ? 0.4 : pressed ? 0.8 : 1 })}
        >
          <ArrowUp size={22} color={colors.onGreen} strokeWidth={2.6} />
        </Pressable>
      </View>
    </View>
  );

  return (
    <KeyboardFrame>
      <Screen scroll={false} gap={12} footer={composer} contentStyle={{ paddingBottom: 0 }}>
        {header}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Bubble icon={Headset} size={40} />
          <View style={{ flex: 1 }}>
            <T size={16} weight="600">
              Callsflow Support
            </T>
            <T size={13} color={staffOnline === false ? colors.sub : colors.green}>
              {staffTyping ? 'Support is typing…' : status}
            </T>
          </View>
        </View>

        {phase === 'loading' ? (
          <Loading label="Opening your chat" />
        ) : phase === 'error' ? (
          <ErrorState message={errorMessage(thread.error)} onRetry={() => thread.refetch()} />
        ) : (
          <ScrollView
            ref={scroller}
            style={{ flex: 1 }}
            contentContainerStyle={{ gap: 10, paddingVertical: 8, flexGrow: 1, justifyContent: messages.length ? 'flex-end' : 'center' }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={64}
            onScroll={({ nativeEvent: e }) => {
              stick.current = e.contentOffset.y + e.layoutMeasurement.height >= e.contentSize.height - 80;
            }}
            onContentSizeChange={() => {
              if (stick.current) scroller.current?.scrollToEnd({ animated: false });
            }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                tintColor={colors.green}
                onRefresh={async () => {
                  setRefreshing(true);
                  await thread.refetch();
                  setRefreshing(false);
                }}
              />
            }
          >
            {messages.length === 0 ? (
              <View style={{ alignItems: 'center', gap: 6, paddingHorizontal: 24 }}>
                <T size={17} weight="600" center>
                  Live thread
                </T>
                <T size={15} color={colors.sub} center lh={1.4}>
                  Message our team here. Someone will pick this up live.
                </T>
              </View>
            ) : null}
            {cursor ? <Button text="Load earlier messages" kind="soft" height={44} loading={loadingEarlier} disabled={loadingEarlier} onPress={earlier} /> : null}
            {messages.map((message) => (
              <MessageBubble key={message.id} message={message} mine={message.senderRole === 'user'} conversation={conversation} localUris={localUris} />
            ))}
          </ScrollView>
        )}
      </Screen>

      <Sheet visible={picker} onClose={() => setPicker(false)} title="Attach">
        <View>
          <ListRow lead={<Bubble icon={ImageIcon} tone="cyan" />} title="Photo library" meta="Screenshots and photos" onPress={() => add('image')} />
          <ListRow lead={<Bubble icon={FileText} tone="neutral" />} title="File" meta="PDF, Word, Excel, CSV, text or ZIP" onPress={() => add('file')} last />
        </View>
        <T size={13} color={colors.sub}>
          Up to {UPLOAD_LIMITS.maxFiles} files per message, 10 MB each.
        </T>
      </Sheet>
    </KeyboardFrame>
  );
}
