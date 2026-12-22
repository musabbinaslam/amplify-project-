import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Pause, Play, Search } from 'lucide-react-native';
import { colors, fontFor } from '@/theme';
import { Avatar, Button, Field, Sheet, T } from '@/components/ui';
import { clock } from '@/lib/format';
import { recordingPlaybackUrl, recordingSidOf } from '@/lib/recording';
import type { RecordingPlayer } from './useRecordingPlayer';

/** Back for admin sub-pages opened from the More tab or a deep link. */
export const backToAdmin = () => (router.canGoBack() ? router.back() : router.replace('/admin/more'));

export const MIN_NOTE = 10;

/**
 * Runs `reset` while rendering whenever `key` changes to a new non-null value.
 * Form sheets use it to start clean each time they open, without an effect.
 */
export function useResetOn(key: string | null, reset: () => void) {
  const [seen, setSeen] = useState<string | null>(null);
  if (key !== seen) {
    setSeen(key);
    if (key !== null) reset();
  }
}

/** Card shell used by the review queues (borderless, as in the design). */
export function ReviewCard({ children, gap = 10 }: { children: ReactNode; gap?: number }) {
  return <View style={{ backgroundColor: colors.card, borderRadius: 20, paddingVertical: 14, paddingHorizontal: 16, gap }}>{children}</View>;
}

/** Avatar, name and one line of facts, with an optional trailing element. */
export function PersonHead({ name, meta, trail }: { name: string; meta?: string; trail?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Avatar name={name} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={16} weight="600" numberOfLines={1}>
          {name}
        </T>
        {meta ? (
          <T size={14} color={colors.sub} tabular numberOfLines={1}>
            {meta}
          </T>
        ) : null}
      </View>
      {trail}
    </View>
  );
}

export function MiniLabel({ children }: { children: string }) {
  return (
    <T size={12} weight="500" color={colors.label} upper>
      {children}
    </T>
  );
}

type Recorded = { recordingSid?: string | null; recordingUrl?: string | null };

/** Round play / pause button for one call recording. Renders nothing when the call has none. */
export function PlayButton({ player, id, row, filled = true }: { player: RecordingPlayer; id: string; row: Recorded; filled?: boolean }) {
  if (!recordingSidOf(row)) return null;
  const active = player.activeKey === id;
  const busy = active && player.loading && !player.playing;
  const playing = active && player.playing;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={playing ? 'Pause recording' : 'Play recording'}
      accessibilityState={{ busy }}
      onPress={() => player.toggle(id, () => recordingPlaybackUrl(row))}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, backgroundColor: filled ? colors.avatar : 'transparent', alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
    >
      {busy ? <ActivityIndicator color={colors.text} /> : playing ? <Pause size={18} color={colors.text} /> : <Play size={18} color={colors.text} />}
    </Pressable>
  );
}

/** "0:07 / 0:14" while a clip is loaded, otherwise the fallback text. */
export function playbackText(player: RecordingPlayer, id: string, fallback: string) {
  if (player.activeKey !== id) return fallback;
  if (player.loading && !player.playing && player.position === 0) return 'Loading recording…';
  return `${clock(player.position)} / ${clock(player.length)}`;
}

type NoteSheetProps = {
  visible: boolean;
  title: string;
  /** Says what happens when the admin confirms. */
  detail: string;
  label: string;
  placeholder: string;
  confirmText: string;
  danger?: boolean;
  /** Zero makes the note optional. */
  min?: number;
  max?: number;
  busy?: boolean;
  onClose: () => void;
  onSubmit: (note: string) => void;
};

/** Bottom sheet that collects the note the backend requires for a review decision. */
export function NoteSheet({ visible, title, detail, label, placeholder, confirmText, danger, min = MIN_NOTE, max = 500, busy, onClose, onSubmit }: NoteSheetProps) {
  const [note, setNote] = useState('');
  useResetOn(visible ? 'open' : null, () => setNote(''));
  const trimmed = note.trim();
  const short = trimmed.length < min;
  return (
    <Sheet
      visible={visible}
      onClose={busy ? () => {} : onClose}
      title={title}
      footer={<Button text={confirmText} kind={danger ? 'danger' : 'primary'} height={52} disabled={short} loading={busy} onPress={() => onSubmit(trimmed)} />}
    >
      <T size={15} color={colors.sub} lh={1.4}>
        {detail}
      </T>
      <Field
        label={label}
        placeholder={placeholder}
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={max}
        editable={!busy}
        hint={min > 0 ? (short ? `At least ${min} characters (${trimmed.length}/${min}).` : undefined) : 'Optional.'}
      />
    </Sheet>
  );
}

/** Search box with a leading icon (design: 50 px tall, 14 px radius). */
export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (text: string) => void; placeholder: string }) {
  return (
    <View style={{ justifyContent: 'center' }}>
      <TextInput
        accessibilityLabel={placeholder}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="#6f6c6c"
        selectionColor={colors.green}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        style={{ height: 50, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.lineStrong, color: colors.text, fontSize: 16, fontFamily: fontFor('400'), paddingLeft: 44, paddingRight: 16 }}
      />
      <View pointerEvents="none" style={{ position: 'absolute', left: 14 }}>
        <Search size={18} color={colors.label} />
      </View>
    </View>
  );
}

/** Check row that replaces a card once its decision is saved. */
export function DoneRow({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, backgroundColor: colors.card }}>
      <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.greenDim, alignItems: 'center', justifyContent: 'center' }}>{icon}</View>
      <T size={15} style={{ flex: 1 }} numberOfLines={2}>
        {text}
      </T>
    </View>
  );
}

/** Previous / next pager for server-paged queues. */
export function Pager({ page, totalPages, onPage, busy }: { page: number; totalPages: number; onPage: (next: number) => void; busy?: boolean }) {
  if (totalPages <= 1) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Button text="Previous" kind="ghost" height={44} disabled={busy || page <= 1} onPress={() => onPage(page - 1)} style={{ flex: 1 }} />
      <T size={14} color={colors.sub} tabular>
        {page} / {totalPages}
      </T>
      <Button text="Next" kind="ghost" height={44} disabled={busy || page >= totalPages} onPress={() => onPage(page + 1)} style={{ flex: 1 }} />
    </View>
  );
}
