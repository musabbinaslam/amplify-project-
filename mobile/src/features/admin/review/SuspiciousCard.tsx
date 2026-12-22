import { Pressable, View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { colors } from '@/theme';
import { Avatar, Button, T } from '@/components/ui';
import { phone, timer } from '@/lib/format';
import { recordingSidOf } from '@/lib/recording';
import type { AdminCampaign, FlaggedLog, SuspiciousAgent } from './api';
import { PlayButton, playbackText } from './parts';
import type { RecordingPlayer } from './useRecordingPlayer';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const suspiciousName = (a: SuspiciousAgent) => a.agentName || a.email || a.agentId;

/** "CA…7f2e" keeps a 34-character SID readable on a phone. */
const shortSid = (sid?: string) => (sid && sid.length > 8 ? `${sid.slice(0, 2)}…${sid.slice(-4)}` : sid || 'No SID');

const timeOfDay = (iso?: string | null) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
};

function LogRow({ log, id, player, last }: { log: FlaggedLog; id: string; player: RecordingPlayer; last: boolean }) {
  const hasRecording = Boolean(recordingSidOf(log));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, ...(last ? null : { borderBottomWidth: 1, borderBottomColor: colors.lineSoft }) }}>
      {hasRecording ? <PlayButton player={player} id={id} row={log} filled={false} /> : <View style={{ width: 44 }} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={15} numberOfLines={1} tabular>
          {shortSid(log.callSid)}
        </T>
        <T size={13} color={colors.sub} numberOfLines={1} tabular>
          {hasRecording ? playbackText(player, id, log.from ? phone(log.from) : 'Caller hidden') : 'No recording'}
        </T>
      </View>
      <T size={15} weight="600" color={colors.yellow} tabular>
        {timer(log.duration ?? 0)}
      </T>
      <T size={14} color={colors.sub} tabular style={{ width: 70, textAlign: 'right' }}>
        {timeOfDay(log.timestamp)}
      </T>
    </View>
  );
}

type Props = {
  agent: SuspiciousAgent;
  campaigns: AdminCampaign[];
  expanded: boolean;
  onToggle: () => void;
  player: RecordingPlayer;
  busy: boolean;
  onDismiss: () => void;
  onCharge: () => void;
};

/** One agent with near-buffer drops today: their flagged calls and the two decisions. */
export function SuspiciousCard({ agent, campaigns, expanded, onToggle, player, busy, onDismiss, onCharge }: Props) {
  const logs = agent.flaggedLogs ?? [];
  const drops = Number(agent.suspiciousDropCount || logs.length || 0);
  const first = logs[0];
  const campaign = campaigns.find((c) => c.id === first?.campaign);
  const facts = [first?.campaignLabel || campaign?.label || first?.campaign, campaign ? `${campaign.buffer}s buffer` : null, plural(drops, 'drop')].filter(Boolean).join(' · ');
  const name = suspiciousName(agent);
  return (
    <View style={{ backgroundColor: colors.card, borderRadius: 20, paddingHorizontal: 16, paddingVertical: expanded ? 16 : 8, gap: 10 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${facts}`}
        accessibilityState={{ expanded }}
        onPress={onToggle}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, opacity: pressed ? 0.7 : 1 })}
      >
        <Avatar name={name} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T size={16} weight="600" numberOfLines={1}>
            {name}
          </T>
          <T size={14} color={colors.sub} numberOfLines={1}>
            {facts}
          </T>
        </View>
        {expanded ? <ChevronUp size={20} color={colors.label} /> : <ChevronDown size={20} color={colors.label} />}
      </Pressable>

      {expanded ? (
        <>
          <T size={13} color={colors.sub}>
            {plural(Number(agent.todayCallTotal || 0), 'call')} today{agent.email && agent.email !== name ? ` · ${agent.email}` : ''}
          </T>
          {logs.length ? (
            <View>
              {logs.map((log, i) => (
                <LogRow key={log.id || log.callSid || i} log={log} id={`drop:${agent.agentId}:${log.id || log.callSid || i}`} player={player} last={i === logs.length - 1} />
              ))}
            </View>
          ) : (
            <T size={14} color={colors.sub}>
              No flagged call logs were found for this agent.
            </T>
          )}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button text="Dismiss" kind="ghost" height={48} disabled={busy} onPress={onDismiss} style={{ flex: 1 }} />
            <Button text="Force charge" kind="danger" height={48} disabled={busy} onPress={onCharge} style={{ flex: 1 }} />
          </View>
        </>
      ) : null}
    </View>
  );
}
