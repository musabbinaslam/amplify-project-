import { Platform } from 'react-native';
import { ApiError, api, apiUrl, getIdToken } from '@/lib/api';
import { DEMO } from '@/lib/config';

export type DeskStatus = 'waiting' | 'open' | 'closed' | 'idle';
export type Conversation = {
  /** Same as the customer's uid. */
  id: string;
  userId?: string;
  userName?: string;
  userEmail?: string;
  assignedTo?: string | null;
  assignedName?: string | null;
  status: DeskStatus;
  lastMessageAt?: string | null;
  lastMessagePreview?: string;
  lastSenderRole?: 'user' | 'support' | 'admin' | null;
  lastStaffId?: string | null;
  unreadForSupport?: number;
  messageCount?: number;
  closedAt?: string | null;
  createdAt?: string | null;
};

export type Media = { id: string; name: string; mimeType?: string; size?: number; kind: 'image' | 'audio' | 'file'; durationMs?: number | null; url: string; thumbUrl?: string };
export type Message = {
  id: string;
  conversationId?: string;
  senderId?: string;
  senderRole: 'user' | 'support' | 'admin';
  senderName?: string;
  text?: string;
  createdAt: string;
  attachments?: Media[];
  /** Local only: shown while the request is in flight. */
  pending?: boolean;
};

export type Thread = { conversation: Conversation; messages: Message[]; nextCursor: string | null };
export type Kpis = { open: number; waiting: number; closed?: number; closedToday?: number; oldestWaitLabel?: string };
export type DeskUser = { id: string; name?: string; email?: string | null };
export type CustomerSummary = {
  user: { id: string; name?: string; email?: string; role?: string; createdAt?: string | null };
  wallet: { balanceCents: number };
  recentCalls: { id: string; createdAt?: string | null; duration?: number; status?: string; caller?: string }[];
  internalNotes?: { id?: string; text?: string; authorName?: string; createdAt?: string }[];
};

export type Box = 'inbox' | 'closed';
export const MESSAGE_PAGE = 40;
export const MAX_FILES = 5;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_TEXT = 4000;

const base = '/api/support-desk';

export const inboxKey = (box: Box) => ['desk', 'conversations', box] as const;
export const threadKey = (id: string) => ['desk', 'thread', id] as const;
export const kpisKey = ['desk', 'kpis'] as const;

export const listConversations = (box: Box) => api<{ rows: Conversation[]; staffOnline?: number }>(`${base}/conversations`, { query: { status: box } });
export const getKpis = () => api<Kpis>(`${base}/kpis`, { query: { lite: 1 } });
export const getMessages = (id: string, cursor?: string | null) =>
  api<Thread>(`${base}/conversations/${id}/messages`, { query: { limit: MESSAGE_PAGE, markRead: cursor ? undefined : 1, cursor: cursor ?? undefined } });
export const postMessage = (id: string, text: string, attachments: string[]) =>
  api<{ conversation: Conversation; message: Message }>(`${base}/conversations/${id}/messages`, { method: 'POST', body: { text, attachments } });
export const markRead = (id: string) => api<{ conversation: Conversation }>(`${base}/conversations/${id}/read`, { method: 'POST' });
export const claimConversation = (id: string) => api<{ conversation: Conversation }>(`${base}/conversations/${id}/claim`, { method: 'POST' });
export const closeConversation = (id: string) => api<{ conversation: Conversation }>(`${base}/conversations/${id}/close`, { method: 'POST' });
export const getCustomerSummary = (id: string) => api<CustomerSummary>(`${base}/conversations/${id}/customer-summary`);
export const searchDeskUsers = async (q: string) => (await api<{ users: DeskUser[] }>(`${base}/users/search`, { query: { q, limit: 20 } })).users ?? [];
/** Opens (or continues) a user's thread with a first message from staff. */
export const startOutbound = (userId: string, text: string) =>
  api<{ conversation: Conversation; message: Message }>(`${base}/conversations/outbound`, { method: 'POST', body: { userId, text } });

export type PickedFile = { uri: string; name: string; mimeType: string; size?: number; file?: File };

/**
 * Uploads one attachment and returns the stored media record; its id goes in the message.
 * Multipart needs a real `fetch` (the JSON helper cannot send files).
 */
export async function uploadMedia(conversationId: string, picked: PickedFile): Promise<Media> {
  if (picked.size && picked.size > MAX_FILE_BYTES) throw new ApiError('Each file must be 10 MB or smaller.', 413);
  if (DEMO) return (await api<{ media: Media }>(`${base}/conversations/${conversationId}/media`, { method: 'POST', body: { name: picked.name, mimeType: picked.mimeType, size: picked.size, uri: picked.uri } })).media;

  const form = new FormData();
  try {
    // Browsers need a Blob; React Native's FormData takes a { uri, name, type } descriptor instead.
    if (Platform.OS === 'web') form.append('file', picked.file ?? (await (await fetch(picked.uri)).blob()), picked.name);
    else form.append('file', { uri: picked.uri, name: picked.name, type: picked.mimeType } as unknown as Blob);
  } catch {
    throw new ApiError('Could not read this file.', 0);
  }

  const send = async (token: string | null) =>
    fetch(apiUrl(`${base}/conversations/${conversationId}/media`), { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : undefined, body: form });
  let res: Response;
  try {
    res = await send(await getIdToken());
    if (res.status === 401) res = await send(await getIdToken(true));
  } catch {
    throw new ApiError('No connection. Check your internet and try again.', 0);
  }
  const data = (await res.json().catch(() => null)) as { media?: Media; error?: string } | null;
  if (!res.ok || !data?.media) throw new ApiError(data?.error || 'Could not upload this file.', res.status);
  return data.media;
}

export const tsOf = (c: Conversation) => {
  const t = Date.parse(c.lastMessageAt || c.createdAt || '');
  return Number.isNaN(t) ? 0 : t;
};

export const sortConversations = (rows: Conversation[]) => [...rows].sort((a, b) => tsOf(b) - tsOf(a) || String(b.id).localeCompare(String(a.id)));

/** Adds or replaces messages by id and keeps them oldest-first. */
export function mergeMessages(existing: Message[], incoming: Message[]) {
  const byId = new Map(existing.map((m) => [m.id, m]));
  incoming.forEach((m) => {
    if (m?.id) byId.set(m.id, { ...byId.get(m.id), ...m, pending: m.pending ?? false });
  });
  return [...byId.values()].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) || String(a.id).localeCompare(String(b.id)));
}

export const isStaffRole = (role?: string | null) => role === 'support' || role === 'admin';
export const customerName = (c?: Conversation | null) => c?.userName || c?.userEmail || 'Customer';
