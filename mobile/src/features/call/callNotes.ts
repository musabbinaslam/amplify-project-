import { create } from 'zustand';
import { api } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';

/** Notes typed during the current call; saved to the agent's Notes when the outcome is logged. */
export const useCallNotes = create<{ text: string; setText: (text: string) => void }>((set) => ({
  text: '',
  setText: (text) => set({ text }),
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
