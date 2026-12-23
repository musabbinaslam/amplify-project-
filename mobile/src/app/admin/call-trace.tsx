import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Activity, Copy, DollarSign, Play, Search } from 'lucide-react-native';
import { colors } from '@/theme';
import { Avatar, Banner, Button, Card, EmptyState, ErrorState, Grid, Label, Loading, Pill, Screen, Stat, T, TopBar } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { dispositionLabel } from '@/lib/constants';
import { cents, dateTime, duration, money, phone } from '@/lib/format';
import { toast } from '@/store/toast';
import { fetchCallTrace } from '@/features/admin/core/api';
import { copyText, outcomeOf } from '@/features/admin/core/CallLogSheet';
import { runForceCharge } from '@/features/admin/core/forceCharge';
import { useManualRefresh } from '@/features/admin/core/hooks';
import { SearchField } from '@/features/admin/core/parts';
import { RecordingSheet, hasRecording } from '@/features/admin/core/Recording';
import { TraceTimeline, resolveAgent, timelineSpan, type ResolvedAgent } from '@/features/admin/core/TraceTimeline';
import type { AdminCallLog } from '@/features/admin/core/types';
import { shortSid } from '@/features/admin/core/util';

const SID = /^CA[0-9a-fA-F]{32}$/;
/** The server accepts a CallSid, or anything with a 10-digit US number in it. */
const looksValid = (q: string) => SID.test(q) || q.replace(/\D/g, '').length >= 10;

