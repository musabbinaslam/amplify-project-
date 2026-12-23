import { Children, useState, type ReactNode } from 'react';
import { Pressable, TextInput, View, type TextInputProps } from 'react-native';
import { Check, ChevronDown, Eye, EyeOff } from 'lucide-react-native';
import { colors, fontFor } from '@/theme';
import { Sheet, T } from '@/components/ui';
import { COUNTRIES } from './countries';

// Same box as the kit's Field, for inputs that need something inside or beside them.
const box = (error?: string | null | boolean) =>
  ({ minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: error ? colors.red : colors.lineStrong, backgroundColor: colors.card }) as const;
const inputText = { color: colors.text, fontSize: 16, fontFamily: fontFor('400') } as const;

function FieldLabel({ text }: { text: string }) {
  return (
    <T size={14} weight="500" color={colors.textDim}>
      {text}
    </T>
  );
}

function FieldNote({ error, hint }: { error?: string | null; hint?: string }) {
  if (!error && !hint) return null;
  return (
    <T size={13} color={error ? colors.red : colors.sub}>
      {error || hint}
    </T>
  );
}

type PasswordProps = Omit<TextInputProps, 'secureTextEntry'> & {
  label: string;
  error?: string | null;
  /** Red outline without a message (the page shows the message elsewhere). */
  invalid?: boolean;
  hint?: string;
  visible: boolean;
  onToggleVisible?: () => void;
};

/** Password input with a show/hide button. Without `onToggleVisible` it follows another field's toggle. */
export function PasswordField({ label, error, invalid, hint, visible, onToggleVisible, style, ...rest }: PasswordProps) {
  const Icon = visible ? EyeOff : Eye;
  return (
    <View style={{ gap: 6 }}>
      <FieldLabel text={label} />
      <View style={[box(error || invalid), { flexDirection: 'row', alignItems: 'center' }]}>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor="#6f6c6c"
          selectionColor={colors.green}
          autoCapitalize="none"
          autoCorrect={false}
          {...rest}
          secureTextEntry={!visible}
          style={[inputText, { flex: 1, minHeight: 50, paddingLeft: 16, paddingRight: onToggleVisible ? 4 : 16 }, style]}
        />
        {onToggleVisible ? (
          <Pressable accessibilityRole="button" accessibilityLabel={visible ? 'Hide password' : 'Show password'} onPress={onToggleVisible} style={{ width: 48, height: 50, alignItems: 'center', justifyContent: 'center' }}>
            <Icon size={20} color={colors.sub} />
          </Pressable>
        ) : null}
      </View>
      <FieldNote error={error} hint={hint} />
    </View>
  );
}

function OptionRow({ text, meta, selected, onPress }: { text: string; meta?: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={meta ? `${text} ${meta}` : text} onPress={onPress} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, borderBottomWidth: 1, borderBottomColor: colors.lineSoft }, pressed && { opacity: 0.7 }]}>
      <T size={16} weight={selected ? '600' : '400'} color={selected ? colors.green : colors.text} style={{ flex: 1 }} numberOfLines={1}>
        {text}
      </T>
      {meta ? (
        <T size={15} color={colors.sub} tabular>
          {meta}
        </T>
      ) : null}
      <View style={{ width: 20 }}>{selected ? <Check size={20} color={colors.green} /> : null}</View>
    </Pressable>
  );
}

