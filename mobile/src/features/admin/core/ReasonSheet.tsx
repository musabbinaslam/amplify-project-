import { useState } from 'react';
import { colors } from '@/theme';
import { Button, Field, Sheet, T } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { toast } from '@/store/toast';

type Props = {
  visible: boolean;
  onClose: () => void;
  title: string;
  body?: string;
  label: string;
  placeholder?: string;
  initial?: string;
  /** Shortest reason the server accepts; 0 makes the reason optional. */
  minLength?: number;
  maxLength?: number;
  confirmText: string;
  danger?: boolean;
  /** Runs the action. The sheet closes when it resolves and shows the error when it throws. */
  onSubmit: (reason: string) => Promise<unknown>;
};

/** Sheet that asks for a written reason before an admin action. */
export function ReasonSheet({ visible, onClose, title, body, label, placeholder, initial = '', minLength = 0, maxLength = 500, confirmText, danger, onSubmit }: Props) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);

  // Reset the text each time the sheet opens.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setText(initial);
  }

  const reason = text.trim();
  const tooShort = reason.length < minLength;

  const submit = async () => {
    setBusy(true);
    try {
      await onSubmit(reason);
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={busy ? () => {} : onClose}
      title={title}
      footer={<Button text={confirmText} kind={danger ? 'danger' : 'primary'} loading={busy} disabled={tooShort} onPress={submit} />}
    >
      {body ? (
        <T size={15} color={colors.textDim} lh={1.4}>
          {body}
        </T>
      ) : null}
      <Field
        label={label}
        value={text}
        onChangeText={setText}
        placeholder={placeholder}
        multiline
        maxLength={maxLength}
        editable={!busy}
        hint={minLength > 0 ? (tooShort ? `At least ${minLength} characters (${reason.length}/${minLength}).` : undefined) : 'Optional.'}
        style={{ minHeight: 96 }}
      />
    </Sheet>
  );
}