/** Look up a caller or a call and see every routing step the server recorded, plus the stored call logs. */
export default function AdminCallTrace() {
  const params = useLocalSearchParams<{ q?: string }>();
  const first = String(params.q ?? '').trim();
  const [text, setText] = useState(first);
  const [submitted, setSubmitted] = useState(looksValid(first) ? first : '');
  const [inputError, setInputError] = useState<string | null>(null);
  const [playLog, setPlayLog] = useState<AdminCallLog | null>(null);
  const [charging, setCharging] = useState<string | null>(null);

  const trace = useQuery({ queryKey: ['admin', 'trace', submitted], queryFn: () => fetchCallTrace(submitted), enabled: Boolean(submitted), staleTime: 0, retry: false });
  const { refreshing, onRefresh } = useManualRefresh(trace.refetch);

  const search = () => {
    const q = text.trim();
    if (!q) return setInputError('Enter a phone number or CallSid.');
    if (!looksValid(q)) return setInputError('Enter a 10-digit phone number or a CallSid (CA followed by 32 characters).');
    setInputError(null);
    if (q === submitted) void trace.refetch();
    else setSubmitted(q);
  };

  const result = trace.data;
  const timeline = useMemo(() => [...(result?.timeline ?? [])].sort((a, b) => (a.at ?? 0) - (b.at ?? 0)), [result]);
  const logs = result?.callLogs ?? [];
  const live = result?.live ?? null;
  const agentMeta = result?.agentMeta;
  const source = result?.timelineSource ?? (timeline.length ? 'redis' : 'empty');
  const hasResults = timeline.length > 0 || logs.length > 0 || Boolean(live);
  const normalized = result?.query.e164 || result?.query.callSid || result?.query.last10 || submitted;

  const tracedAgents = useMemo(() => {
    const callLogs = result?.callLogs ?? [];
    const ids = [...new Set([...callLogs.map((l) => l.agentId), result?.live?.agentId, ...timeline.map((e) => e.agentId)].filter((id): id is string => Boolean(id)))];
    return ids.map((id) => ({
      id,
      ...resolveAgent(result?.agentMeta, id),
      callCount: callLogs.filter((l) => l.agentId === id).length,
      recordingCount: callLogs.filter((l) => l.agentId === id && hasRecording(l)).length,
    }));
  }, [result, timeline]);

  const forceChargeLog = async (log: AdminCallLog, agentName: string) => {
    if (!log.agentId) return;
    setCharging(log.id);
    try {
      const outcome = await runForceCharge({ agentId: log.agentId, agentName, campaignId: log.campaign, campaignLabel: log.campaignLabel || log.campaign, callSid: log.callSid });
      if (outcome !== 'cancelled') await trace.refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setCharging(null);
    }
  };

  return (
    <Screen gap={12} onRefresh={submitted ? onRefresh : undefined} refreshing={refreshing}>
      <TopBar title="Call trace" />
      <SearchField
        value={text}
        onChange={(next) => {
          setText(next);
          setInputError(null);
        }}
        placeholder="Phone or CallSid"
        onSubmit={search}
      />
      {inputError ? (
        <T size={13} color={colors.red}>
          {inputError}
        </T>
      ) : null}
      <Button text="Search" height={48} icon={<Search size={18} color={colors.onGreen} />} loading={trace.isFetching} onPress={search} />

      {!submitted ? (
        <EmptyState icon={Activity} title="Trace a caller" body="Enter a 10-digit number, a +1 number or a Twilio CallSid. You get the ping and routing timeline plus the matching call logs." />
      ) : trace.isLoading ? (
        <Loading label="Looking up the call" />
      ) : trace.isError || !result ? (
        <ErrorState message={errorMessage(trace.error, 'Lookup failed.')} onRetry={() => trace.refetch()} />
      ) : !hasResults ? (
        <EmptyState icon={Search} title="Nothing matched" body={`No timeline events or call logs for ${normalized}. Timeline data only exists for recent traffic.`} />
      ) : (
        <>
          <Grid cols={3}>
            <Stat label="Timeline" value={timeline.length} />
            <Stat label="Call logs" value={logs.length} />
            <Stat label="Live" value={live ? 'In call' : 'Idle'} color={live ? colors.green : colors.text} />
          </Grid>
          <T size={13} color={colors.sub} tabular>
            Looked up: {result.query.kind === 'sid' ? shortSid(normalized) : phone(normalized)}
          </T>

          {live ? (
            <Banner
              tone="green"
              text={`Live right now: ${resolveAgent(agentMeta, live.agentId).name}${live.campaignId ? ` · ${live.campaignId}` : ''}`}
              action={live.callSid ? <Button text="Copy call SID" kind="soft" height={44} icon={<Copy size={16} color={colors.text} />} onPress={() => copyText(live.callSid!, 'Call SID')} /> : undefined}
            />
          ) : null}

          {timeline.length > 0 ? (
            <Card gap={14} style={{ paddingBottom: 4 }}>
              <View style={{ gap: 2 }}>
                <Label>Timeline</Label>
                <T size={13} color={colors.sub}>
                  {timelineSpan(timeline)}
                </T>
              </View>
              {source === 'call_logs' || source === 'mixed' ? (
                <T size={13} color={colors.yellow} lh={1.4}>
                  {source === 'call_logs'
                    ? 'No live routing events for this number. The timeline was rebuilt from stored call logs, so ping and confirm steps are missing.'
                    : 'Mixed timeline: live routing events plus older calls rebuilt from stored call logs.'}
                </T>
              ) : null}
              <TraceTimeline events={timeline} agentMeta={agentMeta} />
            </Card>
          ) : (
            <T size={13} color={colors.sub} lh={1.4}>
              No timeline events for this number yet. Showing stored call logs.
            </T>
          )}

          {tracedAgents.length > 0 ? (
            <View style={{ gap: 8 }}>
              <Label>Agents on this trace</Label>
              {tracedAgents.map((agent) => (
                <TracedAgent key={agent.id} agent={agent} />
              ))}
            </View>
          ) : null}

          <View style={{ gap: 8 }}>
            <Label>Call logs</Label>
            {logs.length === 0 ? (
              <T size={14} color={colors.sub}>
                No completed call logs matched this number or CallSid.
              </T>
            ) : (
              logs.map((log) => {
                const agent = resolveAgent(agentMeta, log.agentId);
                const outcome = outcomeOf(log);
                const canForceCharge = Boolean(log.agentId && log.campaign && !log.forceCharged && !log.isBillable);
                const cost = log.forceCharged && log.forceChargeCents != null ? cents(log.forceChargeCents) : money(log.cost, { cents: true });
                return (
                  <Card key={log.id} gap={10}>
                    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <T size={16} weight="600" numberOfLines={1}>
                          {log.campaignLabel || log.campaign || 'Call'}
                        </T>
                        <T size={13} color={colors.sub}>
                          {dateTime(log.createdAt)}
                          {log.disposition ? ` · ${dispositionLabel(log.disposition)}` : ''}
                        </T>
                      </View>
                      <Pill text={outcome.text === 'Missed' && log.status ? log.status : outcome.text} tone={outcome.tone} />
                    </View>
                    <Grid cols={3}>
                      <Stat label="Agent" value={agent.name} />
                      <Stat label="Duration" value={duration(log.duration)} />
                      <Stat label="Cost" value={cost} />
                    </Grid>
                    {log.callSid ? (
                      <Pressable accessibilityRole="button" accessibilityLabel="Copy call SID" onPress={() => copyText(log.callSid!, 'Call SID')} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
                        <T size={13} color={colors.sub} numberOfLines={1} style={{ flexShrink: 1 }}>
                          {log.callSid}
                        </T>
                        <Copy size={14} color={colors.sub} />
                      </Pressable>
                    ) : null}
                    {hasRecording(log) ? (
                      <Button text="Play recording" kind="ghost" height={52} icon={<Play size={18} color={colors.text} />} onPress={() => setPlayLog(log)} />
                    ) : (
                      <T size={14} color={colors.sub}>
                        No recording
                      </T>
                    )}
                    {canForceCharge ? (
                      <Button text="Force charge" kind="danger" height={48} icon={<DollarSign size={18} color={colors.text} />} loading={charging === log.id} disabled={charging !== null} onPress={() => forceChargeLog(log, agent.name)} />
                    ) : null}
                  </Card>
                );
              })
            )}
          </View>
        </>
      )}

      <RecordingSheet row={playLog} title={playLog?.campaignLabel || playLog?.campaign || 'Call recording'} onClose={() => setPlayLog(null)} />
    </Screen>
  );
}

function TracedAgent({ agent }: { agent: ResolvedAgent & { id: string; callCount: number; recordingCount: number } }) {
  const tone = !agent.online ? 'neutral' : agent.status === 'IN_CALL' || agent.status === 'RINGING' ? 'cyan' : agent.status === 'WRAP_UP' ? 'yellow' : 'green';
  return (
    <Card gap={10}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Avatar name={agent.name} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T size={16} weight="600" numberOfLines={1}>
            {agent.name}
          </T>
          <T size={13} color={colors.sub} numberOfLines={1}>
            {shortSid(agent.id)}
          </T>
        </View>
        <Pill text={agent.statusLabel} tone={tone} dot={agent.online} />
      </View>
      <Grid cols={3}>
        <Stat label="Balance" value={agent.balanceCents == null ? '—' : cents(agent.balanceCents)} />
        <Stat label="Logs" value={agent.callCount} />
        <Stat label="Recordings" value={agent.recordingCount} />
      </Grid>
    </Card>
  );
}
