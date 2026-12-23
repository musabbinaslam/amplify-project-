import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { colors, fontFor } from '@/theme';
import { Button, EmptyState, ErrorState, Loading, Screen, T, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { toast } from '@/store/toast';
import { KeyboardFrame, SaveStatus } from '@/features/profile/kit';
import { NEW_NOTE_TITLE, deleteNote, hasFormatting, noteBody, saveNote, useNotes, type Note } from '@/features/notes/api';

type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

const leave = () => (router.canGoBack() ? router.back() : router.replace('/notes'));

function Header({ state }: { state: SaveState }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', height: 44, marginTop: -4, marginLeft: -8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to notes" onPress={leave} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', height: 44, paddingRight: 12 }}>
        <View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <ChevronLeft size={24} color={colors.text} />
        </View>
        <T size={15} color={colors.sub}>
          Notes
        </T>
      </Pressable>
      <View style={{ flex: 1 }} />
      <SaveStatus state={state} />
    </View>
  );
}

/** Plain-text editor. Saves 1.5 s after typing stops (like the website), on Save, and when leaving. */
function Editor({ note }: { note: Note }) {
  const [initialBody] = useState(() => noteBody(note));
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(initialBody);
  const [state, setState] = useState<SaveState>('idle');
  const [busy, setBusy] = useState<null | 'save' | 'delete'>(null);
  const latest = useRef({ title: note.title, body: initialBody });
  const dirty = useRef(false);
  const bodyTouched = useRef(false);
  const gone = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rich = hasFormatting(note);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    // A deleted note must not be written again: the server's save would recreate it.
    if (!dirty.current || gone.current) return true;
    dirty.current = false;
    setState('saving');
    try {
      await saveNote(note.id, { title: latest.current.title.trim() || NEW_NOTE_TITLE, ...(bodyTouched.current ? { text: latest.current.body } : null) });
      setState(dirty.current ? 'dirty' : 'saved');
      return true;
    } catch {
      dirty.current = true;
      setState('error');
      return false;
    }
  }, [note.id]);

  useEffect(() => () => void flush(), [flush]);

  const edit = (next: { title?: string; body?: string }) => {
    if (next.title !== undefined) setTitle(next.title);
    if (next.body !== undefined) {
      setBody(next.body);
      bodyTouched.current = true;
    }
    latest.current = { ...latest.current, ...next };
    dirty.current = true;
    setState('dirty');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 1500);
  };

  const save = async () => {
    setBusy('save');
    const ok = await flush();
    setBusy(null);
    if (!ok) return toast.error('Could not save the note. Check your connection and try again.');
    toast.success('Note saved');
    leave();
  };

  const remove = async () => {
    if (!(await confirm('Delete this note?', 'This cannot be undone.', 'Delete', true))) return;
    setBusy('delete');
    gone.current = true;
    if (timer.current) clearTimeout(timer.current);
    try {
      await deleteNote(note.id);
      toast.success('Note deleted');
      leave();
    } catch (err) {
      gone.current = false;
      setBusy(null);
      toast.error(errorMessage(err, 'Could not delete the note. Try again.'));
    }
  };

  return (
    <KeyboardFrame>
      <Screen
        gap={12}
        footer={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button text="Delete Note" kind="ghost" style={{ flex: 1 }} loading={busy === 'delete'} disabled={busy !== null} onPress={remove} />
            <Button text="Save Note" style={{ flex: 1 }} loading={busy === 'save'} disabled={busy !== null} onPress={save} />
          </View>
        }
      >
        <Header state={state} />
        <TextInput
          accessibilityLabel="Note title"
          value={title}
          onChangeText={(t) => edit({ title: t })}
          placeholder="Note Title..."
          placeholderTextColor="#6f6c6c"
          selectionColor={colors.green}
          selectTextOnFocus={note.title === NEW_NOTE_TITLE}
          maxLength={100}
          returnKeyType="next"
          style={{ height: 48, padding: 0, fontSize: 24, fontFamily: fontFor('600'), color: colors.text }}
        />
        {rich ? (
          <T size={13} color={colors.sub} lh={1.4}>
            This note has formatting from the website. It shows as plain text here, and editing the text below removes the formatting.
          </T>
        ) : null}
        <TextInput
          accessibilityLabel="Note"
          value={body}
          onChangeText={(t) => edit({ body: t })}
          placeholder="Start typing..."
          placeholderTextColor="#6f6c6c"
          selectionColor={colors.green}
          multiline
          scrollEnabled={false}
          textAlignVertical="top"
          autoFocus={!note.text && !note.textHtml}
          style={{ minHeight: 320, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 16, backgroundColor: colors.card, fontSize: 16, lineHeight: 24, fontFamily: fontFor('400'), color: colors.text }}
        />
      </Screen>
    </KeyboardFrame>
  );
}

/** One note: title and text, with Save and Delete. */
export default function NoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const notes = useNotes();
  const note = notes.data?.find((n) => n.id === id);

  if (note) return <Editor key={note.id} note={note} />;
  return (
    <Screen gap={12}>
      <Header state="idle" />
      {notes.isLoading ? (
        <Loading label="Loading note" />
      ) : notes.isError ? (
        <ErrorState message={errorMessage(notes.error)} onRetry={() => notes.refetch()} />
      ) : (
        <EmptyState title="Note not found" body="It may have been deleted on another device." action={<Button text="Back to notes" kind="soft" height={48} onPress={leave} />} />
      )}
    </Screen>
  );
}
