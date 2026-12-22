import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { colors } from '@/theme';
import { Banner, Sheet, T } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { DISPOSITIONS } from '@/lib/constants';
import type { CallLog } from '@/lib/types';
import { toast } from '@/store/toast';
import { updateDisposition } from './data';

/** Changes the outcome logged for a past call. */
export function DispositionSheet({ log, visible, onClose }: { log: CallLog; visible: boolean; onClose: () => void }) {
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = async (value: string) => {
    if (saving) return;
    if (value === log.disposition) return onClose();
    setSaving(value);
    setError(null);
    try {
      await updateDisposition(log, value);
      toast.success('Disposition updated');
      onClose();
    } catch (err) {
      setError(errorMessage(err, 'The disposition could not be updated. Try again.'));
    } finally {
      setSaving(null);
    }
  };

  return (
    <Sheet visible={visible} onClose={saving ? () => {} : onClose} title="Change disposition">
      {error ? <Banner text={error} /> : null}
      <View accessibilityRole="radiogroup">
        {DISPOSITIONS.map((d, i) => {
          const on = d.value === log.disposition;
          return (
            <Pressable
              key={d.value}
              accessibilityRole="radio"
              accessibilityState={{ selected: on, checked: on, disabled: !!saving, busy: saving === d.value }}
              disabled={!!saving}
              onPress={() => pick(d.value)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, borderBottomWidth: i === DISPOSITIONS.length - 1 ? 0 : 1, borderBottomColor: colors.lineSoft, opacity: pressed || (saving && saving !== d.value) ? 0.6 : 1 })}
            >
              <T size={16} weight={on ? '600' : '400'} style={{ flex: 1 }}>
                {d.label}
              </T>
              {saving === d.value ? <ActivityIndicator color={colors.green} /> : on ? <Check size={20} color={colors.green} /> : null}
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}
