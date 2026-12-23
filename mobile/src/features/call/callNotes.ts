import { create } from 'zustand';
import { api } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';

/** Notes typed during the current call; saved to the agent's Notes when the outcome is logged. */
export const useCallNotes = create<{ text: string; callSid: string | null; setText: (text: string) => void; begin: (callSid: string) => void }>((set, get) => ({
  text: '',
  callSid: null,
  setText: (text) => set({ text }),
  /** Starts a clean note for a new call. Calling it again for the same call keeps what was typed. */
  begin: (callSid) => {
    if (get().callSid !== callSid) set({ callSid, text: '' });
  },
}));

const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Stores the call note as a regular note. Never blocks logging the outcome. */
export async function saveCallNote(title: string, text: string) {
  const body = text.trim();
  if (!body) return;
  const created = await api<{ id: string }>('/api/users/me/notes', { method: 'POST', body: {} });
  const textHtml = body
    .split(/\n+/)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join('');
  await api(`/api/users/me/notes/${created.id}`, { method: 'PUT', body: { title: title.slice(0, 100), text: body, textHtml } });
  queryClient.invalidateQueries({ queryKey: ['notes'] });
}
