import { useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Copy, Play } from 'lucide-react-native';
import { colors, type Tone } from '@/theme';
import { Banner, Button, Chip, Field, KV, ListRow, Money, Pill, Sheet, T, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { DISPOSITIONS, dispositionLabel } from '@/lib/constants';
import { cents, dateTime, duration, money, phone } from '@/lib/format';
import { toast } from '@/store/toast';
import { refundCall, setCallDisposition } from './api';
import { RecordingPlayer, hasRecording } from './Recording';
import type { AdminCallLog } from './types';
import { shortSid } from './util';

/** Billable / Answered / Missed, the same three outcomes the website shows. */
export function outcomeOf(log: AdminCallLog): { text: string; tone: Tone } {
  if (log.forceCharged) return { text: 'Force charged', tone: 'yellow' };
  if (log.isBillable) return { text: 'Billable', tone: 'green' };
  if (log.status === 'completed') return { text: 'Answered', tone: 'neutral' };
  return { text: 'Missed', tone: 'red' };
}

const canRefund = (log: AdminCallLog) => Boolean(log.isBillable && Number(log.cost) > 0 && !log.refunded && log.contestStatus !== 'pending' && log.agentId);

export async function copyText(value: string, what: string) {
  try {
    await Clipboard.setStringAsync(value);
    toast.success(`${what} copied`);
  } catch {
    toast.error('Could not copy.');
  }
}

/** One call in a "recent calls" list. */
export function CallLogRow({ log, last, showAgent, onPress }: { log: AdminCallLog; last?: boolean; showAgent?: boolean; onPress: () => void }) {
  const outcome = outcomeOf(log);
  const who = showAgent ? log.agentName || log.agentId : log.campaignLabel || log.campaign;
  const meta = [dateTime(log.createdAt), duration(log.duration), log.refunded ? 'Credited' : outcome.text].filter(Boolean).join(' · ');
  return (
    <ListRow
      title={who || 'Call'}
      meta={meta}
      last={last}
      onPress={onPress}
      accessibilityLabel={`${who || 'Call'}, ${meta}`}
      trail={<Money text={Number(log.cost) > 0 ? money(log.cost, { cents: true }) : '—'} color={log.refunded ? colors.sub : log.isBillable ? colors.text : colors.sub} />}
    />
  );
}

type Props = { log: AdminCallLog | null; onClose: () => void; showAgent?: boolean };

/** Call details with the admin actions the website offers on a call: listen, change the outcome, refund. */
export function CallLogSheet({ log, onClose, showAgent }: Props) {
  const [mode, setMode] = useState<'view' | 'refund' | 'disposition'>('view');
  const [playing, setPlaying] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const logId = log?.id;

  // Start clean whenever a different call is opened.
  const [shownId, setShownId] = useState(logId);
  if (logId !== shownId) {
    setShownId(logId);
    setMode('view');
    setPlaying(false);
    setReason('');
  }

  if (!log) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;

  const outcome = outcomeOf(log);
  const trimmed = reason.trim();

  const submitRefund = async () => {
    if (!log.agentId) return;
    if (!(await confirm('Refund this call?', `${money(log.cost, { cents: true })} goes back to the agent's wallet. This cannot be undone.`, 'Refund', true))) return;
    setBusy(true);
    try {
      const out = await refundCall(log.agentId, log.id, trimmed);
      toast.success(out.refundAmountCents ? `Refunded ${cents(out.refundAmountCents)}. New balance ${cents(out.newBalance)}.` : 'Call refunded.');
      setMode('view');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const pickDisposition = async (value: string) => {
    if (!log.agentId || value === log.disposition) return setMode('view');
    setBusy(true);
    try {
      await setCallDisposition(log.agentId, log.id, value);
      toast.success('Outcome updated.');
      setMode('view');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const title = mode === 'refund' ? 'Refund call' : mode === 'disposition' ? 'Change outcome' : log.campaignLabel || log.campaign || 'Call';

  return (
    <Sheet
      visible
      onClose={busy ? () => {} : onClose}
      title={title}
      footer={
        mode === 'refund' ? (
          <>
            <Button text="Refund call" kind="danger" loading={busy} disabled={trimmed.length < 10} onPress={submitRefund} />
            <Button text="Back" kind="ghost" height={48} disabled={busy} onPress={() => setMode('view')} />
          </>
        ) : mode === 'disposition' ? (
          <Button text="Back" kind="ghost" height={48} disabled={busy} onPress={() => setMode('view')} />
        ) : undefined
      }
    >
      {mode === 'refund' ? (
        <>
          <T size={15} color={colors.textDim} lh={1.4}>
            Credits {money(log.cost, { cents: true })} back to {log.agentName || 'the agent'} and marks the call as refunded.
          </T>
          <Field label="Reason" value={reason} onChangeText={setReason} multiline editable={!busy} maxLength={500} placeholder="Why is this call being refunded?" hint={trimmed.length < 10 ? `At least 10 characters (${trimmed.length}/10).` : undefined} style={{ minHeight: 96 }} />
        </>
      ) : mode === 'disposition' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, opacity: busy ? 0.5 : 1 }}>
          {DISPOSITIONS.map((d) => (
            <Chip key={d.value} text={d.label} selected={log.disposition === d.value} disabled={busy} onPress={() => pickDisposition(d.value)} />
          ))}
        </View>
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Pill text={outcome.text} tone={outcome.tone} />
            {log.refunded ? <Pill text="Credited" tone="green" /> : null}
            {log.contestStatus === 'pending' ? <Pill text="Contest pending" tone="yellow" /> : null}
            {log.contestStatus === 'denied' ? <Pill text="Contest denied" tone="red" /> : null}
          </View>
          <View>
            <KV k="When" v={dateTime(log.createdAt) || 'Unknown'} />
            {showAgent ? <KV k="Agent" v={log.agentName || log.agentId || 'Unknown'} /> : null}
            <KV k="Caller" v={phone(log.from)} />
            <KV k="Duration" v={duration(log.duration)} />
            <KV k="Cost" v={Number(log.cost) > 0 ? money(log.cost, { cents: true }) : 'Not charged'} />
            <KV k="Outcome" v={dispositionLabel(log.disposition) || 'Not set'} last={!log.callSid} />
            {log.callSid ? (
              <KV
                k="Call SID"
                last
                v={
                  <Pressable accessibilityRole="button" accessibilityLabel="Copy call SID" onPress={() => copyText(log.callSid!, 'Call SID')} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
                    <T size={15} weight="500" tabular>
                      {shortSid(log.callSid)}
                    </T>
                    <Copy size={16} color={colors.sub} />
                  </Pressable>
                }
              />
            ) : null}
          </View>
          {log.refunded && log.refundReason ? <Banner tone="green" text={`Refunded: ${log.refundReason}`} /> : null}
          {hasRecording(log) ? (
            playing ? (
              <RecordingPlayer row={log} />
            ) : (
              <Button text="Play recording" kind="ghost" height={52} icon={<Play size={18} color={colors.text} />} onPress={() => setPlaying(true)} />
            )
          ) : (
            <T size={14} color={colors.sub}>
              No recording for this call.
            </T>
          )}
          {log.agentId ? <Button text="Change outcome" kind="soft" height={48} onPress={() => setMode('disposition')} /> : null}
          {canRefund(log) ? <Button text="Refund call" kind="ghost" height={48} onPress={() => setMode('refund')} /> : null}
        </>
      )}
    </Sheet>
  );
}
