import { View } from 'react-native';
import { ArrowDownLeft, X } from 'lucide-react-native';
import { Bubble, ListRow, Pill } from '@/components/ui';
import type { CallLog } from '@/lib/types';
import { KIND_TONE, callBadge, callKind, callMeta, campaignName } from './data';

type RowLog = Pick<CallLog, 'id' | 'campaign' | 'campaignLabel' | 'createdAt' | 'timestamp' | 'duration' | 'status' | 'isBillable' | 'disposition' | 'cost' | 'refunded' | 'contestStatus'>;

/** One call in a list: campaign, when and how it went, and what it cost. */
export function LogRow({ log, onPress, last }: { log: RowLog; onPress?: () => void; last?: boolean }) {
  const kind = callKind(log);
  const badge = callBadge(log);
  const meta = callMeta(log);
  return (
    <ListRow
      height={74}
      last={last}
      onPress={onPress}
      accessibilityLabel={`${campaignName(log)}, ${meta}, ${badge.text}`}
      lead={<Bubble icon={kind === 'missed' ? X : ArrowDownLeft} tone={KIND_TONE[kind]} />}
      title={campaignName(log)}
      meta={meta}
      trail={
        // Pill aligns itself to the top of its parent, so give it one that the row can centre.
        <View>
          <Pill text={badge.text} tone={badge.tone} />
        </View>
      }
    />
  );
}
