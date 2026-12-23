import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Pencil, Plus, Trash2 } from 'lucide-react-native';
import { colors } from '@/theme';
import { Button, Card, Field, Grid, Label, Sheet, T, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { US_STATES } from '@/lib/constants';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';

type Preset = { id: string; name: string; states: string[] };
type Editing = { kind: 'licensed' } | { kind: 'preset'; preset: Preset | null };

const MAX_PRESETS = 20; // server limit
const ORDER = US_STATES.map(([code]) => code);
const sorted = (codes: Iterable<string>) => {
  const set = new Set(codes);
  return ORDER.filter((code) => set.has(code));
};
const summary = (codes: string[]) => (codes.length === 0 ? 'None selected' : codes.length > 8 ? `${codes.slice(0, 8).join(', ')} +${codes.length - 8} more` : codes.join(', '));

function StateGrid({ picked, onToggle }: { picked: Set<string>; onToggle: (code: string) => void }) {
  return (
    <Grid cols={7} gap={6}>
      {US_STATES.map(([code, name]) => {
        const on = picked.has(code);
        return (
          <Pressable
            key={code}
            accessibilityRole="checkbox"
            accessibilityLabel={name}
            accessibilityState={{ checked: on }}
            onPress={() => onToggle(code)}
            style={{ height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.green : colors.card2, borderWidth: 1, borderColor: on ? colors.green : colors.line }}
          >
            <T size={13} weight="600" color={on ? colors.onGreen : colors.text}>
              {code}
            </T>
          </Pressable>
        );
      })}
    </Grid>
  );
}

/** Sheet for the licensed-state list or one saved preset (name + states). Mount with a fresh `key` per edit. */
function StatesSheet({ editing, onClose }: { editing: Editing; onClose: () => void }) {
  const profile = useAuth((s) => s.profile);
  const patchProfile = useAuth((s) => s.patchProfile);
  const preset = editing.kind === 'preset' ? editing.preset : null;
  const [name, setName] = useState(preset?.name ?? '');
  const [picked, setPicked] = useState<Set<string>>(new Set(editing.kind === 'licensed' ? profile?.licensedStates ?? [] : preset?.states ?? []));
  const [saving, setSaving] = useState(false);

  const toggle = (code: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });

  const save = async () => {
    const states = sorted(picked);
    setSaving(true);
    try {
      if (editing.kind === 'licensed') {
        await patchProfile({ licensedStates: states });
        toast.success('Licensed states saved');
      } else {
        const label = name.trim().slice(0, 40);
        if (!label) return toast.error('Give this preset a name.');
        if (states.length === 0) return toast.error('Pick at least one state.');
        const current = profile?.statePresets ?? [];
        const next = preset ? current.map((p) => (p.id === preset.id ? { ...p, name: label, states } : p)) : [...current, { id: `preset_${Date.now()}`, name: label, states }];
        await patchProfile({ statePresets: next });
        toast.success(preset ? 'Preset updated' : 'Preset saved');
      }
      onClose();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  const count = picked.size;
  return (
    <Sheet
      visible
      onClose={onClose}
      title={editing.kind === 'licensed' ? 'Licensed states' : preset ? 'Edit preset' : 'New preset'}
      footer={<Button text={editing.kind === 'licensed' ? `Save ${count} state${count === 1 ? '' : 's'}` : 'Save preset'} loading={saving} disabled={saving} onPress={save} />}
    >
      {editing.kind === 'preset' ? <Field label="Preset name" value={name} onChangeText={setName} placeholder="e.g. South" maxLength={40} autoCapitalize="words" /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T size={14} color={colors.sub}>
          {count} selected
        </T>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          <Pressable accessibilityRole="button" onPress={() => setPicked(new Set(ORDER))} style={{ height: 44, paddingHorizontal: 10, justifyContent: 'center' }}>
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
      <StateGrid picked={picked} onToggle={toggle} />
    </Sheet>
  );
}

/** Licensed states and the saved state presets offered when going live. */
export function StatesCard() {
  const profile = useAuth((s) => s.profile);
  const patchProfile = useAuth((s) => s.patchProfile);
  const [editing, setEditing] = useState<(Editing & { key: number }) | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const licensed = sorted(profile?.licensedStates ?? []);
  const presets = profile?.statePresets ?? [];

  const open = (next: Editing) => setEditing({ ...next, key: Date.now() });

  const remove = async (preset: Preset) => {
    if (!(await confirm('Delete this preset?', `"${preset.name}" will be removed. Your licensed states stay as they are.`, 'Delete', true))) return;
    setRemoving(preset.id);
    try {
      await patchProfile({ statePresets: presets.filter((p) => p.id !== preset.id) });
      toast.success('Preset deleted');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not delete the preset. Try again.'));
    } finally {
      setRemoving(null);
    }
  };

  return (
    <>
      <Card>
        <Label>Licensed states</Label>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <T size={17} weight="600">
              {licensed.length} state{licensed.length === 1 ? '' : 's'}
            </T>
            <T size={14} color={colors.sub} lh={1.4}>
              {summary(licensed)}
            </T>
          </View>
          <Button text="Edit" kind="soft" height={44} style={{ paddingHorizontal: 18 }} accessibilityLabel="Edit licensed states" onPress={() => open({ kind: 'licensed' })} />
        </View>
      </Card>

      <Card>
        <Label>State presets</Label>
        <T size={14} color={colors.sub} lh={1.4}>
          Saved groups of states you can pick with one tap when you go live.
        </T>
        {presets.map((preset) => (
          <View key={preset.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 56, paddingLeft: 12, borderRadius: 12, backgroundColor: colors.card2 }}>
            <View style={{ flex: 1, gap: 2, paddingVertical: 8 }}>
              <T size={16} weight="600" numberOfLines={1}>
                {preset.name}
              </T>
              <T size={13} color={colors.sub} numberOfLines={1}>
                {preset.states.length} state{preset.states.length === 1 ? '' : 's'} · {summary(sorted(preset.states))}
              </T>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`Rename or edit ${preset.name}`} disabled={removing !== null} onPress={() => open({ kind: 'preset', preset })} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Pencil size={18} color={colors.text} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${preset.name}`} disabled={removing !== null} onPress={() => remove(preset)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: removing === preset.id ? 0.4 : 1 }}>
              <Trash2 size={18} color={colors.red} />
            </Pressable>
          </View>
        ))}
        {presets.length < MAX_PRESETS ? <Button text="New preset" kind="ghost" height={48} icon={<Plus size={18} color={colors.text} />} onPress={() => open({ kind: 'preset', preset: null })} /> : null}
      </Card>

      {editing ? <StatesSheet key={editing.key} editing={editing} onClose={() => setEditing(null)} /> : null}
    </>
  );
}