/** Drop-down: shows the chosen option and opens a sheet to change it. */
export function SelectField({ label, value, options, onChange, error, placeholder = 'Select an option' }: { label: string; value: string; options: readonly string[]; onChange: (next: string) => void; error?: string | null; placeholder?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <FieldLabel text={label} />
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value || placeholder}`} onPress={() => setOpen(true)} style={({ pressed }) => [box(error), { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 16, paddingRight: 12 }, pressed && { opacity: 0.8 }]}>
        <T size={16} color={value ? colors.text : '#6f6c6c'} style={{ flex: 1 }} numberOfLines={1}>
          {value || placeholder}
        </T>
        <ChevronDown size={20} color={colors.sub} />
      </Pressable>
      <FieldNote error={error} />
      <Sheet visible={open} onClose={() => setOpen(false)} title={label}>
        <View accessibilityRole="radiogroup">
          {options.map((opt) => (
            <OptionRow
              key={opt}
              text={opt}
              selected={opt === value}
              onPress={() => {
                onChange(opt);
                setOpen(false);
              }}
            />
          ))}
        </View>
      </Sheet>
    </View>
  );
}

/** Country code picker plus the local number, like the website's phone row. */
export function PhoneField({ label, country, onCountry, value, onChangeText, error }: { label: string; country: string; onCountry: (code: string) => void; value: string; onChangeText: (next: string) => void; error?: string | null }) {
  const [open, setOpen] = useState(false);
  const current = COUNTRIES.find((c) => c.code === country) ?? COUNTRIES[0];
  return (
    <View style={{ gap: 6 }}>
      <FieldLabel text={label} />
      <View style={[box(error), { flexDirection: 'row', alignItems: 'center' }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Country code: ${current.name} ${current.dial}`} onPress={() => setOpen(true)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 50, paddingLeft: 16, paddingRight: 10, borderRightWidth: 1, borderRightColor: colors.lineStrong }, pressed && { opacity: 0.7 }]}>
          <T size={16} weight="500" tabular>
            {current.dial}
          </T>
          <ChevronDown size={18} color={colors.sub} />
        </Pressable>
        <TextInput
          accessibilityLabel={label}
          placeholder={current.dial === '+1' ? '(555) 000-0000' : 'Mobile number'}
          placeholderTextColor="#6f6c6c"
          selectionColor={colors.green}
          keyboardType="phone-pad"
          autoComplete="tel-national"
          textContentType="telephoneNumber"
          value={value}
          onChangeText={onChangeText}
          style={[inputText, { flex: 1, minHeight: 50, paddingHorizontal: 14 }]}
        />
      </View>
      <FieldNote error={error} />
      <Sheet visible={open} onClose={() => setOpen(false)} title="Country code">
        <View accessibilityRole="radiogroup">
          {COUNTRIES.map((c) => (
            <OptionRow
              key={c.code}
              text={c.name}
              meta={c.dial}
              selected={c.code === current.code}
              onPress={() => {
                onCountry(c.code);
                setOpen(false);
              }}
            />
          ))}
        </View>
      </Sheet>
    </View>
  );
}

/** Outlined toggle from the sign-up design: green outline and tint when chosen. */
export function ChoicePill({ text, selected, onPress, round, error }: { text: string; selected: boolean; onPress: () => void; round?: boolean; error?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={text}
      onPress={onPress}
      style={({ pressed }) => [
        { height: 44, paddingHorizontal: 14, borderRadius: round ? 22 : 14, borderWidth: 1.5, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
        { borderColor: selected ? colors.green : error ? colors.red : 'rgba(255,255,255,0.14)', backgroundColor: selected ? colors.greenDim : colors.card },
        pressed && { opacity: 0.8 },
      ]}
    >
      {selected ? <Check size={16} color={colors.green} strokeWidth={2.6} /> : null}
      <T size={14} weight="600" color={selected ? colors.green : colors.text} numberOfLines={1}>
        {text}
      </T>
    </Pressable>
  );
}

/** Labelled group of toggles with its own error line. */
export function ChoiceGroup({ label, error, children, grid }: { label: string; error?: string | null; children: ReactNode; grid?: boolean }) {
  return (
    <View style={{ gap: 8 }}>
      <FieldLabel text={label} />
      {grid ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {Children.map(children, (child) => (
            <View style={{ flex: 1 }}>{child}</View>
          ))}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>
      )}
      <FieldNote error={error} />
    </View>
  );
}

export function CheckRow({ checked, onToggle, label, disabled }: { checked: boolean; onToggle: () => void; label: string; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked, disabled: !!disabled }} accessibilityLabel={label} disabled={disabled} onPress={onToggle} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, opacity: disabled ? 0.6 : 1 }}>
      <View style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: checked ? colors.green : '#7a7a7a', backgroundColor: checked ? colors.green : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {checked ? <Check size={18} color={colors.onGreen} strokeWidth={3} /> : null}
      </View>
      <T size={16} lh={1.3} style={{ flex: 1 }}>
        {label}
      </T>
    </Pressable>
  );
}
