import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { AlertTriangle } from 'lucide-react-native';
import { colors, type Tone } from '@/theme';
import { Button, Pill, T } from '@/components/ui';
import { clock, dateTime, timer, titleCase } from '@/lib/format';
import { recordingSidOf } from '@/lib/recording';
import type { QaReview, QaStatus, QaViolation } from './api';
import { MiniLabel, PersonHead, PlayButton, ReviewCard, playbackText } from './parts';
import type { RecordingPlayer } from './useRecordingPlayer';

export const QA_TABS: { value: QaStatus; label: string }[] = [
  { value: 'pending_review', label: 'Needs review' },
  { value: 'processing', label: 'Analyzing' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: 'clear', label: 'Clear' },
];

const STATUS_TONE: Record<QaStatus, Tone> = { pending_review: 'yellow', processing: 'cyan', confirmed: 'red', dismissed: 'neutral', clear: 'green' };
const SEVERITY_TONE: Record<string, Tone> = { high: 'red', medium: 'yellow', low: 'neutral' };
const COLLAPSED_TURNS = 3;

export const qaAgent = (r: QaReview) => r.agentName || r.agentId;
export const qaStatusOf = (r: QaReview): QaStatus => r.qaAudioReview?.status ?? 'pending_review';

type Turn = { speaker: string | null; text: string };

/** The model returns either one line per turn or a single paragraph of "Agent: … Customer: …". */
function parseTranscript(raw?: string): Turn[] {
  const text = String(raw ?? '').trim();
  if (!text) return [];
  const speakerOf = (label: string) => (label.toLowerCase() === 'agent' ? 'Agent' : 'Customer');
  return text
    .split(/\n+|(?=\b(?:Agent|Customer|Caller|Prospect|User)\s*:)/i)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((part) => {
      const m = part.match(/^(Agent|Customer|Caller|Prospect|User)\s*:\s*(.*)$/i);
      return m ? { speaker: speakerOf(m[1]), text: m[2].trim() } : { speaker: null, text: part };
    })
    .filter((turn) => turn.text);
}

function Violation({ v }: { v: QaViolation }) {
  const severity = v.severity || 'medium';
  const facts = [v.timestampSec != null ? `At ${clock(v.timestampSec)}` : 'No timestamp', v.confidence != null ? `${Math.round(Number(v.confidence) * 100)}% confidence` : null].filter(Boolean).join(' · ');
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.redDim, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
        <AlertTriangle size={13} color={colors.red} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
          <T size={15} lh={1.35} color="#e4e2e2" style={{ flex: 1 }}>
            {v.ruleName || v.ruleId || 'Rule'}
          </T>
          <Pill text={titleCase(severity)} tone={SEVERITY_TONE[severity] ?? 'neutral'} height={24} />
        </View>
        {v.quote ? (
          <T size={14} lh={1.4} color={colors.textDim}>
            “{v.quote}”
          </T>
        ) : null}
        <T size={13} color={colors.sub}>
          {facts}
        </T>
      </View>
    </View>
  );
}

type Props = {
  review: QaReview;
  player: RecordingPlayer;
  busy: boolean;
  /** False while AI Flags is switched off or another analysis is being started. */
  canReanalyze: boolean;
  onConfirm: () => void;
  onDismiss: () => void;
  onReanalyze: () => void;
};

