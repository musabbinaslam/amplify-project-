import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { colors } from '@/theme';
import { Button, Grid, Screen, T } from '@/components/ui';
import { US_STATES } from '@/lib/constants';
import { useAuth } from '@/store/auth';
import { useDialer } from '@/store/dialer';
import { StepHeader } from '@/features/call/parts';

/** Go-live step 3: the states this agent is licensed in. Calls only route from these. */
export default function SetupStates() {
  const profile = useAuth((s) => s.profile);
  const draft = useDialer((s) => s.draft);
  const liveStates = useDialer((s) => s.licensedStates);
  const setDraft = useDialer((s) => s.setDraft);
  const initial = draft.states.length ? draft.states : liveStates.length ? liveStates : profile?.licensedStates ?? [];
  const [picked, setPicked] = useState<Set<string>>(new Set(initial));

  useEffect(() => {
    setDraft({ states: [...picked] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked]);

  const presets = useMemo(() => {
    const saved = (profile?.statePresets ?? []).map((p) => ({ id: p.id, label: `${p.name} · ${p.states.length}`, states: p.states }));
    const licence = profile?.licensedStates?.length ? [{ id: 'profile', label: `My licenses · ${profile.licensedStates.length}`, states: profile.licensedStates }] : [];
    return [...licence, ...saved];
  }, [profile]);

  const toggle = (code: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });

  const count = picked.size;

  return (
    <Screen
      gap={14}
      footer={
        count > 0 ? (
          <Button text={`Continue with ${count} state${count === 1 ? '' : 's'}`} onPress={() => router.push('/setup/review')} />
        ) : (
          <Button text="Pick at least one state" kind="soft" disabled />
        )
      }
    >
      <StepHeader step={3} title="Licensed states" sub="Calls route to the states you pick." />

      {presets.length > 0 ? (
        <View style={{ gap: 10 }}>
          <T size={12} weight="500" color={colors.label} upper>
            Saved categories
          </T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {presets.map((p) => (
              <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`Use ${p.label}`} onPress={() => setPicked(new Set(p.states))} style={{ height: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.lineStrong, justifyContent: 'center' }}>
                <T size={14} weight="500">
                  {p.label}
                </T>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T size={12} weight="500" color={colors.label} upper>
            All states
          </T>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            <Pressable accessibilityRole="button" onPress={() => setPicked(new Set(US_STATES.map(([code]) => code)))} style={{ height: 44, paddingHorizontal: 10, justifyContent: 'center' }}>
              <T size={14} weight="600" color={colors.green}>
                Select all
              </T>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setPicked(new Set())} style={{ height: 44, paddingHorizontal: 10, justifyContent: 'center' }}>
              <T size={14} weight="600">
                Clear
              </T>
            </Pressable>
          </View>
        </View>
        <Grid cols={7} gap={6}>
          {US_STATES.map(([code, name]) => {
            const on = picked.has(code);
            return (
              <Pressable
                key={code}
                accessibilityRole="checkbox"
                accessibilityLabel={name}
                accessibilityState={{ checked: on }}
                onPress={() => toggle(code)}
                style={{ height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.green : colors.card2, borderWidth: 1, borderColor: on ? colors.green : colors.line }}
              >
                <T size={13} weight="600" color={on ? colors.onGreen : colors.text}>
                  {code}
                </T>
              </Pressable>
            );
          })}
        </Grid>
      </View>
    </Screen>
  );
}
