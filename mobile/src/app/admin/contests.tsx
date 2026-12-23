import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, FileText } from 'lucide-react-native';
import { colors } from '@/theme';
import { EmptyState, ErrorState, Loading, Screen, Segmented, T, TopBar, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { money } from '@/lib/format';
import { toast } from '@/store/toast';
import { approveContest, contestsKey, denyContest, listContests, touchAdmin, type Contest, type ContestFilter } from '@/features/admin/review/api';
import { ContestCard, contestAgent } from '@/features/admin/review/ContestCard';
import { DoneRow, NoteSheet, backToAdmin } from '@/features/admin/review/parts';
import { useRecordingPlayer } from '@/features/admin/review/useRecordingPlayer';

const FILTERS = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'denied', label: 'Denied' },
  { value: 'all', label: 'All' },
] as const;

type Action = { type: 'approve' | 'deny'; contest: Contest };
type Decided = { id: string; text: string };

/** Charge contests: agents dispute a billed call; the admin credits it back or denies it. */
export default function AdminContests() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<ContestFilter>('pending');
  // `action` outlives the sheet so its copy does not change while the sheet slides away.
  const [action, setAction] = useState<Action | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [decided, setDecided] = useState<Decided[]>([]);
  const player = useRecordingPlayer();
  const query = useQuery({ queryKey: contestsKey(filter), queryFn: () => listContests(filter) });
  const contests = query.data ?? [];

  const changeFilter = (next: ContestFilter) => {
    player.stop();
    setFilter(next);
  };

  const open = (next: Action) => {
    setAction(next);
    setSheetOpen(true);
  };

  const submit = async (note: string) => {
    if (!action) return;
    const { type, contest } = action;
    const name = contestAgent(contest);
    const ok =
      type === 'approve'
        ? await confirm(`Credit ${money(contest.cost)} to ${name}?`, 'The charge is refunded to their wallet and your note appears in their billing history.', 'Approve & credit')
        : await confirm(`Deny ${name}'s contest?`, 'The charge stays and the agent sees your reason on their call log.', 'Deny contest', true);
    if (!ok) return;

    const key = contestsKey(filter);
    const before = qc.getQueryData<Contest[]>(key);
    const nextStatus = type === 'approve' ? 'approved' : 'denied';
    // Optimistic: the card leaves the pending queue (or changes status) right away.
    qc.setQueryData<Contest[]>(key, (rows = []) =>
      filter === 'pending' ? rows.filter((c) => c.id !== contest.id) : rows.map((c) => (c.id === contest.id ? { ...c, status: nextStatus, adminNote: note, reviewedAt: new Date().toISOString() } : c)),
    );
    if (player.activeKey === `contest:${contest.id}`) player.stop();
    setSheetOpen(false);
    setSaving(contest.id);
    try {
      if (type === 'approve') await approveContest(contest.id, note);
      else await denyContest(contest.id, note);
      toast.success(type === 'approve' ? 'Contest approved. Wallet credited.' : 'Contest denied.');
      setDecided((list) => [{ id: contest.id, text: `${name} · ${type === 'approve' ? 'approved and credited' : 'contest denied'}` }, ...list.filter((d) => d.id !== contest.id)]);
      void touchAdmin();
      void qc.invalidateQueries({ queryKey: ['admin', 'contests'] });
    } catch (err) {
      qc.setQueryData(key, before);
      toast.error(errorMessage(err, 'Could not save the decision. Try again.'));
    } finally {
      setSaving(null);
    }
  };

  const amount = action ? money(action.contest.cost) : '';
  const agent = action ? contestAgent(action.contest) : '';

  return (
    <Screen gap={12} onRefresh={() => query.refetch()} refreshing={query.isRefetching && !query.isLoading}>
      <TopBar title="Charge contests" onBack={backToAdmin} />
      <Segmented options={FILTERS} value={filter} onChange={changeFilter} />

      {filter === 'pending' ? decided.map((d) => <DoneRow key={d.id} icon={<Check size={16} color={colors.green} />} text={d.text} />) : null}

      {query.isLoading ? (
        <Loading label="Loading contests" />
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : contests.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={filter === 'all' ? 'No contests' : `No ${filter} contests`}
          body={filter === 'pending' ? 'When an agent contests a billed call it shows up here for review.' : 'Reviewed contests are listed here.'}
        />
      ) : (
        <>
          {contests.map((c) => (
            <ContestCard key={c.id} contest={c} player={player} busy={saving !== null} onApprove={() => open({ type: 'approve', contest: c })} onDeny={() => open({ type: 'deny', contest: c })} />
          ))}
          {contests.length >= 50 ? (
            <T size={13} color={colors.sub} center>
              Showing the latest 50.
            </T>
          ) : null}
        </>
      )}

      <NoteSheet
        visible={sheetOpen}
        title={action?.type === 'deny' ? 'Deny contest' : 'Approve & credit'}
        detail={action?.type === 'deny' ? `${agent} will see this reason on their call log.` : `Credit ${amount} to ${agent}.`}
        label={action?.type === 'deny' ? 'Denial reason' : 'Approval note'}
        placeholder={action?.type === 'deny' ? 'Explain to the agent why this contest was denied' : 'Why is this call being credited? (visible on billing history)'}
        confirmText={action?.type === 'deny' ? 'Deny contest' : `Approve & credit ${amount}`}
        danger={action?.type === 'deny'}
        onClose={() => setSheetOpen(false)}
        onSubmit={submit}
      />
    </Screen>
  );
}