/** One AI-reviewed call: summary, rule violations, transcript and the review actions. */
export function AiFlagCard({ review: r, player, busy, canReanalyze, onConfirm, onDismiss, onReanalyze }: Props) {
  const [allTurns, setAllTurns] = useState(false);
  const qa = r.qaAudioReview ?? {};
  const status = qaStatusOf(r);
  const processing = status === 'processing';
  const violations = qa.violations ?? [];
  const turns = parseTranscript(qa.transcript);
  const shownTurns = allTurns ? turns : turns.slice(0, COLLAPSED_TURNS);
  const hasRecording = Boolean(recordingSidOf(r));
  const playId = `qa:${r.agentId}:${r.id}`;
  const when = dateTime(qa.generatedAt || r.createdAt);
  const tab = QA_TABS.find((t) => t.value === status);

  return (
    <ReviewCard>
      <PersonHead
        name={qaAgent(r)}
        meta={[r.campaignLabel || r.campaign || 'Unknown campaign', r.duration != null ? timer(r.duration) : null, when].filter(Boolean).join(' · ')}
        trail={status === 'pending_review' ? null : <Pill text={tab?.label ?? titleCase(status)} tone={STATUS_TONE[status] ?? 'neutral'} />}
      />
      {r.agentFlagged ? <Pill text="Agent is flagged" tone="red" /> : null}

      <MiniLabel>Summary</MiniLabel>
      {processing ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <ActivityIndicator color={colors.cyan} />
          <T size={15} lh={1.4} color="#e4e2e2" style={{ flex: 1 }}>
            The recording is being checked against your compliance rules.
          </T>
        </View>
      ) : (
        <T size={15} lh={1.4} color="#e4e2e2">
          {qa.summary || 'No summary.'}
        </T>
      )}

      {processing ? null : (
        <>
          <MiniLabel>Violations</MiniLabel>
          {violations.length ? (
            <View style={{ gap: 10 }}>
              {violations.map((v, i) => (
                <Violation key={`${v.ruleId ?? 'rule'}-${i}`} v={v} />
              ))}
            </View>
          ) : (
            <T size={15} color={colors.sub}>
              No rule violations recorded.
            </T>
          )}

          <MiniLabel>Transcript</MiniLabel>
          {turns.length ? (
            <View style={{ gap: 6 }}>
              {shownTurns.map((turn, i) => (
                <View key={i} style={{ backgroundColor: colors.card2, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12 }}>
                  <T size={14} lh={1.4} color={colors.textDim}>
                    {turn.speaker ? (
                      <T size={14} weight="600" color={turn.speaker === 'Agent' ? colors.text : colors.cyan}>
                        {turn.speaker}:{' '}
                      </T>
                    ) : null}
                    {turn.text}
                  </T>
                </View>
              ))}
              {turns.length > COLLAPSED_TURNS ? (
                <Pressable accessibilityRole="button" onPress={() => setAllTurns((v) => !v)} style={{ minHeight: 44, justifyContent: 'center' }}>
                  <T size={14} weight="600" color={colors.green}>
                    {allTurns ? 'Show less' : `Show full transcript (${turns.length} lines)`}
                  </T>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <T size={15} color={colors.sub}>
              No transcript available.
            </T>
          )}
        </>
      )}

      {qa.review?.note && status !== 'pending_review' ? (
        <>
          <MiniLabel>Reviewer note</MiniLabel>
          <T size={15} lh={1.4} color="#e4e2e2">
            {qa.review.note}
          </T>
        </>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
        <PlayButton player={player} id={playId} row={r} />
        <T size={14} color={colors.sub} tabular style={{ flex: 1 }}>
          {hasRecording ? playbackText(player, playId, 'Call recording') : 'No recording available'}
        </T>
      </View>

      {status === 'pending_review' ? (
        <View style={{ gap: 8 }}>
          <Button text="Confirm and flag agent" kind="danger" height={52} disabled={busy} onPress={onConfirm} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button text="Dismiss" kind="ghost" height={48} disabled={busy} onPress={onDismiss} style={{ flex: 1 }} />
            {hasRecording ? <Button text="Re-analyze" kind="ghost" height={48} disabled={busy || !canReanalyze} onPress={onReanalyze} style={{ flex: 1 }} /> : null}
          </View>
        </View>
      ) : status === 'clear' && hasRecording ? (
        <Button text="Re-analyze" kind="ghost" height={48} disabled={busy || !canReanalyze} onPress={onReanalyze} />
      ) : null}
    </ReviewCard>
  );
}
