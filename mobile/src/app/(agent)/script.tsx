import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ChevronDown, Plus } from 'lucide-react-native';
import { colors } from '@/theme';
import { Button, Card, ErrorState, Loading, Screen, T, TopBar } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { IconButton, KeyboardFrame, SaveStatus, Select, type SelectOption } from '@/features/profile/kit';
import { saveScriptValues, useCustomScripts, useScriptValues } from '@/features/scripts/api';
import { AddScriptSheet, CustomScriptPanel } from '@/features/scripts/custom';
import { DEFAULT_SCRIPT_ID, SCRIPTS, SCRIPT_OPTIONS, type ScriptValues } from '@/features/scripts/data';
import { SectionBody } from '@/features/scripts/SectionBody';

type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

const CUSTOM = 'custom_';
const number = (index: number) => String(index + 1).padStart(2, '0');

/** Call scripts: pick one, read it section by section, and fill in the blanks (saved to the profile like the website). */
export default function ScriptScreen() {
  const saved = useScriptValues();
  const custom = useCustomScripts();
  const [selected, setSelected] = useState(DEFAULT_SCRIPT_ID);
  const [drafts, setDrafts] = useState<Record<string, ScriptValues>>({});
  const [open, setOpen] = useState(0);
  const [adding, setAdding] = useState(false);
  const [status, setStatus] = useState<SaveState>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<{ id: string; values: ScriptValues } | null>(null);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const job = pending.current;
    if (!job) return;
    pending.current = null;
    setStatus('saving');
    try {
      await saveScriptValues(job.id, job.values);
      setStatus(pending.current ? 'dirty' : 'saved');
    } catch {
      pending.current = pending.current ?? job; // keep it for the next try
      setStatus('error');
    }
  }, []);

  // Leaving the screen saves whatever is still waiting.
  useEffect(() => () => void flush(), [flush]);

  const isCustom = selected.startsWith(CUSTOM);
  const customScript = isCustom ? custom.data?.find((s) => `${CUSTOM}${s.id}` === selected) : undefined;
  const script = isCustom ? undefined : SCRIPTS[selected];
  const values: ScriptValues = drafts[selected] ?? saved.data?.[selected] ?? {};

  const onChange = (fieldId: string, value: unknown) => {
    const next = { ...values, [fieldId]: value };
    setDrafts((d) => ({ ...d, [selected]: next }));
    pending.current = { id: selected, values: next };
    setStatus('dirty');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 2000); // same delay as the website
  };

  const choose = (next: string) => {
    void flush();
    setSelected(next);
    setOpen(0);
    setStatus('idle');
  };

  const options: SelectOption<string>[] = [
    ...SCRIPT_OPTIONS.map((o) => ({ ...o, group: custom.data?.length ? 'CallsFlow scripts' : undefined })),
    ...(custom.data ?? []).map((s) => ({ value: `${CUSTOM}${s.id}`, label: s.title, group: 'My custom scripts' })),
  ];

  const refresh = () => {
    saved.refetch();
    custom.refetch();
  };

  return (
    <KeyboardFrame>
      <Screen gap={14} onRefresh={refresh} refreshing={saved.isRefetching || custom.isRefetching}>
        <TopBar title="Script" right={<IconButton icon={Plus} label="Add script" onPress={() => setAdding(true)} />} />

        <Select label="Call script" labelStyle="caps" value={selected} options={options} onChange={choose} />

        {saved.isLoading ? (
          <Loading label="Loading your script" />
        ) : saved.isError && !saved.data ? (
          <ErrorState message={errorMessage(saved.error)} onRetry={refresh} />
        ) : isCustom ? (
          customScript ? (
            <CustomScriptPanel key={customScript.id} script={customScript} onDeleted={() => choose(DEFAULT_SCRIPT_ID)} />
          ) : custom.isLoading ? (
            <Loading />
          ) : (
            <ErrorState message="This script is no longer available." onRetry={() => choose(DEFAULT_SCRIPT_ID)} />
          )
        ) : script ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 20 }}>
              <T size={14} color={colors.sub} style={{ flex: 1 }} numberOfLines={1}>
                {script.subtitle}
              </T>
              <SaveStatus state={status} />
            </View>
            {status === 'error' ? <Button text="Save again" kind="soft" height={48} onPress={() => void flush()} /> : null}

            <View>
              {script.sections.map((section, index) =>
                index === open ? (
                  <Card key={section.id} style={{ marginVertical: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <T size={14} color={colors.green} tabular style={{ width: 26 }}>
                        {number(index)}
                      </T>
                      <T size={17} weight="600" style={{ flex: 1 }} accessibilityRole="header">
                        {section.title}
                      </T>
                    </View>
                    <SectionBody section={section} values={values} onChange={onChange} />
                    {index < script.sections.length - 1 ? <Button text={`Next: ${script.sections[index + 1].title}`} kind="soft" height={48} onPress={() => setOpen(index + 1)} /> : null}
                  </Card>
                ) : (
                  <Pressable
                    key={section.id}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: false }}
                    accessibilityLabel={`${section.title}, section ${index + 1}`}
                    onPress={() => setOpen(index)}
                    style={({ pressed }) => ({ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: colors.lineSoft, opacity: pressed ? 0.7 : 1 })}
                  >
                    <T size={14} color={colors.label} tabular style={{ width: 26 }}>
                      {number(index)}
                    </T>
                    <T size={16} weight="500" style={{ flex: 1 }} numberOfLines={2}>
                      {section.title}
                    </T>
                    <ChevronDown size={20} color={colors.label} />
                  </Pressable>
                ),
              )}
            </View>
          </>
        ) : null}
      </Screen>
      <AddScriptSheet visible={adding} onClose={() => setAdding(false)} onAdded={(s) => choose(`${CUSTOM}${s.id}`)} />
    </KeyboardFrame>
  );
}
