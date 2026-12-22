import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '@/lib/api';
import { useAuth, displayName } from '@/store/auth';
import { toast } from '@/store/toast';
import { claimConversation, closeConversation, getMessages, kpisKey, markRead, mergeMessages, postMessage, threadKey, type Media, type Message, type Thread } from './api';
import { patchThread, upsertConversation, useDeskSocket } from './live';

/** Everything one open conversation needs: messages, live updates, and the staff actions. */
export function useThread(id: string) {
  const qc = useQueryClient();
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [busy, setBusy] = useState<'claim' | 'close' | null>(null);
  const [customerTyping, setCustomerTyping] = useState(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const query = useQuery({
    queryKey: threadKey(id),
    enabled: !!id,
    // Safety net for a dropped socket. Also marks the thread read on the server.
    refetchInterval: 20_000,
    queryFn: async (): Promise<Thread> => {
      const fresh = await getMessages(id);
      // Keep earlier pages the user already loaded; a refetch only brings the newest page.
      const prev = qc.getQueryData<Thread>(threadKey(id));
      return { conversation: fresh.conversation, messages: mergeMessages(prev?.messages ?? [], fresh.messages ?? []), nextCursor: prev ? prev.nextCursor : fresh.nextCursor ?? null };
    },
  });

  const conversationUnread = query.data?.conversation?.unreadForSupport;
  useEffect(() => {
    // The fetch marked it read on the server; mirror that in the inbox lists.
    if (query.data?.conversation) upsertConversation(qc, { ...query.data.conversation, unreadForSupport: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.dataUpdatedAt, conversationUnread]);

  const scheduleRead = useCallback(() => {
    if (readTimer.current) clearTimeout(readTimer.current);
    readTimer.current = setTimeout(() => {
      markRead(id)
        .then((out) => out?.conversation && upsertConversation(qc, out.conversation))
        .catch(() => {});
    }, 600);
  }, [id, qc]);

  const socketRef = useDeskSocket({
    onConnect: (socket) => {
      socket.emit('support:join', { conversationId: id });
      void qc.invalidateQueries({ queryKey: threadKey(id) });
    },
    onMessage: (conversation, message) => {
      upsertConversation(qc, conversation);
      if (conversation.id !== id) return;
      patchThread(qc, id, { conversation, messages: [message] });
      if (message.senderRole === 'user') {
        setCustomerTyping(false);
        scheduleRead();
      }
    },
    onConversation: (conversation) => {
      upsertConversation(qc, conversation);
      if (conversation.id === id) patchThread(qc, id, { conversation });
    },
    onTyping: (payload) => {
      if (payload.conversationId !== id || payload.role !== 'user') return;
      setCustomerTyping(Boolean(payload.typing));
      if (typingTimer.current) clearTimeout(typingTimer.current);
      if (payload.typing) typingTimer.current = setTimeout(() => setCustomerTyping(false), 4000);
    },
  });

  useEffect(() => {
    const socket = socketRef.current;
    return () => {
      socket?.emit('support:leave', { conversationId: id });
      if (typingTimer.current) clearTimeout(typingTimer.current);
      if (readTimer.current) clearTimeout(readTimer.current);
    };
  }, [id, socketRef]);

  const loadEarlier = async () => {
    const cursor = query.data?.nextCursor;
    if (!cursor || loadingEarlier) return;
    setLoadingEarlier(true);
    try {
      const page = await getMessages(id, cursor);
      qc.setQueryData<Thread>(threadKey(id), (thread) => (thread ? { ...thread, messages: mergeMessages(thread.messages, page.messages ?? []), nextCursor: page.nextCursor ?? null } : thread));
    } catch (err) {
      toast.error(errorMessage(err, 'Could not load earlier messages.'));
    } finally {
      setLoadingEarlier(false);
    }
  };

  const send = async (text: string, attachments: Media[]): Promise<boolean> => {
    const { user, profile } = useAuth.getState();
    const temp: Message = {
      id: `local-${Date.now()}`,
      conversationId: id,
      senderId: user?.uid,
      senderRole: profile?.role === 'admin' ? 'admin' : 'support',
      senderName: displayName(user, profile),
      text,
      attachments,
      createdAt: new Date().toISOString(),
      pending: true,
    };
    patchThread(qc, id, { messages: [temp] });
    try {
      const out = await postMessage(id, text, attachments.map((a) => a.id));
      patchThread(qc, id, { conversation: out.conversation, messages: out.message ? [out.message] : [], removeIds: [temp.id] });
      if (out.conversation) upsertConversation(qc, out.conversation);
      void qc.invalidateQueries({ queryKey: kpisKey });
      return true;
    } catch (err) {
      patchThread(qc, id, { removeIds: [temp.id] });
      toast.error(errorMessage(err, 'Message not sent. Try again.'));
      return false;
    }
  };

  const act = async (kind: 'claim' | 'close') => {
    setBusy(kind);
    try {
      const out = kind === 'claim' ? await claimConversation(id) : await closeConversation(id);
      if (out?.conversation) {
        patchThread(qc, id, { conversation: out.conversation });
        upsertConversation(qc, out.conversation);
      }
      void qc.invalidateQueries({ queryKey: kpisKey });
      toast.success(kind === 'claim' ? 'Assigned to you.' : 'Conversation closed.');
      return true;
    } catch (err) {
      toast.error(errorMessage(err, kind === 'claim' ? 'Could not assign the conversation.' : 'Could not close the conversation.'));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const setTyping = useCallback((typing: boolean) => socketRef.current?.emit('support:typing', { conversationId: id, typing }), [id, socketRef]);

  return { query, thread: query.data, loadEarlier, loadingEarlier, send, claim: () => act('claim'), close: () => act('close'), busy, customerTyping, setTyping };
}
