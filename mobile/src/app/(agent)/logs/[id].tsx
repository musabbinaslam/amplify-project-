import { useState, type ComponentType } from 'react';
import { Pressable, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { ChevronDown, CircleAlert, CircleCheck, Clock, Hourglass } from 'lucide-react-native';
import { colors, tones, type Tone } from '@/theme';
import { Button, ErrorState, KV, Label, Loading, Pill, Screen, T, TopBar } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { dispositionLabel } from '@/lib/constants';
import { cents, dateTime, money, timer } from '@/lib/format';
import { recordingSidOf } from '@/lib/recording';
import type { CallLog } from '@/lib/types';
import { ContestSheet } from '@/features/logs/ContestSheet';
import { DispositionSheet } from '@/features/logs/DispositionSheet';
import { RecordingPlayer } from '@/features/logs/RecordingPlayer';
import { CONTEST_WINDOW_HOURS, cachedLog, callBadge, callKind, callerNumber, campaignName, canEditDisposition, contestState, useCallLog } from '@/features/logs/data';

const NOTICE_BG: Record<'green' | 'yellow' | 'red' | 'neutral', string> = { green: '#111a11', yellow: '#1c1808', red: '#1f1310', neutral: colors.card };

function Notice({ tone, icon: Icon, title, body }: { tone: 'green' | 'yellow' | 'red' | 'neutral'; icon: ComponentType<{ size?: number; color?: string }>; title: string; body: string }) {
  const { fg, bg } = tones[tone as Tone];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, backgroundColor: NOTICE_BG[tone], borderWidth: 1, borderColor: colors.line }}>
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={18} color={fg} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T size={16} weight="600">
          {title}
        </T>
        <T size={14} color={colors.textDim} lh={1.4}>
          {body}
        </T>
      </View>
    </View>
  );
}

/** Where the charge stands: contest button, review status, credit, denial, or why it cannot be contested. */
function Contest({ log, onContest }: { log: CallLog; onContest: () => void }) {
  const state = contestState(log);
  if (state.kind === 'open') {
    const occurred = new Date(log.createdAt || log.timestamp || '').getTime();
    const deadline = Number.isNaN(occurred) ? '' : dateTime(occurred + CONTEST_WINDOW_HOURS * 3_600_000);
    return (
      <View style={{ gap: 8 }}>
        <Button text="Contest charge" kind="ghost" onPress={onContest} />
        <T size={13} color={colors.sub} center>
          {deadline ? `Charged in error? You can contest until ${deadline}.` : `Charged in error? You have ${CONTEST_WINDOW_HOURS} hours from the call to contest.`}
        </T>
      </View>
    );
  }
  if (state.kind === 'pending') return <Notice tone="yellow" icon={Hourglass} title="Contest under review" body="We’ll credit your wallet if it’s approved." />;
  if (state.kind === 'credited') {
    const amount = log.refundAmountCents != null ? cents(log.refundAmountCents) : money(log.cost, { cents: true });
    return <Notice tone="green" icon={CircleCheck} title="Charge credited" body={[`${amount} was returned to your wallet.`, log.refundReason].filter(Boolean).join(' ')} />;
  }
  if (state.kind === 'denied') return <Notice tone="red" icon={CircleAlert} title="Contest denied" body={log.contestDenyNote || 'The charge was reviewed and stays as billed.'} />;
  if (state.kind === 'closed') return <Notice tone="neutral" icon={Clock} title="Contest window closed" body={`Charges can be contested for ${CONTEST_WINDOW_HOURS} hours after the call.`} />;
  if (state.kind === 'not_allowed') return <Notice tone="neutral" icon={CircleAlert} title="Not eligible for contest" body="Charges on this campaign are final and cannot be contested." />;
  return null;
}

export default function CallDetail() {
  const { id, at } = useLocalSearchParams<{ id: string; at?: string }>();
  const callId = String(id ?? '');
  const query = useCallLog(callId, at || undefined);
  const [contesting, setContesting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [pulling, setPulling] = useState(false);
  // If the refresh fails, a copy already loaded by a list is still worth showing.
  const log = query.data ?? cachedLog(callId);

  const refresh = async () => {
    setPulling(true);
    await query.refetch();
    setPulling(false);
  };

  if (!log) {
    return (
      <Screen>
        <TopBar title="Call detail" />
        {query.isError ? <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} /> : <Loading label="Loading call" />}
      </Screen>
    );
  }

  const kind = callKind(log);
  const badge = callBadge(log);
  const outcome = dispositionLabel(log.disposition);
  const editable = canEditDisposition(log);
  const cost = Number(log.cost) > 0 ? `${money(log.cost, { cents: true })}${log.refunded ? ' (credited)' : ''}` : '—';
  const billing = log.refunded ? { text: 'Credited', color: colors.cyan } : kind === 'billed' ? { text: 'Billable', color: colors.green } : kind === 'missed' ? { text: 'Missed, not charged', color: colors.text } : { text: 'Under buffer, not charged', color: colors.text };

  return (
    <>
      <Screen gap={16} onRefresh={refresh} refreshing={pulling}>
        <TopBar title="Call detail" />

        <View style={{ gap: 8 }}>
          <T size={24} weight="600" accessibilityRole="header">
            {campaignName(log)}
          </T>
          <T size={15} color={colors.sub}>
            {[dateTime(log.createdAt || log.timestamp), log.type || 'Inbound'].filter(Boolean).join(' · ')}
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Pill text={badge.text} tone={badge.tone} />
            {outcome ? <Pill text={outcome} tone="neutral" /> : null}
          </View>
        </View>

        {recordingSidOf(log) ? (
          <View style={{ gap: 8 }}>
            <Label>Recording</Label>
            <RecordingPlayer key={log.id} log={log} />
          </View>
        ) : null}

        <View style={{ paddingVertical: 4, paddingHorizontal: 16, borderRadius: 20, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }}>
          <KV k="Caller" v={callerNumber(log)} />
          <KV k="Duration" v={kind === 'missed' ? 'Not answered' : timer(Number(log.duration) || 0)} />
          <KV k="Cost" v={cost} />
          <KV k="Billing" v={billing.text} color={billing.color} />
          {editable ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Disposition, ${outcome || 'not set'}. Change`}
              onPress={() => setEditing(true)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 46, opacity: pressed ? 0.7 : 1 })}
            >
              <T size={15} color={colors.sub}>
                Disposition
              </T>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
                <T size={15} weight="500" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {outcome || 'Choose'}
                </T>
                <ChevronDown size={18} color={colors.label} />
              </View>
            </Pressable>
          ) : (
            <KV k="Disposition" v={outcome || '—'} last />
          )}
        </View>

        <Contest log={log} onContest={() => setContesting(true)} />
      </Screen>

      <ContestSheet log={log} visible={contesting} onClose={() => setContesting(false)} />
      {editable ? <DispositionSheet log={log} visible={editing} onClose={() => setEditing(false)} /> : null}
    </>
  );
}
