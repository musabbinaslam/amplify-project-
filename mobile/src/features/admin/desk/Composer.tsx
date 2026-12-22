import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Platform, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowUp, FileText, Image as ImageIcon, Paperclip, X } from 'lucide-react-native';
import { colors, fontFor } from '@/theme';
import { Bubble, ListRow, Sheet, T } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { toast } from '@/store/toast';
import { MAX_FILES, MAX_TEXT, uploadMedia, type Media, type PickedFile } from './api';
import { pickDocument, pickPhoto } from './files';

type Draft = { key: string; name: string; media?: Media };

type Props = {
  conversationId: string;
  /** Resolves true when the message was accepted, so the draft can be cleared. */
  onSend: (text: string, attachments: Media[]) => Promise<boolean>;
  onTyping?: (typing: boolean) => void;
  placeholder?: string;
};

/** Reply box: text, up to five attachments (uploaded as soon as they are picked), send. */
export function Composer({ conversationId, onSend, onTyping, placeholder = 'Type your reply…' }: Props) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // With the keyboard up the home-indicator inset is already covered, so drop it.
  const [keyboardUp, setKeyboardUp] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardUp(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardUp(false));
    return () => {
      show.remove();
      hide.remove();
      if (typingTimer.current) clearTimeout(typingTimer.current);
    };
  }, []);

  const uploading = drafts.some((d) => !d.media);
  const ready = drafts.flatMap((d) => (d.media ? [d.media] : []));
  const canSend = !sending && !uploading && (text.trim().length > 0 || ready.length > 0);

  const onChange = (next: string) => {
    setText(next);
    if (!onTyping) return;
    onTyping(true);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => onTyping(false), 1200);
  };

  const attach = async (pick: () => Promise<PickedFile | null>) => {
    setMenuOpen(false);
    // iOS cannot present the system picker while the sheet is still sliding away.
    // Browsers are the opposite: the file dialog must open in the same tap.
    if (Platform.OS !== 'web') await new Promise((resolve) => setTimeout(resolve, Platform.OS === 'ios' ? 450 : 50));
    let file: PickedFile | null;
    try {
      file = await pick();
    } catch {
      toast.error('Could not open the picker on this device.');
      return;
    }
    if (!file) return;
    const picked = file;
    const key = `${Date.now()}-${picked.name}`;
    setDrafts((cur) => [...cur, { key, name: picked.name }]);
    try {
      const media = await uploadMedia(conversationId, picked);
      setDrafts((cur) => cur.map((d) => (d.key === key ? { ...d, media } : d)));
    } catch (err) {
      setDrafts((cur) => cur.filter((d) => d.key !== key));
      toast.error(errorMessage(err, 'Could not upload this file.'));
    }
  };

  const send = async () => {
    if (!canSend) return;
    const body = text.trim();
    setSending(true);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    onTyping?.(false);
    // Clear first so the keyboard stays usable; restore the draft if the send fails.
    setText('');
    setDrafts([]);
    const ok = await onSend(body, ready);
    if (!ok) {
      setText(body);
      setDrafts(ready.map((media) => ({ key: media.id, name: media.name, media })));
    }
    setSending(false);
  };

  const full = drafts.length >= MAX_FILES;

  return (
    <View style={{ paddingHorizontal: 14, paddingTop: 8, paddingBottom: keyboardUp ? 10 : Math.max(insets.bottom, 10), gap: 8, backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: colors.lineSoft }}>
      {drafts.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {drafts.map((d) => (
            <View key={d.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, maxWidth: '100%', paddingLeft: 12, borderRadius: 12, backgroundColor: colors.card2 }}>
              {d.media ? <FileText size={16} color={colors.textDim} /> : <ActivityIndicator size="small" color={colors.sub} />}
              <T size={14} numberOfLines={1} style={{ flexShrink: 1, maxWidth: 170 }}>
                {d.name}
              </T>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${d.name}`} onPress={() => setDrafts((cur) => cur.filter((x) => x.key !== d.key))} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <X size={16} color={colors.sub} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Attach file"
          accessibilityState={{ disabled: full }}
          disabled={full || sending}
          onPress={() => setMenuOpen(true)}
          style={{ width: 44, height: 48, alignItems: 'center', justifyContent: 'center', opacity: full ? 0.4 : 1 }}
        >
          <Paperclip size={22} color={colors.text} />
        </Pressable>
        <TextInput
          accessibilityLabel="Message"
          value={text}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor="#6f6c6c"
          selectionColor={colors.green}
          multiline
          maxLength={MAX_TEXT}
          style={{ flex: 1, minHeight: 48, maxHeight: 132, paddingHorizontal: 16, paddingTop: 13, paddingBottom: 13, borderRadius: 24, backgroundColor: colors.card, color: colors.text, fontSize: 16, fontFamily: fontFor('400'), textAlignVertical: 'center' }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send"
          accessibilityState={{ disabled: !canSend, busy: sending }}
          disabled={!canSend}
          onPress={send}
          style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center', opacity: !canSend ? 0.4 : pressed ? 0.8 : 1 })}
        >
          {sending ? <ActivityIndicator color={colors.onGreen} /> : <ArrowUp size={22} color={colors.onGreen} strokeWidth={2.5} />}
        </Pressable>
      </View>

      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)} title="Attach" scroll={false}>
        <View>
          <ListRow lead={<Bubble icon={ImageIcon} tone="neutral" />} title="Photo" meta="From your photo library" onPress={() => attach(pickPhoto)} />
          <ListRow lead={<Bubble icon={FileText} tone="neutral" />} title="File" meta="PDF, audio, document or spreadsheet, up to 10 MB" last onPress={() => attach(pickDocument)} />
        </View>
      </Sheet>
    </View>
  );
}
