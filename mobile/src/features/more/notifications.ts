import type { ComponentType } from 'react';
import type { Href } from 'expo-router';
import { Bell, CircleAlert, CircleCheck, Megaphone, MessageSquare, ShieldAlert, Wallet } from 'lucide-react-native';
import { api } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';
import type { AppNotification } from '@/lib/types';
import type { Tone } from '@/theme';

/** Fields the server sends that the shared type leaves out. */
export type NotificationRow = AppNotification & { contestId?: string | null; walletBalanceCents?: number | null };

const KEY = ['notifications'];

const setRows = (update: (rows: NotificationRow[]) => NotificationRow[]) => queryClient.setQueryData<NotificationRow[]>(KEY, (rows) => (rows ? update(rows) : rows));

/** Marks one notification read. A 404 means it is already gone on the server, which counts as read. */
export async function markRead(id: string) {
  const before = queryClient.getQueryData<NotificationRow[]>(KEY);
  setRows((rows) => rows.map((row) => (row.id === id ? { ...row, read: true } : row)));
  try {
    await api(`/api/users/me/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
  } catch (err) {
    if ((err as { status?: number }).status === 404) return;
    queryClient.setQueryData(KEY, before);
    throw err;
  }
}

/** Marks every notification in the bell (general scope) read. */
export async function markAllRead() {
  await api('/api/users/me/notifications/read-all', { method: 'PATCH', query: { scope: 'general' } });
  setRows((rows) => rows.map((row) => ({ ...row, read: true })));
  void queryClient.invalidateQueries({ queryKey: KEY });
}

/** Web paths the server puts in `linkPath`, and the app screen that shows the same thing. */
const WEB_TO_APP: [RegExp, Href][] = [
  [/^\/app\/call-logs/, '/logs'],
  [/^\/app\/billing/, '/wallet'],
  [/^\/app\/take-calls/, '/'],
  [/^\/app\/dashboard/, '/dashboard'],
  [/^\/app\/leaderboard/, '/leaderboard'],
  [/^\/app\/ai-training/, '/ai-training'],
  [/^\/app\/script/, '/script'],
  [/^\/app\/notes/, '/notes'],
  [/^\/app\/support(\/|$|\?)/, '/support'],
  [/^\/app\/referral-program/, '/referral'],
  [/^\/app\/profile/, '/profile'],
  [/^\/app\/settings/, '/settings'],
];

/**
 * Screen a notification opens, or null when it only has text to read. Follows
 * the website: links are followed for personal and contest notifications;
 * broadcasts and maintenance notices open as a message. Admin-only web pages
 * have no agent screen and are not followed.
 */
export function notificationTarget(row: NotificationRow): Href | null {
  if (row.type === 'contest_credited' || row.type === 'contest_denied') return '/logs';
  if (!row.linkPath || !['personal', 'admin_alert', 'ai_flag'].includes(row.type)) return null;
  return WEB_TO_APP.find(([pattern]) => pattern.test(row.linkPath!))?.[1] ?? null;
}

type Look = { icon: ComponentType<{ size?: number; color?: string; strokeWidth?: number }>; tone: Tone };

export function notificationLook(row: NotificationRow): Look {
  switch (row.type) {
    case 'maintenance':
      return { icon: Megaphone, tone: 'yellow' };
    case 'contest_credited':
      return { icon: CircleCheck, tone: 'green' };
    case 'contest_denied':
      return { icon: CircleAlert, tone: 'red' };
    case 'admin_alert':
    case 'ai_flag':
      return { icon: ShieldAlert, tone: 'red' };
    case 'admin_broadcast':
      return { icon: Megaphone, tone: 'neutral' };
    default: {
      const link = row.linkPath ?? '';
      if (/^\/app\/support/.test(link)) return { icon: MessageSquare, tone: 'cyan' };
      if (/^\/app\/billing/.test(link)) return { icon: Wallet, tone: 'green' };
      return { icon: Bell, tone: row.priority === 'high' ? 'yellow' : 'neutral' };
    }
  }
}

/** When it was sent. `createdAt` can arrive as a Firestore timestamp, so the ISO copy is preferred. */
export function sentAt(row: NotificationRow): Date | null {
  const raw = row.createdAtIso ?? row.createdAt;
  const seconds = typeof raw === 'object' && raw ? ((raw as { _seconds?: number; seconds?: number })._seconds ?? (raw as { seconds?: number }).seconds) : undefined;
  const d = typeof seconds === 'number' ? new Date(seconds * 1000) : new Date(raw as string | number);
  return raw && !Number.isNaN(d.getTime()) ? d : null;
}

/** "now", "10m", "2h", "Mon", "Dec 14": the short stamp at the end of a row. */
export function shortAgo(d: Date | null) {
  if (!d) return '';
  const minutes = Math.max(0, Math.round((Date.now() - d.getTime()) / 60_000));
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)}h`;
  if (minutes < 7 * 24 * 60) return d.toLocaleDateString('en-US', { weekday: 'short' });
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
