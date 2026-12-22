import { Linking, Pressable, View } from 'react-native';
import { FileText } from 'lucide-react-native';
import { colors } from '@/theme';
import { Button, Pill, T } from '@/components/ui';
import { withToken } from '@/lib/api';
import { CONTEST_CATEGORIES } from '@/lib/constants';
import { cents, dateTime, money, phone, timer, titleCase } from '@/lib/format';
import { recordingSidOf } from '@/lib/recording';
import { toast } from '@/store/toast';
import type { Contest, ProofFile } from './api';
import { MiniLabel, PersonHead, PlayButton, ReviewCard, playbackText } from './parts';
import type { RecordingPlayer } from './useRecordingPlayer';

export const contestCategory = (value?: string) => CONTEST_CATEGORIES.find((c) => c.value === value)?.label ?? (value ? titleCase(value) : 'No category');
export const contestAgent = (c: Contest) => c.agentName || c.agentId;

async function openProof(file: ProofFile) {
  if (!file.url) return;
  try {
    // Proof files are served by the API and need the admin's token in the URL.
    await Linking.openURL(await withToken(file.url));
  } catch {
    toast.error('Could not open this proof file.');
  }
}

type Props = { contest: Contest; player: RecordingPlayer; busy: boolean; onApprove: () => void; onDeny: () => void };

/** One contested charge: who, what they said, the recording, and the decision. */
export function ContestCard({ contest: c, player, busy, onApprove, onDeny }: Props) {
  const pending = c.status === 'pending';
  const proofs = c.proofFiles ?? [];
  const hasRecording = Boolean(recordingSidOf(c));
  const playId = `contest:${c.id}`;
  return (
    <ReviewCard>
      <PersonHead
        name={contestAgent(c)}
        meta={`${c.campaignLabel || c.campaign || 'Unknown campaign'} · ${money(c.cost)} · ${timer(c.duration ?? 0)}`}
        trail={pending ? null : <Pill text={c.status === 'approved' ? 'Approved' : 'Denied'} tone={c.status === 'approved' ? 'green' : 'red'} />}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <Pill text={contestCategory(c.category)} tone="neutral" />
        <T size={13} color={colors.sub} style={{ flexShrink: 1 }} numberOfLines={1}>
          {c.callerPhone ? `${phone(c.callerPhone)} · ` : ''}
          {dateTime(c.submittedAt) || 'Date unknown'}
        </T>
      </View>
      <T size={15} lh={1.4} color="#e4e2e2">
        {c.agentReason ? `“${c.agentReason}”` : 'No explanation given.'}
      </T>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
        <PlayButton player={player} id={playId} row={c} />
        <T size={14} color={colors.sub} tabular style={{ flex: 1 }}>
          {hasRecording ? playbackText(player, playId, proofs.length ? 'Recording · proof attached' : 'Recording') : proofs.length ? 'No recording · proof attached' : 'No recording or proof files'}
        </T>
      </View>

      {proofs.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {proofs.map((f, i) => (
            <Pressable
              key={f.proofId || f.url || i}
              accessibilityRole="button"
              accessibilityLabel={`Open proof file ${f.name || i + 1}`}
              onPress={() => openProof(f)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, maxWidth: '100%', paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.card2, opacity: pressed ? 0.7 : 1 })}
            >
              <FileText size={16} color={colors.textDim} />
              <T size={14} weight="500" numberOfLines={1} style={{ flexShrink: 1 }}>
                {f.name || 'Proof file'}
              </T>
            </Pressable>
          ))}
        </View>
      ) : null}

      {pending ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button text="Deny" kind="ghost" height={48} disabled={busy} onPress={onDeny} style={{ flex: 1 }} />
          <Button text={`Approve & credit ${money(c.cost)}`} height={48} disabled={busy} onPress={onApprove} style={{ flex: 2, paddingHorizontal: 12 }} />
        </View>
      ) : (
        <View style={{ gap: 4 }}>
          <MiniLabel>{c.status === 'approved' ? 'Approval note' : 'Denial reason'}</MiniLabel>
          <T size={15} lh={1.4} color="#e4e2e2">
            {c.adminNote || 'No note recorded.'}
          </T>
          <T size={13} color={colors.sub}>
            {c.status === 'approved' && c.refundAmountCents ? `${cents(c.refundAmountCents)} credited · ` : ''}
            {c.reviewedAt ? `Reviewed ${dateTime(c.reviewedAt)}` : 'Review date unknown'}
          </T>
        </View>
      )}
    </ReviewCard>
  );
}
