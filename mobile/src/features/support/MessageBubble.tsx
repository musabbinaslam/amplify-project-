import { useEffect, useState } from 'react';
import { Image, Linking, Modal, Pressable, View } from 'react-native';
import { Check, CheckCheck, Clock, FileText, Mic, X } from 'lucide-react-native';
import { colors } from '@/theme';
import { T } from '@/components/ui';
import { withToken } from '@/lib/api';
import { toast } from '@/store/toast';
import { receipt, timeOf, type Conversation, type Media, type Message } from './api';
import { fileSize } from './files';

/** Media URLs need the user's token; files sent from this phone use the local copy. */
function useMediaUrl(media: Media, local: string | undefined, thumb: boolean) {
  const remote = (thumb && media.hasThumb && media.thumbUrl) || media.url;
  const [url, setUrl] = useState<string | null>(local ?? null);
  useEffect(() => {
    if (local || !remote) return;
    let live = true;
    withToken(remote)
      .then((signed) => live && setUrl(signed))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [local, remote]);
  return local ?? url;
}

function Photo({ media, local }: { media: Media; local?: string }) {
  const thumb = useMediaUrl(media, local, true);
  const full = useMediaUrl(media, local, false);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="imagebutton" accessibilityLabel={`Photo: ${media.name}. Opens full screen.`} onPress={() => setOpen(true)} style={{ width: 200, height: 150, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.soft }}>
        {thumb ? <Image source={{ uri: thumb }} style={{ width: 200, height: 150 }} resizeMode="cover" /> : null}
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.94)', justifyContent: 'center' }}>
          {full ? <Image source={{ uri: full }} style={{ width: '100%', height: '80%' }} resizeMode="contain" accessibilityLabel={media.name} /> : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Close photo" onPress={() => setOpen(false)} style={{ position: 'absolute', top: 52, right: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' }}>
            <X size={22} color={colors.text} />
          </Pressable>
        </View>
      </Modal>
    </>
  );
}

function FileChip({ media, local, mine }: { media: Media; local?: string; mine: boolean }) {
  const open = async () => {
    try {
      // Prefer the server copy: Android will not hand a private file path to another app.
      await Linking.openURL(media.url ? await withToken(media.url) : (local ?? ''));
    } catch {
      toast.error('Could not open this file.');
    }
  };
  const fg = mine ? colors.onGreen : colors.text;
  const Icon = media.kind === 'audio' ? Mic : FileText;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${media.kind === 'audio' ? 'Voice note' : 'File'}: ${media.name}. Opens it.`}
      disabled={!local && !media.url}
      onPress={open}
      style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12, backgroundColor: mine ? 'rgba(0,0,0,0.12)' : colors.soft, opacity: pressed ? 0.7 : 1 })}
    >
      <Icon size={18} color={fg} />
      <View style={{ flexShrink: 1 }}>
        <T size={14} weight="600" color={fg} numberOfLines={1}>
          {media.kind === 'audio' ? 'Voice note' : media.name}
        </T>
        <T size={12} color={mine ? 'rgba(11,11,11,0.7)' : colors.sub}>
          {[media.kind === 'audio' && media.durationMs ? `${Math.round(media.durationMs / 1000)}s` : '', fileSize(media.size)].filter(Boolean).join(' · ') || 'Tap to open'}
        </T>
      </View>
    </Pressable>
  );
}

const RECEIPT_ICON = { Sending: Clock, Delivered: Check, Read: CheckCheck } as const;

/** One chat message. The agent's are green on the right; staff messages sit on the left. */
export function MessageBubble({ message, mine, conversation, localUris }: { message: Message; mine: boolean; conversation: Conversation | null; localUris: Record<string, string> }) {
  const state = mine ? receipt(message, conversation) : null;
  const Tick = state ? RECEIPT_ICON[state] : null;
  const who = message.senderRole === 'admin' ? 'Admin' : 'Support';
  const corners = mine ? { borderBottomRightRadius: 4 } : { borderBottomLeftRadius: 4 };
  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', gap: 4, opacity: message.pending ? 0.7 : 1 }}>
      <View style={{ maxWidth: '84%', borderRadius: 18, ...corners, backgroundColor: mine ? colors.green : colors.card2, paddingVertical: 10, paddingHorizontal: 14, gap: 8 }}>
        {message.replyTo?.text ? (
          <View style={{ borderLeftWidth: 2, borderLeftColor: mine ? colors.onGreen : colors.green, paddingLeft: 8 }}>
            <T size={13} color={mine ? 'rgba(11,11,11,0.75)' : colors.sub} numberOfLines={2}>
              {message.replyTo.text}
            </T>
          </View>
        ) : null}
        {message.attachments?.map((media) => (media.kind === 'image' ? <Photo key={media.id} media={media} local={localUris[media.id]} /> : <FileChip key={media.id} media={media} local={localUris[media.id]} mine={mine} />))}
        {message.text ? (
          <T size={16} lh={1.35} color={mine ? colors.onGreen : colors.text} selectable>
            {message.text}
          </T>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 }}>
        <T size={12} color={colors.label}>
          {mine ? `${timeOf(message.createdAt)} · ${state}` : `${who} · ${timeOf(message.createdAt)}`}
        </T>
        {Tick ? <Tick size={13} color={state === 'Read' ? colors.green : colors.label} /> : null}
      </View>
    </View>
  );
}
