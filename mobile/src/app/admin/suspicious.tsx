import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react-native';
import { colors } from '@/theme';
import { EmptyState, ErrorState, Grid, Loading, Screen, Stat, T, TopBar, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { cents } from '@/lib/format';
import { recordingSidOf } from '@/lib/recording';
import { toast } from '@/store/toast';
import { dismissSuspicious, flagAgent, forceCharge, listSuspicious, suspiciousKey, touchAdmin, useOverviewLite, type SuspiciousAgent } from '@/features/admin/review/api';
import { SuspiciousCard, suspiciousName } from '@/features/admin/review/SuspiciousCard';
import { backToAdmin } from '@/features/admin/review/parts';
import { useRecordingPlayer } from '@/features/admin/review/useRecordingPlayer';

// Same wording the website stores on the agent when the penalty cannot be charged.
const NO_BALANCE_REASON = 'Insufficient wallet balance — suspicious drop penalty could not be charged.';

/** Agents warned for ending 3+ calls just before the billing buffer today. */
export default function AdminSuspicious() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: suspiciousKey, queryFn: listSuspicious });
  const overview = useOverviewLite();
  const player = useRecordingPlayer();
  const [busy, setBusy] = useState(false);
  // undefined = nothing toggled yet, so the first card starts open (as in the design).
  const [openId, setOpenId] = useState<string | null | undefined>(undefined);

  const agents = query.data ?? [];
  const campaigns = overview.data?.campaigns ?? [];
  const shownId = openId === undefined ? agents[0]?.agentId ?? null : openId;
  const dropTotal = agents.reduce((sum, a) => sum + Number(a.suspiciousDropCount || 0), 0);
  const recordingTotal = agents.reduce((sum, a) => sum + (a.flaggedLogs ?? []).filter((l) => recordingSidOf(l)).length, 0);

  const removeFromList = (agentId: string) => {
    if (player.activeKey?.startsWith(`drop:${agentId}:`)) player.stop();
    qc.setQueryData<SuspiciousAgent[]>(suspiciousKey, (rows = []) => rows.filter((a) => a.agentId !== agentId));
    setOpenId(undefined);
    void touchAdmin();
  };

  const run = async (work: () => Promise<void>, fallback: string) => {
    setBusy(true);
    try {
      await work();
    } catch (err) {
      toast.error(errorMessage(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  const onDismiss = async (agent: SuspiciousAgent) => {
    const name = suspiciousName(agent);
    if (!(await confirm(`Dismiss the warning for ${name}?`, 'No charge is made. The agent is told the warning was cleared.', 'Dismiss'))) return;
    await run(async () => {
      await dismissSuspicious(agent.agentId);
      toast.success('Warning dismissed. The agent was notified.');
      removeFromList(agent.agentId);
    }, 'Could not dismiss the warning.');
  };

  const onCharge = async (agent: SuspiciousAgent) => {
    const name = suspiciousName(agent);
    const first = agent.flaggedLogs?.[0];
    const campaignLabel = first?.campaignLabel || 'their flagged campaign';
    if (!(await confirm('Confirm force charge', `Deduct one call charge from ${name} for ${campaignLabel}. They will be notified and their warning will clear.`, 'Confirm charge', true))) return;
    await run(async () => {
      const res = await forceCharge(agent.agentId, first?.campaign ?? null, first?.callSid ?? null);
      // The API answers 200 even when the wallet cannot cover the charge.
      if (res.insufficientBalance) {
        const short = res.shortfallCents ? `, short by ${cents(res.shortfallCents)}` : '';
        const flag = await confirm('Insufficient balance', `${name} cannot cover the penalty${short}. Flag them to pull them from the pool until an admin reviews.`, 'Flag agent', true);
        if (!flag) return;
        await flagAgent(agent.agentId, NO_BALANCE_REASON);
        await dismissSuspicious(agent.agentId);
        toast.success(`${name} has been flagged and removed from the pool.`);
        removeFromList(agent.agentId);
        return;
      }
      const amount = res.amountCents ? cents(res.amountCents) : 'the penalty';
      toast.success(res.alreadyCharged ? `${name} was already force charged ${amount}.` : `Force charged ${name} ${amount}.`);
      removeFromList(agent.agentId);
    }, 'Could not force charge this agent.');
  };

  return (
    <Screen gap={12} onRefresh={() => query.refetch()} refreshing={query.isRefetching && !query.isLoading}>
      <TopBar title="Suspicious drops" onBack={backToAdmin} />
      <T size={15} color={colors.sub} lh={1.4}>
        Agents who dropped 3+ calls within 5 seconds of the billing buffer today.
      </T>

      {query.isLoading ? (
        <Loading label="Loading agents" />
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : (
        <>
          <Grid cols={3}>
            <Stat big label="Pending" value={agents.length} />
            <Stat big label="Near buffer" value={dropTotal} color={dropTotal ? colors.yellow : colors.text} />
            <Stat big label="Recordings" value={recordingTotal} />
          </Grid>
          {agents.length === 0 ? (
            <EmptyState icon={ShieldCheck} title="No suspicious patterns today" body="Agents only appear here after 3 near-buffer drops in a day. Pull down to refresh after the next eligible call." />
          ) : (
            agents.map((agent) => (
              <SuspiciousCard
                key={agent.agentId}
                agent={agent}
                campaigns={campaigns}
                expanded={shownId === agent.agentId}
                onToggle={() => setOpenId(shownId === agent.agentId ? null : agent.agentId)}
                player={player}
                busy={busy}
                onDismiss={() => onDismiss(agent)}
                onCharge={() => onCharge(agent)}
              />
            ))
          )}
        </>
      )}
    </Screen>
  );
}
