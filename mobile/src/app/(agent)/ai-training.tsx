import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Check, ClipboardCheck, Target, TrendingUp } from 'lucide-react-native';
import { colors } from '@/theme';
import { Bars, Bubble, Button, Card, Chevron, EmptyState, ErrorState, Label, Loading, Pill, Progress, Screen, Segmented, Sheet, T, TopBar } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { clock } from '@/lib/format';
import { toast } from '@/store/toast';
import { DRILL_LABEL, OUTCOME_LABEL, RANGES, scoreColor, setDrillStatus, useTraining, type Drill, type DrillStatus, type Range, type Scorecard } from '@/features/training/api';

const PAGE = 8;

const shortDay = (value: string) => {
  // "2026-12-09" is a calendar day, not a UTC instant.
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

const cardTitle = (row: Scorecard) => [row.campaign || 'Call', row.state, clock(row.durationSec)].filter(Boolean).join(' · ');

function Tile({ value, label, color }: { value: string; label: string; color?: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={{ flexBasis: '47%', flexGrow: 1, backgroundColor: colors.card, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16, gap: 2 }}>
      <T size={24} weight="600" color={color} tabular>
        {value}
      </T>
      <T size={12} color={colors.label}>
        {label}
      </T>
    </View>
  );
}

function ScoreRing({ score, size = 52 }: { score: number; size?: number }) {
  return (
    <View accessible accessibilityLabel={`Score ${score} out of 100`} style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 3, borderColor: scoreColor(score), alignItems: 'center', justifyContent: 'center' }}>
      <T size={size >= 52 ? 18 : 15} weight="700" tabular>
        {score}
      </T>
    </View>
  );
}

function Point({ text, good }: { text: string; good: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: good ? colors.greenDim : colors.yellowDim, alignItems: 'center', justifyContent: 'center' }}>
        {good ? <Check size={14} color={colors.green} strokeWidth={3} /> : <TrendingUp size={14} color={colors.yellow} strokeWidth={2.5} />}
      </View>
      <T size={15} lh={1.4} color="#e4e2e2" style={{ flex: 1, paddingTop: 1 }}>
        {text}
      </T>
    </View>
  );
}

