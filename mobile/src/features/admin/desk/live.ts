import { useEffect, useRef } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import { acquireSupportSocket, releaseSupportSocket, type SupportSocket } from '@/services/supportSocket';
import { inboxKey, mergeMessages, sortConversations, threadKey, type Box, type Conversation, type Message, type Thread } from './api';

type InboxCache = { rows: Conversation[]; staffOnline?: number };

export type DeskEvents = {
  /** A message was posted in any conversation (staff sockets get every one). */
  onMessage?: (conversation: Conversation, message: Message) => void;
  /** A conversation changed without a new message: read, claimed, closed. */
  onConversation?: (conversation: Conversation) => void;
  onTyping?: (payload: { conversationId: string; uid?: string; role?: string; typing?: boolean }) => void;
  onPresence?: (staffOnline: number) => void;
  /** Fires on every (re)connect: re-join rooms and refetch what may have been missed. */
  onConnect?: (socket: SupportSocket) => void;
};

/**
 * Subscribes a screen to the support namespace. Event names come from
 * backend/src/sockets/supportSockets.js. Returns the socket for emits.
 */
export function useDeskSocket(events: DeskEvents) {
  const latest = useRef(events);
  // Declared before the subscription so the first `connect` already sees the handlers.
  useEffect(() => {
    latest.current = events;
  });
  const socketRef = useRef<SupportSocket | null>(null);

  useEffect(() => {
    const socket = acquireSupportSocket();
    socketRef.current = socket;
    // `support:inbox:updated` carries a bare conversation; the others wrap it.
    const convo = (payload: any) => {
      const c: Conversation | undefined = payload?.conversation ?? payload;
      if (c?.id) latest.current.onConversation?.(c);
    };
    const message = (payload: any) => {
      if (payload?.conversation?.id && payload?.message?.id) latest.current.onMessage?.(payload.conversation, payload.message);
    };
    const typing = (payload: any) => {
      if (payload?.conversationId) latest.current.onTyping?.(payload);
    };
    const presence = (payload: any) => latest.current.onPresence?.(Number(payload?.staffOnline ?? 0));
    const connect = () => latest.current.onConnect?.(socket);

    socket.on('support:message:new', message);
    socket.on('support:inbox:updated', convo);
    socket.on('support:read', convo);
    socket.on('support:claimed', convo);
    socket.on('support:closed', convo);
    socket.on('support:typing', typing);
    socket.on('support:presence', presence);
    socket.on('connect', connect);
    if (socket.connected) connect();

    return () => {
      socket.off('support:message:new', message);
      socket.off('support:inbox:updated', convo);
      socket.off('support:read', convo);
      socket.off('support:claimed', convo);
      socket.off('support:closed', convo);
      socket.off('support:typing', typing);
      socket.off('support:presence', presence);
      socket.off('connect', connect);
      socketRef.current = null;
      releaseSupportSocket();
    };
  }, []);

  return socketRef;
}

const hasContent = (c: Conversation) => Number(c.messageCount || 0) > 0 || Boolean(c.lastMessagePreview);

/** Puts a changed conversation in the right list (inbox or closed) and takes it out of the other. */
export function upsertConversation(qc: QueryClient, conversation: Conversation) {
  const target: Box = conversation.status === 'closed' ? 'closed' : 'inbox';
  (['inbox', 'closed'] as Box[]).forEach((box) => {
    qc.setQueryData<InboxCache>(inboxKey(box), (cache) => {
      if (!cache) return cache;
      const prev = cache.rows.find((r) => r.id === conversation.id);
      const rest = cache.rows.filter((r) => r.id !== conversation.id);
      if (box !== target || !hasContent({ ...prev, ...conversation })) return prev ? { ...cache, rows: rest } : cache;
      return { ...cache, rows: sortConversations([...rest, { ...prev, ...conversation }]) };
    });
  });
}

/** Applies a conversation update and/or new messages to an open thread's cache. */
export function patchThread(qc: QueryClient, id: string, change: { conversation?: Conversation; messages?: Message[]; removeIds?: string[] }) {
  qc.setQueryData<Thread>(threadKey(id), (thread) => {
    if (!thread) return thread;
    const kept = change.removeIds ? thread.messages.filter((m) => !change.removeIds!.includes(m.id)) : thread.messages;
    return {
      ...thread,
      conversation: change.conversation ? { ...thread.conversation, ...change.conversation } : thread.conversation,
      messages: change.messages ? mergeMessages(kept, change.messages) : kept,
    };
  });
}
