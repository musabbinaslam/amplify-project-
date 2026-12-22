import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { NotebookPen, Plus } from 'lucide-react-native';
import { colors } from '@/theme';
import { Button, EmptyState, ErrorState, Loading, Screen, T, TopBar } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { toast } from '@/store/toast';
import { IconButton } from '@/features/profile/kit';
import { createNote, noteBody, noteDay, useNotes } from '@/features/notes/api';

/** Notes list. Notes typed during a call are saved here as well. */
export default function NotesScreen() {
  const notes = useNotes();
  const [creating, setCreating] = useState(false);

  const add = async () => {
    setCreating(true);
    try {
      const note = await createNote();
      router.push(`/notes/${note.id}`);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not create a note. Try again.'));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Screen gap={12} onRefresh={() => notes.refetch()} refreshing={notes.isRefetching}>
      <TopBar title="Notes" right={<IconButton icon={Plus} label="New note" filled disabled={creating} onPress={add} />} />

      {notes.isLoading ? (
        <Loading label="Loading notes" />
      ) : notes.isError && !notes.data ? (
        <ErrorState message={errorMessage(notes.error)} onRetry={() => notes.refetch()} />
      ) : !notes.data?.length ? (
        <EmptyState icon={NotebookPen} title="No notes yet" body="Keep callbacks, objections and reminders here. Notes you type during a call are saved here too." action={<Button text="New note" height={48} loading={creating} onPress={add} />} />
      ) : (
        notes.data.map((note) => {
          const preview = noteBody(note).replace(/\s+/g, ' ').trim();
          return (
            <Pressable
              key={note.id}
              accessibilityRole="button"
              accessibilityLabel={`${note.title || 'Untitled note'}, ${noteDay(note.updatedAt)}`}
              onPress={() => router.push(`/notes/${note.id}`)}
              style={({ pressed }) => ({ backgroundColor: colors.card, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16, gap: 4, opacity: pressed ? 0.75 : 1 })}
            >
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
                <T size={16} weight="600" numberOfLines={1} style={{ flex: 1 }}>
                  {note.title || 'Untitled note'}
                </T>
                <T size={13} color={colors.sub}>
                  {noteDay(note.updatedAt)}
                </T>
              </View>
              <T size={14} color={colors.sub} lh={1.4} numberOfLines={2}>
                {preview || 'Empty note'}
              </T>
            </Pressable>
          );
        })
      )}
    </Screen>
  );
}
