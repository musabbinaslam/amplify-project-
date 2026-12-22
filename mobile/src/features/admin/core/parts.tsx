import { useState, type ComponentType, type ReactNode } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { Check, ChevronDown, Search, X } from 'lucide-react-native';
import { colors, fontFor } from '@/theme';
import { Sheet, T } from '@/components/ui';

type IconType = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/** Tab-screen title (28 px in the design) with an optional element on the right. */
export function PageTitle({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44 }}>
        <T size={28} weight="600" numberOfLines={1} style={{ flexShrink: 1 }} accessibilityRole="header">
          {title}
        </T>
        {right}
      </View>
      {sub ? (
        <T size={15} color={colors.sub} lh={1.4}>
          {sub}
        </T>
      ) : null}
    </View>
  );
}

/** The grey "Admin" tag next to page titles. */
export function AdminTag() {
  return (
    <View style={{ height: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: colors.avatar, justifyContent: 'center', flexShrink: 0 }}>
      <T size={13} weight="600">
        Admin
      </T>
    </View>
  );
}

/** Round 44 pt icon button. */
export function IconButton({ icon: Icon, label, onPress, filled, disabled }: { icon: IconType; label: string; onPress: () => void; filled?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: filled ? colors.green : 'transparent', opacity: disabled ? 0.4 : pressed ? 0.7 : 1 })}
    >
      <Icon size={22} color={filled ? colors.onGreen : colors.text} />
    </Pressable>
  );
}

/** Filter pill from the design: white when selected. */
export function FilterChip({ text, selected, onPress, trailing }: { text: string; selected?: boolean; onPress: () => void; trailing?: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        height: 44,
        paddingHorizontal: 14,
        borderRadius: 22,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: selected ? colors.text : colors.card,
        borderWidth: 1,
        borderColor: selected ? colors.text : 'rgba(255,255,255,0.14)',
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <T size={14} weight="500" color={selected ? colors.onGreen : colors.text} numberOfLines={1}>
        {text}
      </T>
      {trailing}
    </Pressable>
  );
}

/** One horizontally scrolling row of chips that bleeds to the screen edges. */
export function ChipRow({ children }: { children: ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

type SearchProps = { value: string; onChange: (text: string) => void; placeholder: string; onSubmit?: () => void; autoCapitalize?: 'none' | 'sentences' };

export function SearchField({ value, onChange, placeholder, onSubmit, autoCapitalize = 'none' }: SearchProps) {
  return (
    <View style={{ height: 50, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', paddingLeft: 14 }}>
      <Search size={18} color={colors.label} />
      <TextInput
        accessibilityLabel={placeholder}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="#6f6c6c"
        selectionColor={colors.green}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        returnKeyType="search"
        onSubmitEditing={onSubmit}
        style={{ flex: 1, height: 50, paddingHorizontal: 12, color: colors.text, fontSize: 16, fontFamily: fontFor('400') }}
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => onChange('')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <X size={18} color={colors.sub} />
        </Pressable>
      ) : null}
    </View>
  );
}

type Option<V extends string> = { value: V; label: string };

/** A chip that opens a list of choices in a sheet (stands in for the website's dropdowns). */
export function SelectChip<V extends string>({ title, prefix, options, value, onChange, highlight }: { title: string; prefix?: string; options: readonly Option<V>[]; value: V; onChange: (next: V) => void; highlight?: boolean }) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  const text = `${prefix ? `${prefix}: ` : ''}${current?.label ?? title}`;
  return (
    <>
      <FilterChip text={text} selected={highlight} onPress={() => setOpen(true)} trailing={<ChevronDown size={16} color={highlight ? colors.onGreen : colors.sub} />} />
      <Sheet visible={open} onClose={() => setOpen(false)} title={title}>
        <View>
          {options.map((opt, i) => {
            const on = opt.value === value;
            return (
              <Pressable
                key={opt.value}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={opt.label}
                onPress={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                style={({ pressed }) => ({ minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottomWidth: i === options.length - 1 ? 0 : 1, borderBottomColor: colors.lineSoft, opacity: pressed ? 0.7 : 1 })}
              >
                <T size={16} weight={on ? '600' : '400'} style={{ flex: 1 }}>
                  {opt.label}
                </T>
                {on ? <Check size={20} color={colors.green} /> : null}
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </>
  );
}

/** Coloured square + text, for chart legends. */
export function Legend({ items }: { items: { color: string; label: string }[] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6 }}>
      {items.map((item) => (
        <View key={item.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: item.color }} />
          <T size={13} color={colors.sub}>
            {item.label}
          </T>
        </View>
      ))}
    </View>
  );
}

/** Label on the left, value on the right, with a thin bar underneath. */
export function BarRow({ label, value, pct, color = colors.green, onPress }: { label: string; value: string; pct: number; color?: string; onPress?: () => void }) {
  const body = (
    <View style={{ gap: 6, paddingVertical: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
        <T size={15} numberOfLines={1} style={{ flex: 1 }}>
          {label}
        </T>
        <T size={15} weight="600" tabular>
          {value}
        </T>
      </View>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
        <View style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: 6, borderRadius: 3, backgroundColor: color }} />
      </View>
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${value}`} onPress={onPress} style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
      {body}
    </Pressable>
  );
}
