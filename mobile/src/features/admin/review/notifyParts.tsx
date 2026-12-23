import { useMemo, useState } from 'react';
import { FlatList, Pressable, View, useWindowDimensions } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react-native';
import { colors } from '@/theme';
import { Button, Chip, ErrorState, Field, KV, Loading, Segmented, Sheet, T, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { dateTime, titleCase } from '@/lib/format';
import { toast } from '@/store/toast';
import { listUsersLite, patchBroadcast, revokeBroadcast, type Broadcast, type LiteUser, type Priority } from './api';
import { MiniLabel, SearchField, useResetOn } from './parts';

export const PRIORITIES = [
  { value: 'low', label: 'Low' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' },
] as const;

export const TITLE_MAX = 140;
export const BODY_MAX = 2000;

export type TimeChoice = { value: string; label: string; minutes: number | null };

/** "In 1 hour"-style choices; a date-time picker would be overkill for an expiry on a phone. */
export function TimeChips({ label, options, value, onChange, disabled }: { label: string; options: TimeChoice[]; value: string; onChange: (next: string) => void; disabled?: boolean }) {
  return (
    <View style={{ gap: 6 }}>
      <T size={14} weight="500" color={colors.textDim}>
        {label}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((o) => (
          <Chip key={o.value} text={o.label} selected={value === o.value} disabled={disabled} onPress={() => onChange(o.value)} />
        ))}
      </View>
    </View>
  );
}

/** ISO time `minutes` from now, or undefined for "never". */
export const isoIn = (options: TimeChoice[], value: string) => {
  const minutes = options.find((o) => o.value === value)?.minutes;
  return minutes ? new Date(Date.now() + minutes * 60_000).toISOString() : undefined;
};

export function broadcastStatus(row: Broadcast): 'revoked' | 'expired' | 'active' {
  if (row.revoked) return 'revoked';
  if (row.expiresAt && new Date(row.expiresAt).getTime() <= Date.now()) return 'expired';
  return 'active';
}

export const broadcastSentAt = (row: Broadcast) => row.createdAtIso || row.createdAt;

// ── Recipient picker ────────────────────────────────────────────────────────

type PickerProps = { visible: boolean; selected: string[]; onClose: () => void; onDone: (ids: string[], users: LiteUser[]) => void };

/** Multi-select over every user on the platform, for a targeted notification. */
export function UserPickerSheet({ visible, selected, onClose, onDone }: PickerProps) {
  const users = useQuery({ queryKey: ['admin', 'users-lite'], queryFn: listUsersLite, enabled: visible, staleTime: 5 * 60_000 });
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<string[]>(selected);
  // The sheet does not shrink its content, so size the list to leave room for the keyboard.
  const listHeight = Math.max(160, Math.min(340, Math.round(useWindowDimensions().height * 0.3)));

  useResetOn(visible ? 'open' : null, () => {
    setPicked(selected);
    setSearch('');
  });

  const all = useMemo(() => users.data ?? [], [users.data]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? all.filter((u) => (u.name ?? '').toLowerCase().includes(q) || (u.email ?? '').toLowerCase().includes(q)) : all;
  }, [all, search]);

  const toggle = (id: string) => setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Choose users"
      scroll={false}
      footer={<Button text={picked.length ? `Use ${picked.length} selected` : 'Select at least one user'} height={52} disabled={!picked.length} onPress={() => onDone(picked, all.filter((u) => picked.includes(u.id)))} />}
    >
      <SearchField value={search} onChange={setSearch} placeholder="Search by name or email" />
      {users.isLoading ? (
        <Loading label="Loading users" />
      ) : users.isError ? (
        <ErrorState message={errorMessage(users.error)} onRetry={() => users.refetch()} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(u) => u.id}
          style={{ height: listHeight }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          initialNumToRender={12}
          ListEmptyComponent={
            <T size={14} color={colors.sub} center style={{ paddingVertical: 24 }}>
              No users found.
            </T>
          }
          renderItem={({ item }) => {
            const on = picked.includes(item.id);
            return (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={item.name || item.email || item.id}
                onPress={() => toggle(item.id)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, borderBottomWidth: 1, borderBottomColor: colors.lineSoft }}
              >
                <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: on ? colors.green : colors.lineStrong, backgroundColor: on ? colors.green : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                  {on ? <Check size={16} color={colors.onGreen} strokeWidth={3} /> : null}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T size={15} weight={on ? '600' : '500'} numberOfLines={1}>
                    {item.name || item.email || item.id}
                  </T>
                  {item.email && item.name ? (
                    <T size={13} color={colors.sub} numberOfLines={1}>
                      {item.email}
                    </T>
                  ) : null}
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </Sheet>
  );
}

// ── One sent notification ───────────────────────────────────────────────────

type BroadcastSheetProps = { row: Broadcast | null; visible: boolean; onClose: () => void; onChanged: () => void };

/** A sent notification: read it, correct it for everyone who received it, or revoke it. */
export function BroadcastSheet({ row, visible, onClose, onChanged }: BroadcastSheetProps) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [priority, setPriority] = useState<Priority>('normal');
  const [busy, setBusy] = useState<'save' | 'revoke' | null>(null);

  useResetOn(visible && row ? row.id : null, () => {
    setTitle(row?.title ?? '');
    setBody(row?.body ?? '');
    setPriority(row?.priority ?? 'normal');
  });

  if (!row) return null;
  const status = broadcastStatus(row);
  const editable = status !== 'revoked';
  const changed = title.trim() !== (row.title ?? '') || body.trim() !== (row.body ?? '') || priority !== (row.priority ?? 'normal');
  const valid = title.trim().length > 0 && body.trim().length > 0;
  const anyBusy = busy !== null;

  const save = async () => {
    setBusy('save');
    try {
      await patchBroadcast(row.id, { title: title.trim(), body: body.trim(), priority });
      toast.success('Notification updated for everyone who received it.');
      onChanged();
      onClose();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not update the notification.'));
    } finally {
      setBusy(null);
    }
  };

  const revoke = async () => {
    if (!(await confirm('Revoke this notification?', `“${row.title || 'Notification'}” is removed from every inbox it was sent to. This cannot be undone.`, 'Revoke', true))) return;
    setBusy('revoke');
    try {
      const out = await revokeBroadcast(row.id);
      toast.success(`Removed from ${out?.removedCount ?? 0} inbox${out?.removedCount === 1 ? '' : 'es'}.`);
      onChanged();
      onClose();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not revoke the notification.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={anyBusy ? () => {} : onClose}
      title={row.type === 'maintenance' ? 'Maintenance notice' : 'Broadcast'}
      footer={
        editable ? (
          <>
            <Button text="Save changes" height={52} loading={busy === 'save'} disabled={anyBusy || !changed || !valid} onPress={save} />
            <Button text="Revoke" kind="danger" height={48} loading={busy === 'revoke'} disabled={anyBusy} onPress={revoke} />
          </>
        ) : undefined
      }
    >
      <View>
        <KV k="Status" v={titleCase(status)} color={status === 'active' ? colors.green : colors.sub} />
        <KV k="Sent" v={dateTime(broadcastSentAt(row)) || 'Unknown'} />
        <KV k="Recipients" v={row.recipientCount ?? 'Unknown'} />
        <KV k="Expires" v={row.expiresAt ? dateTime(row.expiresAt) : 'Never'} last />
      </View>
      {editable ? (
        <>
          <Field label="Title" value={title} onChangeText={setTitle} maxLength={TITLE_MAX} editable={!anyBusy} error={title.trim() ? null : 'Enter a title.'} />
          <Field label="Message" value={body} onChangeText={setBody} maxLength={BODY_MAX} multiline editable={!anyBusy} error={body.trim() ? null : 'Enter a message.'} />
          <View style={{ gap: 6 }}>
            <T size={14} weight="500" color={colors.textDim}>
              Priority
            </T>
            <Segmented options={PRIORITIES} value={priority} onChange={setPriority} />
          </View>
        </>
      ) : (
        <View style={{ gap: 6 }}>
          <MiniLabel>Message</MiniLabel>
          <T size={17} weight="600">
            {row.title || 'Untitled'}
          </T>
          <T size={15} lh={1.4} color={colors.textDim}>
            {row.body || 'No message.'}
          </T>
        </View>
      )}
    </Sheet>
  );
}
