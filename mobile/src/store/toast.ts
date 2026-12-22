import { create } from 'zustand';

export type ToastTone = 'info' | 'success' | 'error';
type Toast = { id: number; text: string; tone: ToastTone };

type ToastState = { toasts: Toast[]; show: (text: string, tone?: ToastTone) => void; dismiss: (id: number) => void };

let nextId = 1;

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  show: (text, tone = 'info') => {
    const id = nextId++;
    set({ toasts: [...get().toasts.slice(-2), { id, text, tone }] });
    setTimeout(() => get().dismiss(id), tone === 'error' ? 6000 : 3500);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

/** Show a short message over the current screen. */
export const toast = {
  info: (text: string) => useToastStore.getState().show(text, 'info'),
  success: (text: string) => useToastStore.getState().show(text, 'success'),
  error: (text: string) => useToastStore.getState().show(text, 'error'),
};
