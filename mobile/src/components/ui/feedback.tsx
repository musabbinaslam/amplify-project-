import type { ComponentType, ReactNode } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { colors, radius } from '@/theme';
import { T } from './Text';
import { Button } from './controls';

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <View accessibilityLabel={label} style={{ paddingVertical: 48, alignItems: 'center', gap: 12 }}>
      <ActivityIndicator color={colors.green} />
      <T size={14} color={colors.sub}>
        {label}
      </T>
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <View style={{ paddingVertical: 32, alignItems: 'center', gap: 12 }}>
      <T size={17} weight="600" center>
        Couldn't load this
      </T>
      <T size={14} color={colors.sub} center lh={1.4}>
        {message || 'Check your connection and try again.'}
      </T>
      {onRetry ? <Button text="Try again" kind="soft" height={48} onPress={onRetry} /> : null}
    </View>
  );
}

export function EmptyState({ icon: Icon, title, body, action }: { icon?: ComponentType<{ size?: number; color?: string }>; title: string; body?: string; action?: ReactNode }) {
  return (
    <View style={{ paddingVertical: 36, paddingHorizontal: 12, alignItems: 'center', gap: 10 }}>
      {Icon ? <Icon size={28} color={colors.label} /> : null}
      <T size={17} weight="600" center>
        {title}
      </T>
      {body ? (
        <T size={14} color={colors.sub} center lh={1.4}>
          {body}
        </T>
      ) : null}
      {action}
    </View>
  );
}

/** Inline notice: error, warning or info. */
export function Banner({ text, tone = 'red', action }: { text: string; tone?: 'red' | 'yellow' | 'green' | 'cyan'; action?: ReactNode }) {
  const map = { red: [colors.red, colors.redDim], yellow: [colors.yellow, colors.yellowDim], green: [colors.green, colors.greenDim], cyan: [colors.cyan, colors.cyanDim] } as const;
  const [fg, bg] = map[tone];
  return (
    <View accessibilityRole="alert" style={{ padding: 14, borderRadius: radius.lg, backgroundColor: bg, gap: 10 }}>
      <T size={14} weight="500" color={fg} lh={1.4}>
        {text}
      </T>
      {action}
    </View>
  );
}

type SheetProps = { visible: boolean; onClose: () => void; title?: string; children: ReactNode; footer?: ReactNode; scroll?: boolean };

/** Bottom sheet for pickers, forms and details. */
export function Sheet({ visible, onClose, title, children, footer, scroll = true }: SheetProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.scrim }} />
        <View style={{ maxHeight: '88%', backgroundColor: colors.card, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, borderWidth: 1, borderBottomWidth: 0, borderColor: colors.line, paddingBottom: Math.max(insets.bottom, 16) }}>
          <View style={{ alignItems: 'center', paddingTop: 10 }}>
            <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: '#3a3a3a' }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 8, minHeight: 52 }}>
            <T size={20} weight="600" style={{ flex: 1 }} accessibilityRole="header">
              {title}
            </T>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={8} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 }}>
              <X size={22} color={colors.sub} />
            </Pressable>
          </View>
          {scroll ? (
            <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12, gap: 14 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {children}
            </ScrollView>
          ) : (
            <View style={{ paddingHorizontal: 20, paddingBottom: 12, gap: 14 }}>{children}</View>
          )}
          {footer ? <View style={{ paddingHorizontal: 20, paddingTop: 8, gap: 10 }}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Native confirm dialog. Resolves true when the user confirms. */
export function confirm(title: string, message?: string, confirmText = 'Confirm', destructive = false): Promise<boolean> {
  if (Platform.OS === 'web') {
    return Promise.resolve(typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(message ? `${title}\n\n${message}` : title) : true);
  }
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmText, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}