function DrillRow({ drill, busy, onSet }: { drill: Drill; busy: boolean; onSet: (status: DrillStatus) => void }) {
  const [open, setOpen] = useState(false);
  const active = drill.status === 'in-progress';
  const done = drill.status === 'completed';
  return (
    <Card gap={10} pad={14}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${drill.title}, ${DRILL_LABEL[drill.status] ?? drill.status}`} onPress={() => setOpen((v) => !v)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
          <Bubble icon={Target} tone={done ? 'green' : active ? 'cyan' : 'neutral'} />
          <View style={{ flex: 1, gap: 2 }}>
            <T size={16} weight="600" numberOfLines={2}>
              {drill.title}
            </T>
            <T size={14} color={colors.sub} numberOfLines={open ? undefined : 1}>
              {DRILL_LABEL[drill.status] ?? drill.status} · {drill.reason}
            </T>
          </View>
          {open || active || done ? <Chevron /> : null}
        </Pressable>
        {!open && !active && !done ? <Button text="Start" height={44} style={{ paddingHorizontal: 18 }} loading={busy} disabled={busy} onPress={() => onSet('in-progress')} accessibilityLabel={`Start drill: ${drill.title}`} /> : null}
      </View>
      {open ? (
        <>
          {drill.recommendedScript ? (
            <View style={{ backgroundColor: colors.card2, borderRadius: 12, padding: 12, gap: 4 }}>
              <T size={12} weight="500" color={colors.label} upper>
                Try saying
              </T>
              <T size={15} lh={1.45} color="#f0eeee">
                {drill.recommendedScript}
              </T>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {active ? <Button text="Mark Complete" height={48} style={{ flex: 1 }} loading={busy} disabled={busy} onPress={() => onSet('completed')} /> : <Button text={done ? 'Start again' : 'Start'} height={48} style={{ flex: 1 }} loading={busy} disabled={busy} onPress={() => onSet('in-progress')} />}
            {drill.status !== 'snoozed' && !done ? <Button text="Snooze" kind="ghost" height={48} style={{ flex: 1 }} disabled={busy} onPress={() => onSet('snoozed')} /> : null}
          </View>
        </>
      ) : null}
    </Card>
  );
}

function ScorecardSheet({ row, onClose }: { row: Scorecard | null; onClose: () => void }) {
  return (
    <Sheet visible={!!row} onClose={onClose} title="Scorecard">
      {row ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <ScoreRing score={row.score} />
            <View style={{ flex: 1, gap: 2 }}>
              <T size={17} weight="600">
                {cardTitle(row)}
              </T>
              <T size={14} color={colors.sub}>
                {shortDay(row.date)} · {OUTCOME_LABEL[row.outcome] ?? row.outcome} · Confidence {Math.round((row.confidence ?? 0) * 100)}%
              </T>
            </View>
          </View>
          {row.rubric?.length ? (
            <View style={{ gap: 12 }}>
              {row.rubric.map((r) => (
                <View key={r.key} style={{ gap: 6 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                    <T size={15} color={colors.textDim} style={{ flex: 1 }}>
                      {r.label}
                    </T>
                    <T size={15} weight="600" tabular>
                      {r.score}
                    </T>
                  </View>
                  <Progress pct={r.score} color={scoreColor(r.score)} height={6} />
                </View>
              ))}
            </View>
          ) : null}
          {row.strengths?.length ? (
            <View style={{ gap: 8 }}>
              <Label>What went well</Label>
              {row.strengths.map((s) => (
                <Point key={s} text={s} good />
              ))}
            </View>
          ) : null}
          {row.improvements?.length ? (
            <View style={{ gap: 8 }}>
              <Label>What to improve</Label>
              {row.improvements.map((s) => (
                <Point key={s} text={s} good={false} />
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}

/** AI coaching: scores for reviewed calls, what to work on, and practice drills. */
export default function AiTrainingScreen() {
  const [range, setRange] = useState<Range>('7d'); // the website's default
  const [limit, setLimit] = useState(PAGE);
  const [selected, setSelected] = useState<Scorecard | null>(null);
  const [busyDrill, setBusyDrill] = useState<string | null>(null);
  const training = useTraining(range);
  const data = training.data;

  const setDrill = async (drill: Drill, status: DrillStatus) => {
    setBusyDrill(drill.id);
    try {
      await setDrillStatus(drill.id, status);
      toast.success(status === 'completed' ? 'Drill completed' : status === 'snoozed' ? 'Drill snoozed' : 'Drill started');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not update the drill. Try again.'));
    } finally {
      setBusyDrill(null);
    }
  };

  const latest = data?.scorecards[0];
  const improvement = data?.summary.improvementPct;
  // The chart has room for about two weeks of bars; longer ranges show the most recent days.
  const trend = (data?.trend ?? []).slice(-14);

  return (
    <Screen gap={14} onRefresh={() => training.refetch()} refreshing={training.isRefetching}>
      <TopBar title="AI Training" />
      <Segmented
        options={RANGES}
        value={range}
        onChange={(next) => {
          setRange(next);
          setLimit(PAGE);
        }}
      />

      {training.isLoading ? (
        <Loading label="Loading your coaching" />
      ) : training.isError && !data ? (
        <ErrorState message={errorMessage(training.error)} onRetry={() => training.refetch()} />
      ) : data ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Tile value={data.summary.avgScore != null ? String(data.summary.avgScore) : '—'} label="Average Score" />
            <Tile value={String(data.summary.reviewedCalls ?? 0)} label="Reviewed Calls" />
            <Tile value={improvement != null ? `${improvement > 0 ? '+' : ''}${improvement}%` : '—'} label="Improvement" color={improvement != null && improvement > 0 ? colors.green : improvement != null && improvement < 0 ? colors.red : undefined} />
            <Tile value={String(data.summary.pendingDrills ?? 0)} label="Pending Drills" />
          </View>

          {data.scorecards.length === 0 ? (
            <EmptyState icon={ClipboardCheck} title="No reviewed calls yet" body="Scorecards appear here after your calls are reviewed. Try a wider date range." />
          ) : null}

          {latest ? (
            <Card>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Label>Latest scorecard</Label>
                  <T size={17} weight="600">
                    {cardTitle(latest)}
                  </T>
                </View>
                <ScoreRing score={latest.score} />
              </View>
              {latest.strengths?.slice(0, 2).map((s) => <Point key={s} text={s} good />)}
              {latest.improvements?.slice(0, 2).map((s) => <Point key={s} text={s} good={false} />)}
              <Button text="View full scorecard" kind="soft" height={48} onPress={() => setSelected(latest)} />
            </Card>
          ) : null}

          {trend.length > 1 ? (
            <Card>
              <Label>Score trend</Label>
              <Bars values={trend.map((p) => p.score)} labels={trend.map((p, i) => (i === 0 || i === trend.length - 1 ? shortDay(p.day) : ''))} />
              <T size={13} color={colors.sub}>
                Daily average score, {shortDay(trend[0].day)} to {shortDay(trend[trend.length - 1].day)}. Latest: {trend[trend.length - 1].score}.
              </T>
            </Card>
          ) : null}

          <Label>Recommended drills</Label>
          {data.drills.length === 0 ? (
            <EmptyState icon={Target} title="No drills right now" body="Drills appear when scorecards highlight areas to practice." />
          ) : (
            data.drills.map((drill) => <DrillRow key={drill.id} drill={drill} busy={busyDrill === drill.id} onSet={(status) => setDrill(drill, status)} />)
          )}

          {data.scorecards.length > 1 ? (
            <>
              <Label>Reviewed calls</Label>
              <View>
                {data.scorecards.slice(0, limit).map((row) => (
                  <Pressable
                    key={row.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${cardTitle(row)}, score ${row.score}`}
                    onPress={() => setSelected(row)}
                    style={({ pressed }) => ({ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: colors.lineSoft, opacity: pressed ? 0.7 : 1 })}
                  >
                    <ScoreRing score={row.score} size={42} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <T size={16} weight="600" numberOfLines={1}>
                        {cardTitle(row)}
                      </T>
                      <T size={14} color={colors.sub} numberOfLines={1}>
                        {shortDay(row.date)} · {OUTCOME_LABEL[row.outcome] ?? row.outcome}
                      </T>
                    </View>
                    {row.outcome === 'sale' ? <Pill text="Sale" tone="green" /> : null}
                    <Chevron />
                  </Pressable>
                ))}
              </View>
              {data.scorecards.length > limit ? <Button text={`Show more (${data.scorecards.length - limit} left)`} kind="soft" height={48} onPress={() => setLimit((n) => n + PAGE)} /> : null}
            </>
          ) : null}
        </>
      ) : null}
      <ScorecardSheet row={selected} onClose={() => setSelected(null)} />
    </Screen>
  );
}
