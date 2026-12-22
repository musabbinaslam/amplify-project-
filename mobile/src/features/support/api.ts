import { api } from '@/lib/api';
import { deviceTimeZone } from '@/lib/format';
import { appendFile, type PickedFile } from './files';

export type Media = { id: string; name: string; mimeType: string; size: number; kind: 'image' | 'audio' | 'file'; durationMs?: number | null; url: string; thumbUrl?: string | null; hasThumb?: boolean };

export type Message = {
  id: string;
  senderId: string;
  senderRole: 'user' | 'support' | 'admin';
  senderName: string;
  text: string;
  createdAt: string;
  replyTo?: { id: string; text: string; senderName: string } | null;
  type?: string;
  attachments: Media[];
  conversationId: string;
  /** Local only: not confirmed by the server yet. */
  pending?: boolean;
};

export type Conversation = {
  id: string;
  status: string;
  unreadForUser: number;
  userLastReadAt: string | null;
  supportLastReadAt: string | null;
  lastMessageAt: string | null;
};

export type Thread = { conversation: Conversation; messages: Message[]; nextCursor: string | null };

const BASE = '/api/support/conversations';
const path = (conversationId: string, rest: string) => `${BASE}/${encodeURIComponent(conversationId)}/${rest}`;

/** The agent's one support thread (created on first use) with the latest messages, oldest first. */
export const loadThread = () => api<Thread>(`${BASE}/me`, { query: { tz: deviceTimeZone() } });

/** Older messages before `cursor`. */
export const loadEarlier = (conversationId: string, cursor: string) => api<Thread>(path(conversationId, 'messages'), { query: { cursor, limit: 40 } });

export const sendMessage = (conversationId: string, text: string, attachments: Media[]) =>
  api<{ conversation: Conversation; message: Message }>(path(conversationId, 'messages'), {
    method: 'POST',
    body: { text, asCustomer: true, ...(attachments.length ? { attachments: attachments.map((a) => ({ id: a.id })) } : null) },
  });

export const markRead = (conversationId: string) => api<{ conversation: Conversation; changed: boolean }>(path(conversationId, 'read'), { method: 'POST', body: { asStaff: false } });

/** Uploads one file to the thread; the returned id is then sent with a message. */
export async function uploadMedia(conversationId: string, file: PickedFile) {
  const form = new FormData();
  await appendFile(form, 'file', file);
  return (await api<{ media: Media }>(path(conversationId, 'media'), { method: 'POST', body: form })).media;
}

export const EMAIL_CATEGORIES = ['Billing', 'Technical', 'Account', 'Other'] as const;
export type EmailCategory = (typeof EMAIL_CATEGORIES)[number];

/** Opens a support ticket by email. JSON without files, multipart with them (field `attachments`). */
export async function sendSupportEmail(input: { subject: string; category: EmailCategory; description: string; files: PickedFile[] }) {
  if (input.files.length === 0) {
    return api<{ ok: boolean; ticketId?: string; warning?: string }>('/api/support/email', { method: 'POST', body: { subject: input.subject, category: input.category, description: input.description } });
  }
  const form = new FormData();
  form.append('subject', input.subject);
  form.append('category', input.category);
  form.append('description', input.description);
  for (const file of input.files) await appendFile(form, 'attachments', file);
  return api<{ ok: boolean; ticketId?: string; warning?: string }>('/api/support/email', { method: 'POST', body: form });
}

/** Sending / Delivered / Read for the agent's own messages (same rule as the website). */
export function receipt(message: Message, conversation: Conversation | null): 'Sending' | 'Delivered' | 'Read' {
  if (message.pending) return 'Sending';
  const readAt = conversation?.supportLastReadAt ? new Date(conversation.supportLastReadAt).getTime() : 0;
  return readAt + 50 >= new Date(message.createdAt).getTime() ? 'Read' : 'Delivered';
}

export const timeOf = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const sameDay = d.toDateString() === new Date().toDateString();
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return sameDay ? time : `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`;
};
