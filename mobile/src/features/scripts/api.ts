import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';
import type { Profile } from '@/lib/types';
import { useAuth } from '@/store/auth';
import type { ScriptValues } from './data';

export type CustomScript = { id: string; title: string; text: string; updatedAt?: string | null };

/** Saved fill-in values for every script. Also refreshes the profile the in-call sheet reads from. */
export const useScriptValues = () =>
  useQuery({
    queryKey: ['script-values'],
    queryFn: async () => {
      const profile = await api<Profile>('/api/users/me');
      const current = useAuth.getState().profile;
      if (current) useAuth.setState({ profile: { ...current, scriptValues: profile.scriptValues ?? {} } });
      return (profile.scriptValues ?? {}) as Record<string, ScriptValues>;
    },
    staleTime: 0,
  });

/** Saves one script's values (the website sends the whole object for that script). */
export async function saveScriptValues(scriptId: string, values: ScriptValues) {
  await api(`/api/users/me/scripts/${encodeURIComponent(scriptId)}`, { method: 'PATCH', body: values });
  const current = useAuth.getState().profile;
  if (current) useAuth.setState({ profile: { ...current, scriptValues: { ...(current.scriptValues ?? {}), [scriptId]: values } } });
  queryClient.setQueryData<Record<string, ScriptValues>>(['script-values'], (prev) => ({ ...(prev ?? {}), [scriptId]: values }));
}

export const useCustomScripts = () =>
  useQuery({
    queryKey: ['custom-scripts'],
    queryFn: async () => (await api<{ scripts: CustomScript[] }>('/api/users/me/custom-scripts')).scripts ?? [],
  });

const refreshCustom = () => queryClient.invalidateQueries({ queryKey: ['custom-scripts'] });

export async function createCustomScript(title: string, text: string) {
  const created = await api<CustomScript>('/api/users/me/custom-scripts', { method: 'POST', body: { title: title.trim(), text } });
  await refreshCustom();
  return created;
}

export async function updateCustomScript(id: string, body: { title?: string; text?: string }) {
  await api(`/api/users/me/custom-scripts/${encodeURIComponent(id)}`, { method: 'PUT', body });
  await refreshCustom();
}

export async function deleteCustomScript(id: string) {
  await api(`/api/users/me/custom-scripts/${encodeURIComponent(id)}`, { method: 'DELETE' });
  await refreshCustom();
}
