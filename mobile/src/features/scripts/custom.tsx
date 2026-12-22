import { useState } from 'react';
import { View } from 'react-native';
import { Pencil, Trash2 } from 'lucide-react-native';
import { colors } from '@/theme';
import { Button, Card, Field, Sheet, T, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { ago } from '@/lib/format';
import { toast } from '@/store/toast';
import { createCustomScript, deleteCustomScript, updateCustomScript, type CustomScript } from './api';

/** New custom script, typed or pasted in. */
export function AddScriptSheet({ visible, onClose, onAdded }: { visible: boolean; onClose: () => void; onAdded: (script: CustomScript) => void }) {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const done = (script: CustomScript, message: string) => {
    toast.success(message);
    setTitle('');
    setText('');
    onAdded(script);
    onClose();
  };

  const save = async () => {
    if (!title.trim() || !text.trim()) return toast.error('Enter a title and the script text.');
    setBusy(true);
    try {
      done(await createCustomScript(title, text), 'Script created');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Add custom script"
      footer={
        <Button text="Save script" onPress={save} loading={busy} disabled={busy} />
      }
    >
      <Field label="Script title" value={title} onChangeText={setTitle} placeholder="e.g. My life insurance pitch" maxLength={200} />
      <Field label="Script content" value={text} onChangeText={setText} placeholder="Type or paste your script here..." multiline style={{ minHeight: 180 }} />
    </Sheet>
  );
}

/** A custom script: readable by default, with edit and delete. Mount with `key={script.id}`. */
export function CustomScriptPanel({ script, onDeleted }: { script: CustomScript; onDeleted: () => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(script.text);
  const [busy, setBusy] = useState<null | 'save' | 'delete'>(null);

  const save = async () => {
    setBusy('save');
    try {
      await updateCustomScript(script.id, { text: draft });
      toast.success('Custom script saved');
      setEditing(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!(await confirm('Delete this script?', `"${script.title}" will be removed for good.`, 'Delete', true))) return;
    setBusy('delete');
    try {
      await deleteCustomScript(script.id);
      toast.success('Script deleted');
      onDeleted();
    } catch (err) {
      toast.error(errorMessage(err));
      setBusy(null);
    }
  };

  const paragraphs = script.text.split(/\n{2,}|\r\n\r\n/).map((p) => p.trim()).filter(Boolean);

  return (
    <Card gap={14}>
      <View style={{ gap: 2 }}>
        <T size={12} weight="500" color={colors.label} upper>
          Custom script{script.updatedAt ? ` · edited ${ago(script.updatedAt)}` : ''}
        </T>
        <T size={20} weight="600" lh={1.25} accessibilityRole="header">
          {script.title}
        </T>
      </View>

      {editing ? (
        <>
          <Field label="Script content" value={draft} onChangeText={setDraft} multiline autoFocus style={{ minHeight: 260 }} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button text="Cancel" kind="ghost" height={48} style={{ flex: 1 }} disabled={busy !== null} onPress={() => { setDraft(script.text); setEditing(false); }} />
            <Button text="Save" height={48} style={{ flex: 1 }} loading={busy === 'save'} disabled={busy !== null || draft === script.text} onPress={save} />
          </View>
        </>
      ) : (
        <>
          {paragraphs.length ? (
            paragraphs.map((p, i) => (
              <T key={i} size={17} lh={1.45} color="#f0eeee">
                {p}
              </T>
            ))
          ) : (
            <T size={15} color={colors.sub}>
              This script is empty. Tap Edit to add the text.
            </T>
          )}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button text="Edit" kind="soft" height={48} style={{ flex: 1 }} icon={<Pencil size={17} color={colors.text} />} disabled={busy !== null} onPress={() => setEditing(true)} />
            <Button text="Delete" kind="ghost" height={48} style={{ flex: 1 }} icon={<Trash2 size={17} color={colors.text} />} loading={busy === 'delete'} disabled={busy !== null} onPress={remove} />
          </View>
        </>
      )}
    </Card>
  );
}
