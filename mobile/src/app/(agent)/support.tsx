import { useState } from 'react';
import { Segmented, TopBar } from '@/components/ui';
import { Chat } from '@/features/support/Chat';
import { EmailForm } from '@/features/support/EmailForm';

type Mode = 'chat' | 'email';
const MODES: { value: Mode; label: string }[] = [
  { value: 'chat', label: 'Live chat' },
  { value: 'email', label: 'Email' },
];

/** Support: a live chat thread with the support desk, or a ticket by email. */
export default function SupportScreen() {
  const [mode, setMode] = useState<Mode>('chat');
  const header = (
    <>
      <TopBar title="Support" />
      <Segmented options={MODES} value={mode} onChange={setMode} />
    </>
  );
  return mode === 'chat' ? <Chat header={header} /> : <EmailForm header={header} />;
}
