import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { colors, fontFor } from '@/theme';
import { T } from './Text';

type ButtonKind = 'primary' | 'ghost' | 'danger' | 'soft';

const buttonStyles: Record<ButtonKind, { bg: string; fg: string; border?: string }> = {
  primary: { bg: colors.green, fg: colors.onGreen },
  ghost: { bg: 'transparent', fg: colors.text, border: 'rgba(255,255,255,0.2)' },
  danger: { bg: colors.redButton, fg: colors.text },
  soft: { bg: colors.soft, fg: colors.text },
};

type ButtonProps = {
  text: string;
  onPress?: () => void;
  kind?: ButtonKind;
  height?: number;
  icon?: ReactNode;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

export function Button({ text, onPress, kind = 'primary', height = 56, icon, disabled, loading, style, accessibilityLabel }: ButtonProps) {
  const s = buttonStyles[kind];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? text}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        { height, paddingHorizontal: 20, borderRadius: height / 2, backgroundColor: s.bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
        s.border ? { borderWidth: 1, borderColor: s.border } : null,
        off && { opacity: 0.45 },
        pressed && { opacity: 0.8 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={s.fg} /> : icon}
      <T size={17} weight="600" color={s.fg} numberOfLines={1}>
        {text}
      </T>
    </Pressable>
  );
}

type FieldProps = TextInputProps & { label: string; hint?: string; error?: string | null };

export function Field({ label, hint, error, style, multiline, ...rest }: FieldProps) {
  return (
    <View style={{ gap: 6 }}>
      <T size={14} weight="500" color={colors.textDim}>
        {label}
      </T>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#6f6c6c"
        selectionColor={colors.green}
        multiline={multiline}
        {...rest}
        style={[
          { minHeight: 52, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: error ? colors.red : colors.lineStrong, backgroundColor: colors.card, color: colors.text, fontSize: 16, fontFamily: fontFor('400') },
          multiline ? { paddingTop: 14, paddingBottom: 14, minHeight: 112, textAlignVertical: 'top' } : null,
          style,
        ]}
      />
      {error ? (
        <T size={13} color={colors.red}>
          {error}
        </T>
      ) : hint ? (
        <T size={13} color={colors.sub}>
          {hint}
        </T>
      ) : null}
    </View>
  );
}

export function Switch({ value, onChange, label, disabled }: { value: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={{ width: 56, height: 44, justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}
    >
      <View style={{ width: 56, height: 32, borderRadius: 16, backgroundColor: value ? colors.green : colors.switchOff, paddingHorizontal: 3, justifyContent: 'center', alignItems: value ? 'flex-end' : 'flex-start' }}>
        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: value ? colors.onGreen : colors.text }} />
      </View>
    </Pressable>
  );
}

/** Title, helper line and a switch. */
export function SettingRow({ title, sub, value, onChange, disabled }: { title: string; sub?: string; value: boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <T size={16} weight="600">
          {title}
        </T>
        {sub ? (
          <T size={14} lh={1.35} color={colors.sub}>
            {sub}
          </T>
        ) : null}
      </View>
      <Switch value={value} onChange={onChange} label={title} disabled={disabled} />
    </View>
  );
}

/** Segmented control: one option selected. */
export function Segmented<V extends string>({ options, value, onChange }: { options: readonly (V | { value: V; label: string })[]; value: V; onChange: (next: V) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4, padding: 4, borderRadius: 16, backgroundColor: colors.track }}>
      {options.map((opt) => {
        const v = typeof opt === 'string' ? opt : opt.value;
        const label = typeof opt === 'string' ? opt : opt.label;
        const on = v === value;
        return (
          <Pressable key={v} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onChange(v)} style={{ flex: 1, height: 44, paddingHorizontal: 4, borderRadius: 12, backgroundColor: on ? colors.text : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
            <T size={14} weight="600" color={on ? colors.onGreen : colors.textDim} numberOfLines={1}>
              {label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Toggle chip (state picker, filters). */
export function Chip({ text, selected, onPress, disabled, style }: { text: string; selected?: boolean; onPress?: () => void; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      accessibilityLabel={text}
      disabled={disabled}
      onPress={onPress}
      style={[
        { height: 44, paddingHorizontal: 14, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? colors.green : colors.card2, borderWidth: 1, borderColor: selected ? colors.green : colors.line, opacity: disabled ? 0.4 : 1 },
        style,
      ]}
    >
      <T size={14} weight="600" color={selected ? colors.onGreen : colors.text} numberOfLines={1}>
        {text}
      </T>
    </Pressable>
  );
}
