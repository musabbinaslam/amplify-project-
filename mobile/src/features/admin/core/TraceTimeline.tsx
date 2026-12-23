import { Pressable, View } from 'react-native';
import { Copy } from 'lucide-react-native';
import { colors, tones, type Tone } from '@/theme';
import { T } from '@/components/ui';
import { duration } from '@/lib/format';
import { copyText } from './CallLogSheet';
import type { TraceAgentMeta, TraceEvent } from './types';
import { shortSid } from './util';

/** Labels and colours for each event type, as on the website's call trace. */
const TYPE_META: Record<string, { label: string; tone: Tone }> = {
  ping: { label: 'Ping', tone: 'cyan' },
  confirm: { label: 'Confirm', tone: 'yellow' },
  incoming: { label: 'Incoming', tone: 'green' },
  campaign_resolved: { label: 'Campaign', tone: 'green' },
  active_snapshot: { label: 'Active', tone: 'cyan' },
  agent_leg_ended: { label: 'Agent leg', tone: 'red' },
  wrap_up: { label: 'Wrap-up', tone: 'red' },
  wallet: { label: 'Wallet', tone: 'yellow' },
  billing: { label: 'Billing', tone: 'yellow' },
};

export type ResolvedAgent = { name: string; online: boolean; status: string; statusLabel: string; campaignId?: string | null; balanceCents: number | null };

/** `agentMeta` values are objects, or a bare name string from older traces. */
export function resolveAgent(agentMeta: Record<string, TraceAgentMeta | string> | undefined, agentId: string | null | undefined): ResolvedAgent {
  const offline = { online: false, status: 'OFFLINE', statusLabel: 'Offline', balanceCents: null };
  if (!agentId) return { name: 'Unknown', ...offline };
  const raw = agentMeta?.[agentId];
  if (!raw) return { name: agentId, ...offline };
  if (typeof raw === 'string') return { name: raw, ...offline };
  return {
    name: raw.name || agentId,
    online: Boolean(raw.online),
    status: raw.status || 'OFFLINE',
    statusLabel: raw.statusLabel || (raw.online ? 'Live' : 'Offline'),
    campaignId: raw.campaignId ?? null,
    balanceCents: Number.isFinite(Number(raw.balanceCents)) && raw.balanceCents != null ? Number(raw.balanceCents) : null,
  };
}

/** What happened, in the server's own words where it sent any. */
function eventTitle(e: TraceEvent) {
  switch (e.type) {
    case 'ping':
      return e.available ? 'Available (1)' : 'Busy (0)';
    case 'confirm':
      return e.detail || (e.available ? 'Accept' : 'Reject');
    case 'incoming':
      return e.to ? `To ${e.to}` : 'Inbound call';
    case 'campaign_resolved':
      return e.campaignId || 'Campaign resolved';
    case 'billing':
      return e.detail || 'Billed';
    case 'wallet':
      return e.detail || 'Wallet debit';
    case 'wrap_up':
      return 'Disposition pending';
    case 'agent_leg_ended':
      return e.detail || 'Leg ended';
    case 'active_snapshot':
      return e.source === 'call_log' ? e.detail || 'Routed / in call' : 'Routed / in call';
    default:
      return e.detail || TYPE_META[e.type]?.label || e.type;
  }
}

const clockTime = (at?: number) => {
  if (!at) return '';
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
};

function delta(prevAt: number | undefined, at: number | undefined) {
  if (!at) return null;
  if (!prevAt) return 'start';
  const sec = Math.round((at - prevAt) / 1000);
  if (!Number.isFinite(sec) || sec < 0) return null;
  if (sec < 60) return `+${sec}s`;
  return sec % 60 ? `+${Math.floor(sec / 60)}m ${sec % 60}s` : `+${Math.floor(sec / 60)}m`;
}

/** Extra facts on an event, shown only when they differ from the event before it. */
function facts(e: TraceEvent, prev: TraceEvent | null, agentMeta: Record<string, TraceAgentMeta | string> | undefined) {
  const out: string[] = [];
  if (e.campaignId && e.campaignId !== prev?.campaignId && e.type !== 'campaign_resolved') out.push(e.campaignId);
  if (e.state && e.state !== prev?.state) out.push(e.state);
  if (e.agentId) {
    const name = resolveAgent(agentMeta, e.agentId).name;
    if (name !== (prev?.agentId ? resolveAgent(agentMeta, prev.agentId).name : null)) out.push(name);
  }
  if (e.reason && e.reason !== prev?.reason) out.push(e.reason);
  if (e.agencyId && e.agencyId !== prev?.agencyId) out.push(e.agencyId);
  if (e.source === 'call_log') out.push('from call log');
  return out;
}

export function timelineSpan(events: TraceEvent[]) {
  const count = `${events.length} event${events.length === 1 ? '' : 's'}`;
  const first = events[0]?.at;
  const last = events[events.length - 1]?.at;
  if (!first || !last || last < first) return count;
  return `${count} · ${duration((last - first) / 1000)} span`;
}

/** The routing timeline, oldest first: one dot per event joined by a rail. */
export function TraceTimeline({ events, agentMeta }: { events: TraceEvent[]; agentMeta?: Record<string, TraceAgentMeta | string> }) {
  return (
    <View accessibilityRole="list">
      {events.map((e, i) => {
        const prev = i > 0 ? events[i - 1] : null;
        const meta = TYPE_META[e.type] ?? { label: e.type, tone: 'neutral' as Tone };
        const last = i === events.length - 1;
        const step = delta(prev?.at, e.at);
        const extra = facts(e, prev, agentMeta);
        return (
          <View key={e.id ?? `${e.type}-${e.at}-${i}`} style={{ flexDirection: 'row', gap: 14 }}>
            <View style={{ width: 12, alignItems: 'center' }}>
              <View style={{ width: 12, height: 12, borderRadius: 6, marginTop: 4, backgroundColor: tones[meta.tone].fg }} />
              {last ? null : <View style={{ flex: 1, width: 2, backgroundColor: '#333333' }} />}
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 1, paddingBottom: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 8 }}>
                <T size={15} weight="600">
                  {meta.label}
                </T>
                <T size={13} color={colors.sub} tabular>
                  {clockTime(e.at)}
                  {step ? ` · ${step}` : ''}
                </T>
              </View>
              <T size={14} color={colors.sub} lh={1.35}>
                {eventTitle(e)}
              </T>
              {extra.length > 0 ? (
                <T size={13} color={colors.label} lh={1.35}>
                  {extra.join(' · ')}
                </T>
              ) : null}
              {e.callSid && e.callSid !== prev?.callSid ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Copy call SID" onPress={() => copyText(e.callSid!, 'Call SID')} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 28 }}>
                  <T size={13} color={colors.label} tabular>
                    {shortSid(e.callSid)}
                  </T>
                  <Copy size={13} color={colors.label} />
                </Pressable>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}
