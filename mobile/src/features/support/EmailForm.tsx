import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { FileText, ImageIcon, Paperclip, X } from 'lucide-react-native';
import { colors } from '@/theme';
import { Bubble, Button, Field, ListRow, Screen, Sheet, T } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { toast } from '@/store/toast';
import { KeyboardFrame, Select } from '@/features/profile/kit';
import { EMAIL_CATEGORIES, sendSupportEmail, type EmailCategory } from './api';
import { checkFiles, fileSize, pickDocuments, pickImages, UPLOAD_LIMITS, type PickedFile } from './files';

/** Opens a support ticket by email, with optional screenshots or files. */
export function EmailForm({ header }: { header: ReactNode }) {
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<EmailCategory | ''>('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [picker, setPicker] = useState(false);
  const [sending, setSending] = useState(false);
  const [tried, setTried] = useState(false);

  const missing = { subject: !subject.trim(), category: !category, description: !description.trim() };

  const add = async (kind: 'image' | 'file') => {
    setPicker(false);
    try {
      const picked = kind === 'image' ? await pickImages(true) : await pickDocuments(undefined, true);
      if (picked.length === 0) return;
      const next = [...files, ...picked];
      const problem = checkFiles(next);
      if (problem) return toast.error(problem);
      setFiles(next);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not open your files. Check the app permissions and try again.'));
    }
  };

  const send = async () => {
    setTried(true);
    if (missing.subject || missing.category || missing.description || !category) return toast.error('Fill in the subject, category and description.');
    setSending(true);
    try {
      const out = await sendSupportEmail({ subject: subject.trim(), category, description: description.trim(), files });
      toast.success(out?.warning || "Support request sent. Check your inbox for a confirmation. We'll reply within 24 hours.");
      setSubject('');
      setCategory('');
      setDescription('');
      setFiles([]);
      setTried(false);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not send your request. Try again.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardFrame>
      <Screen gap={14} footer={<Button text="Send email" onPress={send} loading={sending} disabled={sending} />}>
        {header}
        <View style={{ gap: 4 }}>
          <T size={22} weight="600" accessibilityRole="header">
            New ticket
          </T>
          <T size={14} color={colors.sub} lh={1.4}>
            We read every email. Attach screenshots if it helps.
          </T>
        </View>

        <Field label="Subject" value={subject} onChangeText={setSubject} placeholder="Short summary" maxLength={150} error={tried && missing.subject ? 'Enter a subject.' : undefined} />
        <View style={{ gap: 6 }}>
          <Select label="Category" value={category} options={EMAIL_CATEGORIES.map((c) => ({ value: c, label: c }))} onChange={setCategory} placeholder="Select a category" />
          {tried && missing.category ? (
            <T size={13} color={colors.red}>
              Choose a category.
            </T>
          ) : null}
        </View>
        <Field label="Description" value={description} onChangeText={setDescription} placeholder="What can we help with?" multiline maxLength={5000} style={{ minHeight: 120 }} error={tried && missing.description ? 'Describe what you need help with.' : undefined} />

        {files.map((file, i) => (
          <View key={`${file.uri}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingLeft: 14, borderRadius: 12, backgroundColor: colors.card }}>
            <FileText size={18} color={colors.sub} />
            <View style={{ flex: 1 }}>
              <T size={15} numberOfLines={1}>
                {file.name}
              </T>
              {file.size ? (
                <T size={12} color={colors.label}>
                  {fileSize(file.size)}
                </T>
              ) : null}
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${file.name}`} disabled={sending} onPress={() => setFiles((list) => list.filter((_, j) => j !== i))} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
              <X size={18} color={colors.sub} />
            </Pressable>
          </View>
        ))}
        <Button text={files.length ? `Add files (${files.length} of ${UPLOAD_LIMITS.maxFiles})` : 'Add files'} kind="ghost" height={48} icon={<Paperclip size={18} color={colors.text} />} disabled={sending || files.length >= UPLOAD_LIMITS.maxFiles} onPress={() => setPicker(true)} />
      </Screen>

      <Sheet visible={picker} onClose={() => setPicker(false)} title="Add files">
        <View>
          <ListRow lead={<Bubble icon={ImageIcon} tone="cyan" />} title="Photo library" meta="Screenshots and photos" onPress={() => add('image')} />
          <ListRow lead={<Bubble icon={FileText} tone="neutral" />} title="File" meta="PDF, Word, Excel, CSV, text or ZIP" onPress={() => add('file')} last />
        </View>
        <T size={13} color={colors.sub}>
          Up to {UPLOAD_LIMITS.maxFiles} files, 10 MB each, 20 MB together.
        </T>
      </Sheet>
    </KeyboardFrame>
  );
}
