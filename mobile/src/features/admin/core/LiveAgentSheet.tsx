import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Copy, Trash2 } from 'lucide-react-native';
import { colors } from '@/theme';
import { Banner, Button, KV, Pill, Sheet, T, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { phone as formatPhone, timer } from '@/lib/format';
import { toast } from '@/store/toast';
import { forceRemoveAgent } from './api';
import { copyText } from './CallLogSheet';
import type { LiveAgent, LiveCall } from './types';
import { LONG_CALL_SEC, STATUS_LABEL, STATUS_TONE, VERY_LONG_CALL_SEC, partyLabel, realName, shortSid, statusKey } from './util';

const POOL_LABELS: Record<string, string> = { available: 'Available', busy: 'In call', ringing: 'Ringing', wrap_up: 'Wrap up', reserved: 'Available', unknown: 'Unknown' };

/** Under 10 minutes is normal, 10+ is long (yellow), 20+ needs a look (red). Wrap-up time is not call time. */
export function timerColor(seconds: number, status?: string) {
  if (status === 'WRAP_UP') return colors.sub;
  if (seconds >= VERY_LONG_CALL_SEC) return colors.red;
  if (seconds >= LONG_CALL_SEC) return colors.yellow;
  return colors.text;
}

type Props = { agent: LiveAgent | null; call?: LiveCall | null; seconds?: number | null; campaignName: (id?: string | null) => string; onClose: () => void };

/** Details for one online agent, their current call, and the "force remove" action. */
export function LiveAgentSheet({ agent, call, seconds, campaignName, onClose }: Props) {
  const [removing, setRemoving] = useState(false);
  if (!agent) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;

  const name = realName(agent, call) ?? 'Unnamed agent';
  const key = statusKey(agent.status);
  const states = Array.isArray(agent.licensedStates) ? agent.licensedStates : [];
  const number = agent.phone || call?.phone;

  const remove = async () => {
    const ok = await confirm(`Force remove ${name}?`, 'This takes the agent offline right away and clears their sessions and call state. They are told an admin removed them.', 'Force remove', true);
    if (!ok) return;
    setRemoving(true);
    try {
      await forceRemoveAgent(agent.id);
      toast.success(`${name} was removed from the pool.`);
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setRemoving(false);
    }
  };

  const go = (path: string) => {
    onClose();
    router.push(path as never);
  };

  return (
    <Sheet
      visible
      onClose={removing ? () => {} : onClose}
      title={name}
      footer={
        <>
          <Button text="Open agent profile" kind="ghost" height={52} disabled={removing} onPress={() => go(`/admin/agents/${encodeURIComponent(agent.id)}`)} />
          <Button text="Force remove from pool" kind="danger" height={52} loading={removing} icon={<Trash2 size={18} color={colors.text} />} onPress={remove} />
        </>
      }
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Pill text={STATUS_LABEL[key]} tone={STATUS_TONE[key]} dot />
        {agent.flagged ? <Pill text="Flagged" tone="red" /> : null}
      </View>
      {agent.flagged && agent.flagReason ? <Banner tone="red" text={`Flag reason: ${agent.flagReason}`} /> : null}

      <View>
        <KV k="Campaign" v={campaignName(agent.campaignId)} />
        <KV k="Pool" v={POOL_LABELS[String(agent.pool)] ?? agent.pool ?? 'Not in a pool'} />
        <KV
          k="Phone"
          v={
            number ? (
              <Pressable accessibilityRole="link" accessibilityLabel={`Call ${formatPhone(number)}`} onPress={() => Linking.openURL(`tel:${number}`).catch(() => toast.error('This device cannot place calls.'))} style={{ minHeight: 44, justifyContent: 'center' }}>
                <T size={15} weight="500" color={colors.green}>
                  {formatPhone(number)}
                </T>
              </Pressable>
            ) : (
              'No phone on file'
            )
          }
        />
        <KV k="Licensed states" v={states.length ? `${states.length} · ${states.slice(0, 8).join(', ')}${states.length > 8 ? '…' : ''}` : 'None'} />
        <KV
          k="Agent ID"
          last
          v={
            <Pressable accessibilityRole="button" accessibilityLabel="Copy agent ID" onPress={() => copyText(agent.id, 'Agent ID')} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
              <T size={15} weight="500">
                {shortSid(agent.id)}
              </T>
              <Copy size={16} color={colors.sub} />
            </Pressable>
          }
        />
      </View>

      {call ? (
        <View style={{ padding: 14, borderRadius: 16, backgroundColor: colors.card2 }}>
          <T size={12} weight="500" color={colors.label} upper>
            Current call
          </T>
          <KV k={call.status === 'WRAP_UP' ? 'Since call started' : 'Time on call'} v={seconds != null ? timer(seconds) : '—'} color={timerColor(seconds ?? 0, call.status)} />
          <KV k="From" v={partyLabel(call.from, formatPhone)} />
          <KV k="To" v={partyLabel(call.to, formatPhone)} />
          <KV k="Started" v={call.startedAt ? new Date(call.startedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : 'Unknown'} last={!call.callSid} />
          {call.callSid ? (
            <KV
              k="Call SID"
              last
              v={
                <Pressable accessibilityRole="button" accessibilityLabel="Copy call SID" onPress={() => copyText(call.callSid!, 'Call SID')} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
                  <T size={15} weight="500">
                    {shortSid(call.callSid)}
                  </T>
                  <Copy size={16} color={colors.sub} />
                </Pressable>
              }
            />
          ) : null}
          {call.callSid ? <Button text="Trace this call" kind="soft" height={44} onPress={() => go(`/admin/call-trace?q=${encodeURIComponent(call.callSid!)}`)} /> : null}
        </View>
      ) : null}
    </Sheet>
  );
}
