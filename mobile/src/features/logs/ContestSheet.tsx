import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Paperclip, X } from 'lucide-react-native';
import { colors, fontFor } from '@/theme';
import { Banner, Button, Grid, Label, Sheet, T } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { CONTEST_CATEGORIES } from '@/lib/constants';
import { money } from '@/lib/format';
import type { CallLog } from '@/lib/types';
import { toast } from '@/store/toast';
import { CONTEST_WINDOW_HOURS, MAX_PROOF_BYTES, MAX_PROOF_FILES, MAX_PROOF_TOTAL_BYTES, MIN_CONTEST_REASON, submitContest, withinContestWindow, type ProofFile } from './data';

const megabytes = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`;

/** Asks for a billed call to be reviewed: category, what happened, optional proof. */
export function ContestSheet({ log, visible, onClose }: { log: CallLog; visible: boolean; onClose: () => void }) {
  const [category, setCategory] = useState<string>(CONTEST_CATEGORIES[0].value);
  const [reason, setReason] = useState('');
  const [proof, setProof] = useState<ProofFile[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addProof = async () => {
    setError(null);
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'application/pdf'], multiple: true, copyToCacheDirectory: true });
      if (picked.canceled) return;
      const next = [...proof];
      for (const asset of picked.assets) {
        if (next.length >= MAX_PROOF_FILES) {
          setError(`You can attach up to ${MAX_PROOF_FILES} files.`);
          break;
        }
        const mimeType = asset.mimeType || (/\.pdf$/i.test(asset.name) ? 'application/pdf' : 'image/jpeg');
        if (!mimeType.startsWith('image/') && mimeType !== 'application/pdf') {
          setError(`“${asset.name}” is not an image or a PDF.`);
          continue;
        }
        if ((asset.size ?? 0) > MAX_PROOF_BYTES) {
          setError(`“${asset.name}” is ${megabytes(asset.size ?? 0)}. Each file must be under ${megabytes(MAX_PROOF_BYTES)}.`);
          continue;
        }
        if (next.some((f) => f.uri === asset.uri)) continue;
        next.push({ uri: asset.uri, name: asset.name, mimeType, size: asset.size, file: asset.file });
      }
      const total = next.reduce((sum, f) => sum + (f.size ?? 0), 0);
      if (total > MAX_PROOF_TOTAL_BYTES) return setError(`Those files add up to ${megabytes(total)}. Keep the total under ${megabytes(MAX_PROOF_TOTAL_BYTES)}.`);
      setProof(next);
    } catch {
      setError('Files could not be opened on this device. You can still submit without proof.');
    }
  };

  const submit = async () => {
    if (sending) return;
    if (reason.trim().length < MIN_CONTEST_REASON) return setError(`Please explain what happened (at least ${MIN_CONTEST_REASON} characters).`);
    if (!withinContestWindow(log)) return setError(`Contests must be submitted within ${CONTEST_WINDOW_HOURS} hours of the call.`);
    setSending(true);
    setError(null);
    try {
      await submitContest(log, { category, reason, proof });
      toast.success('Contest submitted. Our team will review it shortly.');
      setReason('');
      setProof([]);
      onClose();
    } catch (err) {
      setError(errorMessage(err, 'The contest could not be submitted. Try again.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={sending ? () => {} : onClose} title="Contest call charge" footer={<Button text="Submit contest" loading={sending} onPress={submit} />}>
      <T size={14} color={colors.sub} lh={1.4}>
        This call was billed at {money(log.cost, { cents: true })}. Contests must be submitted within {CONTEST_WINDOW_HOURS} hours of the call. We already have the recording when one exists.
      </T>

      <View style={{ gap: 8 }}>
        <Label>Category</Label>
        <Grid cols={2}>
          {CONTEST_CATEGORIES.map((c) => {
            const on = c.value === category;
            return (
              <Pressable
                key={c.value}
                accessibilityRole="radio"
                accessibilityState={{ selected: on, checked: on }}
                onPress={() => setCategory(c.value)}
                style={{ minHeight: 56, paddingVertical: 6, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5, borderColor: on ? colors.green : 'rgba(255,255,255,0.14)', backgroundColor: on ? colors.greenDim : colors.soft, justifyContent: 'center' }}
              >
                <T size={14} weight="600" lh={1.25} color={on ? colors.green : colors.text}>
                  {c.label}
                </T>
              </Pressable>
            );
          })}
        </Grid>
      </View>

      <View style={{ gap: 6 }}>
        <T size={14} weight="500" color={colors.textDim}>
          What happened?
        </T>
        <TextInput
          accessibilityLabel="What happened?"
          multiline
          value={reason}
          onChangeText={setReason}
          editable={!sending}
          maxLength={2000}
          placeholder="Describe the issue with this call…"
          placeholderTextColor="#6f6c6c"
          selectionColor={colors.green}
          style={{ height: 96, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.soft, color: colors.text, fontSize: 16, fontFamily: fontFor('400'), textAlignVertical: 'top' }}
        />
      </View>

      {proof.map((file) => (
        <View key={file.uri} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingLeft: 14, borderRadius: 14, backgroundColor: colors.soft }}>
          <Paperclip size={16} color={colors.sub} />
          <T size={14} numberOfLines={1} style={{ flex: 1 }}>
            {file.name}
          </T>
          {file.size ? (
            <T size={13} color={colors.sub} tabular>
              {megabytes(file.size)}
            </T>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${file.name}`} disabled={sending} onPress={() => setProof(proof.filter((f) => f.uri !== file.uri))} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <X size={18} color={colors.sub} />
          </Pressable>
        </View>
      ))}

      {proof.length < MAX_PROOF_FILES ? (
        <View style={{ gap: 6 }}>
          <Button text={proof.length ? 'Add another file' : 'Add proof'} kind="ghost" height={48} icon={<Paperclip size={18} color={colors.text} />} disabled={sending} onPress={addProof} />
          <T size={13} color={colors.sub} center>
            Optional. Up to {MAX_PROOF_FILES} screenshots or PDFs, {megabytes(MAX_PROOF_BYTES)} each.
          </T>
        </View>
      ) : null}

      {error ? <Banner text={error} /> : null}
    </Sheet>
  );
}
