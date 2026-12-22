import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, View } from 'react-native';
import { FileText, Pause, Play } from 'lucide-react-native';
import { colors } from '@/theme';
import { Avatar, T } from '@/components/ui';
import { withToken } from '@/lib/api';
import { clock } from '@/lib/format';
import { toast } from '@/store/toast';
import type { RecordingPlayer } from '@/features/admin/review/useRecordingPlayer';
import { customerName, isStaffRole, type Conversation, type Media, type Message } from './api';

/** "now", "6m", "3h", "2d", then "Mar 4": compact enough for a list row. */
export function shortAgo(iso?: string | null) {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86_400) return `${Math.floor(s / 86_400)}d`;
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export const needsReply = (c: Conversation) => c.status !== 'closed' && c.lastSenderRole === 'user';

/** Inbox row: who, last message, how long ago, and whether the customer is waiting on us. */
export function ConversationRow({ c, myUid, last, onPress }: { c: Conversation; myUid?: string; last?: boolean; onPress: () => void }) {
  const name = customerName(c);
  const unread = Number(c.unreadForSupport || 0);
  const waiting = needsReply(c);
  const prefix = isStaffRole(c.lastSenderRole) ? (c.lastStaffId && c.lastStaffId === myUid ? 'You: ' : 'Support: ') : '';
  const state = c.status === 'closed' ? 'closed' : unread > 0 ? `${unread} unread` : waiting ? 'needs reply' : 'replied';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${state}. ${c.lastMessagePreview ?? ''}`}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, opacity: pressed ? 0.7 : 1, ...(last ? null : { borderBottomWidth: 1, borderBottomColor: colors.lineSoft }) })}
    >
      <Avatar name={name} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={16} weight="600" numberOfLines={1}>
          {name}
        </T>
        <T size={14} color={unread > 0 ? colors.textDim : colors.sub} weight={unread > 0 ? '500' : '400'} numberOfLines={1}>
          {prefix}
          {c.lastMessagePreview || 'No messages yet'}
        </T>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <T size={13} color={colors.sub} tabular>
          {shortAgo(c.lastMessageAt)}
        </T>
        {unread > 0 ? (
          <View style={{ minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 10, backgroundColor: colors.yellow, alignItems: 'center', justifyContent: 'center' }}>
            <T size={12} weight="700" color={colors.onGreen} tabular>
              {unread > 9 ? '9+' : unread}
            </T>
          </View>
        ) : waiting ? (
          <View accessibilityLabel="Needs reply" style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colors.yellow }} />
        ) : null}
      </View>
    </Pressable>
  );
}

/** Server media needs the staff token in the URL; a file still on this device does not. */
const mediaUrl = (url: string) => (/^(file|blob|data|content|ph):/.test(url) ? Promise.resolve(url) : withToken(url));

async function openMedia(media: Media) {
  try {
    await Linking.openURL(await mediaUrl(media.url));
  } catch {
    toast.error('Could not open this attachment.');
  }
}

const sizeLabel = (bytes?: number) => (!bytes ? '' : bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** Chat images are private: the URL only works with the staff member's token in it. */
function ChatImage({ media }: { media: Media }) {
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const source = media.thumbUrl || media.url;
  useEffect(() => {
    let alive = true;
    mediaUrl(source)
      .then((url) => alive && setUri(url))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [source]);
  if (failed) return <FileChip media={media} />;
  return (
    <Pressable accessibilityRole="imagebutton" accessibilityLabel={`Open photo ${media.name}`} onPress={() => openMedia(media)} style={{ width: 220, height: 160, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.card2, alignItems: 'center', justifyContent: 'center' }}>
      {uri ? <Image source={{ uri }} resizeMode="cover" onError={() => setFailed(true)} style={{ width: 220, height: 160 }} /> : <ActivityIndicator color={colors.sub} />}
    </Pressable>
  );
}

function FileChip({ media }: { media: Media }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open file ${media.name}`}
      onPress={() => openMedia(media)}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, maxWidth: 260, paddingHorizontal: 12, borderRadius: 14, backgroundColor: colors.card2, opacity: pressed ? 0.7 : 1 })}
    >
      <FileText size={18} color={colors.textDim} />
      <View style={{ flexShrink: 1 }}>
        <T size={14} weight="500" numberOfLines={1}>
          {media.name || 'Attachment'}
        </T>
        {media.size ? (
          <T size={12} color={colors.sub}>
            {sizeLabel(media.size)}
          </T>
        ) : null}
      </View>
    </Pressable>
  );
}

function VoiceNote({ media, player }: { media: Media; player: RecordingPlayer }) {
  const key = `media:${media.id}`;
  const active = player.activeKey === key;
  const playing = active && player.playing;
  const busy = active && player.loading && !player.playing;
  const total = media.durationMs ? media.durationMs / 1000 : active ? player.length : 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingRight: 14, paddingLeft: 2, borderRadius: 24, backgroundColor: colors.card2 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={playing ? 'Pause voice message' : 'Play voice message'}
        onPress={() => player.toggle(key, () => mediaUrl(media.url))}
        style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.avatar, alignItems: 'center', justifyContent: 'center' }}
      >
        {busy ? <ActivityIndicator color={colors.text} /> : playing ? <Pause size={18} color={colors.text} /> : <Play size={18} color={colors.text} />}
      </Pressable>
      <T size={14} tabular>
        Voice message{total || active ? ` · ${active ? `${clock(player.position)} / ` : ''}${clock(total)}` : ''}
      </T>
    </View>
  );
}

const timeOf = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
};

/** One chat message. Staff replies sit on the right in green, as in the agent's own chat. */
export function MessageBubble({ m, myUid, player }: { m: Message; myUid?: string; player: RecordingPlayer }) {
  const staff = isStaffRole(m.senderRole);
  const who = staff ? (m.senderId && m.senderId === myUid ? 'You' : m.senderName || (m.senderRole === 'admin' ? 'Admin' : 'Support')) : null;
  const footer = [who, m.pending ? 'Sending…' : timeOf(m.createdAt)].filter(Boolean).join(' · ');
  return (
    <View style={{ alignItems: staff ? 'flex-end' : 'flex-start', gap: 4, opacity: m.pending ? 0.6 : 1 }}>
      {(m.attachments ?? []).map((a) => (a.kind === 'image' ? <ChatImage key={a.id} media={a} /> : a.kind === 'audio' ? <VoiceNote key={a.id} media={a} player={player} /> : <FileChip key={a.id} media={a} />))}
      {m.text ? (
        <View
          style={{
            maxWidth: '86%',
            paddingVertical: 10,
            paddingHorizontal: 14,
            backgroundColor: staff ? colors.green : colors.card2,
            borderTopLeftRadius: 18,
            borderTopRightRadius: 18,
            borderBottomLeftRadius: staff ? 18 : 4,
            borderBottomRightRadius: staff ? 4 : 18,
          }}
        >
          <T size={16} lh={1.35} color={staff ? colors.onGreen : colors.text} selectable>
            {m.text}
          </T>
        </View>
      ) : null}
      <T size={12} color={colors.label}>
        {footer}
      </T>
    </View>
  );
}

/** "Today", "Yesterday" or a date, shown between messages from different days. */
export function dayLabel(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(new Date()) - start(d)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : null) });
}
