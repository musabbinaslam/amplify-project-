import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import { useToastStore } from '@/store/toast';
import { T } from './Text';

/** Renders queued toasts; mounted once in the root layout. */
export function ToastHost() {
  const insets = useSafeAreaInsets();
  const { toasts, dismiss } = useToastStore();
  if (toasts.length === 0) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, top: insets.top + 8, gap: 8, zIndex: 100 }}>
      {toasts.map((t) => {
        const fg = t.tone === 'error' ? colors.red : t.tone === 'success' ? colors.green : colors.text;
        return (
          <Pressable key={t.id} accessibilityRole="alert" onPress={() => dismiss(t.id)} style={{ paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, backgroundColor: '#242424', borderWidth: 1, borderColor: colors.lineStrong }}>
            <T size={15} weight="500" color={fg} lh={1.35}>
              {t.text}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}
