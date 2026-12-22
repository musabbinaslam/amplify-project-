import { useState, type ComponentType, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { Check, ChevronDown } from 'lucide-react-native';
import { colors } from '@/theme';
import { Sheet, T } from '@/components/ui';

type IconType = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/** Keeps text inputs above the iOS keyboard (same rule as the kit's Sheet). */
export function KeyboardFrame({ children }: { children: ReactNode }) {
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      {children}
    </KeyboardAvoidingView>
  );
}

/** 44 pt round icon button for header actions. `filled` is the green primary style. */
export function IconButton({ icon: Icon, label, onPress, filled, disabled, size = 44 }: { icon: IconType; label: string; onPress?: () => void; filled?: boolean; disabled?: boolean; size?: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: filled ? colors.green : 'transparent', opacity: disabled ? 0.4 : pressed ? 0.7 : 1 })}
    >
      <Icon size={22} color={filled ? colors.onGreen : colors.text} strokeWidth={2.2} />
    </Pressable>
  );
}

export type SelectOption<V extends string> = { value: V; label: string; group?: string };

/** Dropdown: a field that opens a sheet with one option to pick. */
export function Select<V extends string>({ label, title, value, options, onChange, placeholder = 'Select', labelStyle = 'field' }: { label: string; title?: string; value: V | ''; options: SelectOption<V>[]; onChange: (next: V) => void; placeholder?: string; labelStyle?: 'field' | 'caps' }) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <View style={{ gap: 6 }}>
      {labelStyle === 'caps' ? (
        <T size={12} weight="500" color={colors.label} upper>
          {label}
        </T>
      ) : (
        <T size={14} weight="500" color={colors.textDim}>
          {label}
        </T>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? placeholder}`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({ height: 52, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.card, flexDirection: 'row', alignItems: 'center', gap: 8, opacity: pressed ? 0.8 : 1 })}
      >
        <T size={16} color={current ? colors.text : '#6f6c6c'} numberOfLines={1} style={{ flex: 1 }}>
          {current?.label ?? placeholder}
        </T>
        <ChevronDown size={20} color={colors.sub} />
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title={title ?? label}>
        <View>
          {options.map((opt, i) => {
            const header = opt.group && opt.group !== options[i - 1]?.group ? opt.group : null;
            const on = opt.value === value;
            return (
              <View key={opt.value}>
                {header ? (
                  <T size={12} weight="500" color={colors.label} upper style={{ paddingTop: 14, paddingBottom: 4 }}>
                    {header}
                  </T>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    setOpen(false);
                    if (!on) onChange(opt.value);
                  }}
                  style={({ pressed }) => ({ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: colors.lineSoft, opacity: pressed ? 0.7 : 1 })}
                >
                  <T size={16} weight={on ? '600' : '400'} style={{ flex: 1 }}>
                    {opt.label}
                  </T>
                  {on ? <Check size={20} color={colors.green} /> : null}
                </Pressable>
              </View>
            );
          })}
        </View>
      </Sheet>
    </View>
  );
}

/** "Last saved" style status line used by autosaving screens. */
export function SaveStatus({ state }: { state: 'idle' | 'dirty' | 'saving' | 'saved' | 'error' }) {
  const map = { idle: ['', colors.label], dirty: ['Unsaved changes', colors.label], saving: ['Saving…', colors.label], saved: ['Saved', colors.green], error: ['Could not save. Check your connection.', colors.red] } as const;
  const [text, color] = map[state];
  if (!text) return null;
  return (
    <T size={13} color={color} accessibilityLiveRegion="polite">
      {text}
    </T>
  );
}
