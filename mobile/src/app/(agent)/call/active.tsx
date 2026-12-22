import { useEffect, useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Check, FileText, Grip, Mic, MicOff, Pause, PencilLine, PhoneOff, Play, Volume2 } from 'lucide-react-native';
import { colors, fontFor } from '@/theme';
import { Sheet, T } from '@/components/ui';
import { money, timer } from '@/lib/format';
import { useDialer } from '@/store/dialer';
import { toast } from '@/store/toast';
import { hangUp, sendDigits, toggleHold, toggleMute, toggleSpeaker } from '@/services/voice/session';
import { callSubtitle, callTitle, useElapsed } from '@/features/call/parts';
import { useCallNotes } from '@/features/call/callNotes';
import { scriptPreviewFor } from '@/features/scripts/data';

const KEYS: [string, string][] = [
  ['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'], ['*', ''], ['0', '+'], ['#', ''],
];

type Panel = null | 'keypad' | 'script' | 'notes';

/** In-call screen: timer, buffer countdown, mute / keypad / speaker / hold / script / notes, end call. */
export default function ActiveCall() {
  const insets = useSafeAreaInsets();
  const { call, campaign, muted, held, route, reconnecting } = useDialer();
  const seconds = useElapsed(call?.connectedAt);
  const [panel, setPanel] = useState<Panel>(null);
  const [digits, setDigits] = useState('');
  const [ending, setEnding] = useState(false);
  const notes = useCallNotes();
  const script = useMemo(() => scriptPreviewFor(campaign?.id ?? null), [campaign?.id]);

  // Keep the screen on during a call. Best effort: some browsers refuse a wake lock.
  useEffect(() => {
    activateKeepAwakeAsync('call').catch(() => {});
    return () => {
      deactivateKeepAwake('call').catch(() => {});
    };
  }, []);

  const beginNotes = notes.begin;
  useEffect(() => {
    if (call?.sid) beginNotes(call.sid);
  }, [call?.sid, beginNotes]);

  if (!call) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  const buffer = campaign?.buffer ?? 0;
  const inBuffer = seconds < buffer;
  const speaker = route === 'speaker';
  const guard = (fn: () => Promise<void>) => () => fn().catch((err: Error) => toast.error(err.message || 'That did not work. Try again.'));

  const press = (digit: string) => {
    setDigits((d) => (d + digit).slice(-18));
    sendDigits(digit).catch(() => {});
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 16, paddingHorizontal: 24, paddingBottom: Math.max(insets.bottom, 12) + 16, alignItems: 'center', justifyContent: 'space-between' }}>
      <View style={{ alignItems: 'center', gap: 8 }}>
        {held ? (
          <StatusPill text="On hold" fg={colors.yellow} bg="rgba(255,207,51,0.16)" square />
        ) : reconnecting ? (
          <StatusPill text="Reconnecting…" fg={colors.yellow} bg="rgba(255,207,51,0.16)" />
        ) : (
          <StatusPill text="Connected" fg={colors.green} bg={colors.greenDim} />
        )}
        <T size={64} weight="600" tabular accessibilityLabel={`Call time ${timer(seconds)}`} style={{ marginTop: 6 }}>
          {timer(seconds)}
        </T>
        <T size={20} weight="600" center accessibilityRole="header">
          {callTitle(campaign?.label, call.lead)}
        </T>
        <T size={15} color={colors.sub} center>
          {callSubtitle(call.from, call.lead)}
        </T>
      </View>

      {campaign ? (
        inBuffer ? (
          <View accessibilityRole="alert" style={{ alignSelf: 'stretch', backgroundColor: '#1c1808', borderWidth: 1, borderColor: 'rgba(255,207,51,0.3)', borderRadius: 18, paddingVertical: 14, paddingHorizontal: 16, gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <T size={16} weight="600" color={colors.yellow} tabular>
                Buffer · {buffer - seconds} sec left
              </T>
              <T size={14} color={colors.textDim}>
                No charge yet
              </T>
            </View>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.yellow, width: `${Math.min(100, (seconds / Math.max(1, buffer)) * 100)}%` }} />
            </View>
            <T size={14} color={colors.textDim} lh={1.4}>
              Ask for their state now. Hang up before the buffer ends if you're not licensed there.
            </T>
          </View>
        ) : (
          <View style={{ alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#111a11', borderWidth: 1, borderColor: 'rgba(37,244,37,0.28)', borderRadius: 18, paddingVertical: 14, paddingHorizontal: 16 }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(37,244,37,0.16)', alignItems: 'center', justifyContent: 'center' }}>
              <Check size={20} color={colors.green} />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <T size={16} weight="600">
                Billable call · {money(campaign.price)}
              </T>
              <T size={14} color="#c9c7c7" lh={1.35}>
                Past the {buffer} sec buffer. Charged to your wallet when the call ends.
              </T>
            </View>
          </View>
        )
      ) : null}

      <View style={{ alignSelf: 'stretch', gap: 18 }}>
        <View style={{ flexDirection: 'row' }}>
          <Control label={muted ? 'Unmute' : 'Mute'} active={muted} onPress={guard(toggleMute)} icon={muted ? MicOff : Mic} />
          <Control label="Keypad" onPress={() => setPanel('keypad')} icon={Grip} />
          <Control label="Speaker" active={speaker} onPress={guard(toggleSpeaker)} icon={Volume2} />
        </View>
        <View style={{ flexDirection: 'row' }}>
          <Control label={held ? 'Resume' : 'Hold'} active={held} activeColor={colors.yellow} onPress={guard(toggleHold)} icon={held ? Play : Pause} />
          <Control label="Script" onPress={() => setPanel('script')} icon={FileText} />
          <Control label="Notes" onPress={() => setPanel('notes')} icon={PencilLine} dot={notes.text.trim().length > 0} />
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="End call"
        disabled={ending}
        onPress={() => {
          setEnding(true);
          hangUp().finally(() => setEnding(false));
        }}
        style={({ pressed }) => ({ alignSelf: 'stretch', height: 64, borderRadius: 32, backgroundColor: colors.redButton, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, opacity: ending ? 0.6 : pressed ? 0.85 : 1 })}
      >
        <PhoneOff size={24} color={colors.text} />
        <T size={18} weight="600">
          End call
        </T>
      </Pressable>

      <Sheet visible={panel === 'keypad'} onClose={() => setPanel(null)} title="Keypad" scroll={false}>
        <T size={30} weight="500" center tabular numberOfLines={1} style={{ height: 40 }} accessibilityLabel={digits ? `Entered ${digits.split('').join(' ')}` : 'No digits entered'}>
          {digits || ' '}
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 }}>
          {KEYS.map(([digit, sub]) => (
            <View key={digit} style={{ width: '33.33%', alignItems: 'center' }}>
              <Pressable accessibilityRole="button" accessibilityLabel={digit === '*' ? 'Star' : digit === '#' ? 'Pound' : digit} onPress={() => press(digit)} style={({ pressed }) => ({ width: 76, height: 68, borderRadius: 34, backgroundColor: pressed ? '#3a3a3a' : '#262626', alignItems: 'center', justifyContent: 'center' })}>
                <T size={26} weight="500">
                  {digit}
                </T>
                {sub ? (
                  <T size={11} weight="500" color={colors.sub}>
                    {sub}
                  </T>
                ) : null}
              </Pressable>
            </View>
          ))}
        </View>
      </Sheet>

      <Sheet visible={panel === 'script'} onClose={() => setPanel(null)} title={script.title}>
        {script.paragraphs.length === 0 ? (
          <T size={15} color={colors.sub} lh={1.5}>
            No script is set up for this campaign. Open Script from the More tab to choose one.
          </T>
        ) : (
          script.paragraphs.map((p, i) => (
            <T key={i} size={16} lh={1.5} color="#e4e2e2">
              {p}
            </T>
          ))
        )}
      </Sheet>

      <Sheet visible={panel === 'notes'} onClose={() => setPanel(null)} title="Call notes" scroll={false}>
        <TextInput
          accessibilityLabel="Call notes"
          value={notes.text}
          onChangeText={notes.setText}
          multiline
          autoFocus
          placeholder="Anything worth remembering about this caller…"
          placeholderTextColor="#6f6c6c"
          selectionColor={colors.green}
          style={{ minHeight: 160, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.bg, color: colors.text, fontSize: 16, fontFamily: fontFor('400'), textAlignVertical: 'top' }}
        />
        <T size={13} color={colors.sub}>
          Saved to your Notes when you log the call outcome.
        </T>
      </Sheet>
    </View>
  );
}

function StatusPill({ text, fg, bg, square }: { text: string; fg: string; bg: string; square?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 32, paddingHorizontal: 14, borderRadius: 16, backgroundColor: bg }}>
      <View style={{ width: 8, height: 8, borderRadius: square ? 2 : 4, backgroundColor: fg }} />
      <T size={14} weight="600" color={fg}>
        {text}
      </T>
    </View>
  );
}

function Control({ label, icon: Icon, onPress, active, activeColor = colors.text, dot }: { label: string; icon: typeof Mic; onPress: () => void; active?: boolean; activeColor?: string; dot?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!active }} onPress={onPress} style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 8, opacity: pressed ? 0.75 : 1 })}>
      <View style={{ width: 68, height: 68, borderRadius: 34, backgroundColor: active ? activeColor : colors.soft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={26} color={active ? colors.onGreen : colors.text} />
        {dot ? <View style={{ position: 'absolute', top: 14, right: 16, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.green }} /> : null}
      </View>
      <T size={14} weight="500">
        {label}
      </T>
    </Pressable>
  );
}
