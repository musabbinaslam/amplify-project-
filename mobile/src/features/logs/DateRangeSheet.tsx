import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { colors } from '@/theme';
import { Button, Label, Sheet, T } from '@/components/ui';
import { ymd } from '@/lib/format';
import { RANGE_PRESETS, rangeLabel, type LogRange } from './data';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** Picks the period shown in call logs: a preset, one day, or a range of days. */
export function DateRangeSheet({ visible, value, onClose, onChange }: { visible: boolean; value: LogRange; onClose: () => void; onChange: (next: LogRange) => void }) {
  const today = ymd();
  const applied = value.key === 'custom' && value.start ? { start: value.start, end: value.end ?? value.start } : null;
  const monthOf = (day?: string) => {
    const anchor = day ? new Date(`${day}T00:00:00`) : new Date();
    return new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  };
  const [month, setMonth] = useState(() => monthOf(applied?.start));
  const [start, setStart] = useState<string | null>(applied?.start ?? null);
  const [end, setEnd] = useState<string | null>(applied?.end ?? null);

  /** Leaves the sheet showing `range`, so days tapped but never applied are gone when it is opened again. */
  const leave = (range: { start: string; end: string } | null) => {
    setStart(range?.start ?? null);
    setEnd(range?.end ?? null);
    setMonth(monthOf(range?.start));
    onClose();
  };

  const weeks = useMemo(() => {
    const first = new Date(month);
    const days: (string | null)[] = Array.from({ length: first.getDay() }, () => null);
    const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    for (let d = 1; d <= count; d += 1) days.push(ymd(new Date(month.getFullYear(), month.getMonth(), d)));
    while (days.length % 7) days.push(null);
    return Array.from({ length: days.length / 7 }, (_, w) => days.slice(w * 7, w * 7 + 7));
  }, [month]);

  const pickDay = (day: string) => {
    // First tap starts a range, second tap (same day or later) ends it, anything else starts over.
    if (start && end === start && day >= start) setEnd(day);
    else {
      setStart(day);
      setEnd(day);
    }
  };

  const shift = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  const atCurrentMonth = month.getFullYear() === new Date().getFullYear() && month.getMonth() === new Date().getMonth();
  const picked: LogRange | null = start ? { key: 'custom', start, end: end ?? start } : null;

  return (
    <Sheet
      visible={visible}
      onClose={() => leave(applied)}
      title="Show calls from"
      footer={
        <Button
          text={picked ? `Show ${rangeLabel(picked)}` : 'Pick a day'}
          disabled={!picked}
          onPress={() => {
            if (!picked?.start) return;
            onChange(picked);
            leave({ start: picked.start, end: picked.end ?? picked.start });
          }}
        />
      }
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {RANGE_PRESETS.map((preset) => {
          const on = value.key === preset.key;
          return (
            <Pressable
              key={preset.key}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => {
                onChange({ key: preset.key });
                leave(null);
              }}
              style={{ height: 44, paddingHorizontal: 15, borderRadius: 22, borderWidth: 1, borderColor: on ? colors.text : 'rgba(255,255,255,0.14)', backgroundColor: on ? colors.text : colors.soft, justifyContent: 'center' }}
            >
              <T size={14} weight="500" color={on ? colors.onGreen : colors.text}>
                {preset.label}
              </T>
            </Pressable>
          );
        })}
      </View>

      <Label>Or pick a day or a range</Label>

      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => shift(-1)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <ChevronLeft size={22} color={colors.text} />
          </Pressable>
          <T size={16} weight="600">
            {month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </T>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next month"
            accessibilityState={{ disabled: atCurrentMonth }}
            disabled={atCurrentMonth}
            onPress={() => shift(1)}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: atCurrentMonth ? 0.3 : 1 }}
          >
            <ChevronRight size={22} color={colors.text} />
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row' }}>
          {WEEKDAYS.map((d, i) => (
            <T key={i} size={12} color={colors.label} center style={{ flex: 1 }}>
              {d}
            </T>
          ))}
        </View>
        {weeks.map((week, w) => (
          <View key={w} style={{ flexDirection: 'row' }}>
            {week.map((day, i) => {
              if (!day) return <View key={i} style={{ flex: 1, height: 44 }} />;
              const future = day > today;
              const edge = day === start || day === end;
              const inside = !!start && !!end && day > start && day < end;
              return (
                <Pressable
                  key={day}
                  accessibilityRole="button"
                  accessibilityLabel={new Date(`${day}T00:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
                  accessibilityState={{ selected: edge || inside, disabled: future }}
                  disabled={future}
                  onPress={() => pickDay(day)}
                  style={{ flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: inside ? colors.greenDim : 'transparent' }}
                >
                  <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: edge ? colors.green : 'transparent', borderWidth: day === today && !edge ? 1 : 0, borderColor: colors.lineStrong }}>
                    <T size={15} weight={edge ? '600' : '400'} color={edge ? colors.onGreen : future ? '#5c5c5c' : colors.text} tabular>
                      {Number(day.slice(8))}
                    </T>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </Sheet>
  );
}
