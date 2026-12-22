import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Flag } from 'lucide-react-native';
import { colors } from '@/theme';
import { Banner, Chip, EmptyState, ErrorState, Loading, Pill, Screen, SettingRow, T, TopBar, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { toast } from '@/store/toast';
import { getQaPipeline, listQaReviews, qaKey, qaStatusKey, reanalyzeQa, reviewQa, setQaEnabled, touchAdmin, type QaPipeline, type QaReview, type QaStatus } from '@/features/admin/review/api';
import { AiFlagCard, QA_TABS, qaAgent } from '@/features/admin/review/AiFlagCard';
import { NoteSheet, Pager, backToAdmin } from '@/features/admin/review/parts';
import { useRecordingPlayer } from '@/features/admin/review/useRecordingPlayer';

const EMPTY: Record<QaStatus, { title: string; body: string }> = {
  pending_review: { title: 'No flags waiting', body: 'Eligible calls are analyzed automatically when they end.' },
  processing: { title: 'Nothing analyzing', body: 'Calls show here while their recording is being checked.' },
  confirmed: { title: 'No confirmed flags', body: 'Violations you confirm are listed here.' },
  dismissed: { title: 'No dismissed flags', body: 'False positives you dismiss are listed here.' },
  clear: { title: 'No clear results', body: 'Calls that passed every rule are listed here.' },
};

function pipelineLine(p?: QaPipeline) {
  if (!p) return 'Checking status…';
  if (p.aiFlagsEnvLocked) return 'Locked off in the server configuration.';
  if (p.state === 'disabled') return 'Off. New calls are not analyzed.';
  if (p.state === 'missing_key') return 'On, but the AI key is not set on the server.';
  if (p.state === 'no_rules') return 'On, but there are no active compliance rules.';
  const rules = `${p.activeRuleCount ?? 0} active rule${p.activeRuleCount === 1 ? '' : 's'}`;
  return p.state === 'analyzing' ? `Analyzing now · ${rules}` : `On · ${rules}`;
}

type Action = { type: 'confirm' | 'dismiss'; review: QaReview };

/** AI flags: calls the audio review marked as possible rule violations. */
export default function AdminAiFlags() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<QaStatus>('pending_review');
  const [page, setPage] = useState(1);
  const [action, setAction] = useState<Action | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toggling, setToggling] = useState(false);
  const player = useRecordingPlayer();

  // No socket for this queue: poll, faster while something is being analyzed.
  const pipeline = useQuery({ queryKey: qaStatusKey, queryFn: getQaPipeline, refetchInterval: tab === 'processing' ? 5000 : 20_000 });
  const reviews = useQuery({ queryKey: qaKey(tab, page), queryFn: () => listQaReviews(tab, page), placeholderData: keepPreviousData, refetchInterval: tab === 'processing' ? 5000 : false });

  const p = pipeline.data;
  const enabled = p ? p.aiFlagsGeminiEnabled !== false && p.state !== 'disabled' : true;
  const locked = p?.aiFlagsEnvLocked === true;
  const pendingCount = p?.counts?.pending ?? (tab === 'pending_review' ? reviews.data?.total : undefined);
  const rows = reviews.data?.reviews ?? [];
  const totalPages = reviews.data?.totalPages ?? 1;

  const refreshAll = () => {
    void pipeline.refetch();
    void reviews.refetch();
  };

  const pickTab = (next: QaStatus) => {
    player.stop();
    setTab(next);
    setPage(1);
  };

  const onToggle = async (next: boolean) => {
    if (!next && !(await confirm('Turn off AI Flags?', 'New calls will not be analyzed, and compliance rules cannot be edited until you turn it back on.', 'Turn off', true))) return;
    setToggling(true);
    try {
      await setQaEnabled(next);
      toast.success(next ? 'AI Flags is on.' : 'AI Flags is off.');
      await pipeline.refetch();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not update AI Flags.'));
    } finally {
      setToggling(false);
    }
  };

  const open = (next: Action) => {
    setAction(next);
    setSheetOpen(true);
  };

  const submit = async (note: string) => {
    if (!action) return;
    setBusy(true);
    try {
      await reviewQa(action.type, action.review, note);
      toast.success(action.type === 'confirm' ? 'Flag confirmed. The agent account is flagged.' : 'Flag dismissed.');
      if (player.activeKey === `qa:${action.review.agentId}:${action.review.id}`) player.stop();
      setSheetOpen(false);
      void touchAdmin();
      await Promise.all([qc.invalidateQueries({ queryKey: ['admin', 'qa'] }), pipeline.refetch()]);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save the review.'));
    } finally {
      setBusy(false);
    }
  };

  const onReanalyze = async (review: QaReview) => {
    if (!(await confirm('Re-analyze this call?', 'The recording is checked again against the current rules. The existing result is replaced.', 'Re-analyze'))) return;
    setBusy(true);
    try {
      const out = await reanalyzeQa(review);
      if (out?.started) {
        toast.success('Re-analyzing this call.');
        pickTab('processing');
        void pipeline.refetch();
      } else {
        toast.info(out?.message || 'Could not re-analyze this call.');
      }
    } catch (err) {
      toast.error(errorMessage(err, 'Could not re-analyze this call.'));
    } finally {
      setBusy(false);
    }
  };

  const agent = action ? qaAgent(action.review) : '';
  const confirming = action?.type !== 'dismiss';

  return (
    <Screen gap={12} onRefresh={refreshAll} refreshing={reviews.isRefetching && !reviews.isLoading && tab !== 'processing'}>
      <TopBar title="AI flags" onBack={backToAdmin} right={pendingCount != null ? <Pill text={`${pendingCount} pending`} tone={pendingCount > 0 ? 'yellow' : 'neutral'} /> : null} />
      <T size={15} color={colors.sub} lh={1.4}>
        Auto-checks calls 10–15s past each campaign’s buffer.
      </T>

      <View style={{ backgroundColor: colors.card, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 4 }}>
        <SettingRow title="AI Flags" sub={pipelineLine(p)} value={enabled} onChange={onToggle} disabled={!p || locked || toggling} />
      </View>
      {pipeline.isError && !p ? <Banner tone="yellow" text="The AI status could not be loaded. The queue below may still work." /> : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
        {QA_TABS.map((t) => {
          const count = t.value === 'pending_review' ? p?.counts?.pending : t.value === 'processing' ? p?.counts?.processing : undefined;
          return <Chip key={t.value} text={count ? `${t.label} · ${count}` : t.label} selected={tab === t.value} onPress={() => pickTab(t.value)} />;
        })}
      </ScrollView>

      {reviews.isLoading ? (
        <Loading label="Loading flags" />
      ) : reviews.isError ? (
        <ErrorState message={errorMessage(reviews.error)} onRetry={() => reviews.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState icon={Flag} title={EMPTY[tab].title} body={EMPTY[tab].body} />
      ) : (
        <>
          {rows.map((r) => (
            <AiFlagCard
              key={`${r.agentId}:${r.id}`}
              review={r}
              player={player}
              busy={busy}
              canReanalyze={enabled}
              onConfirm={() => open({ type: 'confirm', review: r })}
              onDismiss={() => open({ type: 'dismiss', review: r })}
              onReanalyze={() => onReanalyze(r)}
            />
          ))}
          <Pager
            page={reviews.data?.page ?? page}
            totalPages={totalPages}
            busy={reviews.isFetching}
            onPage={(next) => {
              player.stop();
              setPage(next);
            }}
          />
        </>
      )}

      <NoteSheet
        visible={sheetOpen}
        title={confirming ? 'Confirm violation' : 'Dismiss as false positive'}
        detail={confirming ? `Confirming flags ${agent}'s account and removes them from the call pool until an admin lifts the flag.` : `Dismiss this as a false positive for ${agent}. The agent stays live.`}
        label={confirming ? 'Why this is a real violation' : 'Why this is not a violation'}
        placeholder={confirming ? 'Note what you heard' : 'Briefly explain'}
        confirmText={confirming ? 'Confirm and flag agent' : 'Dismiss flag'}
        danger={confirming}
        busy={busy}
        onClose={() => setSheetOpen(false)}
        onSubmit={submit}
      />
    </Screen>
  );
}
