import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';

/** users/{uid}/notes/{id}. `textHtml` is the website's rich-text body; `text` is its plain copy. */
export type Note = { id: string; title: string; text: string; textHtml: string; updatedAt?: unknown };

export const NEW_NOTE_TITLE = 'New Note';

/** The agent's notes, newest first (max 100). Notes saved from a call show up here too. */
export const useNotes = () =>
  useQuery({ queryKey: ['notes'], queryFn: async () => (await api<{ notes: Note[] }>('/api/users/me/notes')).notes ?? [] });

const refresh = () => queryClient.invalidateQueries({ queryKey: ['notes'] });

/** The server creates an empty note titled "New Note". */
export async function createNote() {
  const note = await api<Note>('/api/users/me/notes', { method: 'POST', body: {} });
  queryClient.setQueryData<Note[]>(['notes'], (prev) => [note, ...(prev ?? []).filter((n) => n.id !== note.id)]);
  return note;
}

/** Pass `text` only when the body changed: sending it replaces the website's formatted version. */
export async function saveNote(id: string, change: { title: string; text?: string }) {
  const body: { title: string; text?: string; textHtml?: string } = { title: change.title.slice(0, 100) };
  if (change.text !== undefined) {
    body.text = change.text;
    body.textHtml = textToHtml(change.text);
  }
  await api(`/api/users/me/notes/${encodeURIComponent(id)}`, { method: 'PUT', body });
  queryClient.setQueryData<Note[]>(['notes'], (prev) => {
    const current = prev?.find((n) => n.id === id);
    if (!prev || !current) return prev;
    return [{ ...current, ...body, updatedAt: new Date().toISOString() }, ...prev.filter((n) => n.id !== id)];
  });
}

export async function deleteNote(id: string) {
  await api(`/api/users/me/notes/${encodeURIComponent(id)}`, { method: 'DELETE' });
  queryClient.setQueryData<Note[]>(['notes'], (prev) => prev?.filter((n) => n.id !== id));
  await refresh();
}

const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** One paragraph per line, the same shape the website's editor writes for plain text. */
export const textToHtml = (text: string) =>
  text
    .split('\n')
    .map((line) => `<p>${escapeHtml(line) || '<br>'}</p>`)
    .join('');

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Plain text from the website's rich body, keeping line breaks and list bullets. */
export function htmlToText(html: string) {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<br\s*\/?>(?=\s*<\/(p|div|h[1-6]|li|blockquote)>)/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match)
    .replace(/\u00a0/g, ' ')
    .replace(/\n+$/, '');
}

/** The note body as editable plain text. */
export const noteBody = (note: Note) => (note.textHtml ? htmlToText(note.textHtml) : note.text || '');

/** True when the website's version has formatting that plain text cannot keep. */
export const hasFormatting = (note: Note) => /<(b|strong|i|em|u|s|strike|ul|ol|h[1-6]|blockquote|a)\b/i.test(note.textHtml || '');

const asDate = (value: unknown): Date | null => {
  if (!value) return null;
  if (typeof value === 'object') {
    const v = value as { _seconds?: number; seconds?: number };
    const secs = v._seconds ?? v.seconds;
    return typeof secs === 'number' ? new Date(secs * 1000) : null;
  }
  const d = new Date(value as string | number);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** "Today", "Mon", "Dec 9" (with the year once it is not this year). */
export function noteDay(value: unknown) {
  const d = asDate(value);
  if (!d) return '';
  const now = new Date();
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(now) - start(d)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days < 7) return d.toLocaleDateString('en-US', { weekday: 'short' });
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : null) });
}
