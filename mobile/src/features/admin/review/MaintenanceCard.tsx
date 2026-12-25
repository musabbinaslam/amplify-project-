import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { colors } from '@/theme';
import { Button, Field, SettingRow, T, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { toast } from '@/store/toast';
import { broadcastsKey, getMaintenance, maintenanceKey, patchMaintenance } from './api';
import { BODY_MAX, TITLE_MAX, TimeChips, isoIn, type TimeChoice } from './notifyParts';
import { useResetOn } from './parts';

const END_CHOICES: TimeChoice[] = [
  { value: 'none', label: 'No end time', minutes: null },
  { value: '30', label: '30 min', minutes: 30 },
  { value: '60', label: '1 hour', minutes: 60 },
  { value: '120', label: '2 hours', minutes: 120 },
  { value: '240', label: '4 hours', minutes: 240 },
];
const KEEP: TimeChoice = { value: 'keep', label: 'Keep current', minutes: null };

const future = (iso?: string | null) => Boolean(iso) && new Date(iso as string).getTime() > Date.now();

/** Web-app maintenance banner: on/off, plus the title and message shown while it is on. Publishing also sends every user a high-priority in-app notification. */
export function MaintenanceCard() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: maintenanceKey, queryFn: getMaintenance });
  const server = query.data;
  const [active, setActive] = useState(false);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [end, setEnd] = useState('none');
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);

  const keepEnd = future(server?.endsAt);
  // The form follows the server: refill it whenever a fetch brings a different state.
  useResetOn(server ? JSON.stringify(server) : null, () => {
    setActive(Boolean(server?.active));
    setTitle(server?.title ?? '');
    setMessage(server?.message ?? '');
    setEnd(future(server?.endsAt) ? 'keep' : 'none');
    setTried(false);
  });

  const endChoices = useMemo(() => (keepEnd ? [KEEP, ...END_CHOICES] : END_CHOICES), [keepEnd]);
  const serverActive = Boolean(server?.active);
  const dirty = active && (!serverActive || title.trim() !== (server?.title ?? '') || message.trim() !== (server?.message ?? '') || end !== (keepEnd ? 'keep' : 'none'));
  const titleError = title.trim() ? null : 'Enter a title.';
  const messageError = message.trim() ? null : 'Enter a message.';

  const save = async (next: boolean) => {
    setBusy(true);
    try {
      await patchMaintenance({
        active: next,
        title: next ? title.trim() : '',
        message: next ? message.trim() : '',
        // A start time can only be set on the website; keep one that is already scheduled.
        startsAt: next && future(server?.startsAt) ? server?.startsAt ?? null : null,
        endsAt: next ? (end === 'keep' ? server?.endsAt ?? null : isoIn(END_CHOICES, end) ?? null) : null,
      });
      toast.success(next ? 'Maintenance update published.' : 'Maintenance mode turned off.');
      await Promise.all([qc.invalidateQueries({ queryKey: maintenanceKey }), qc.invalidateQueries({ queryKey: broadcastsKey })]);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save the maintenance state.'));
    } finally {
      setBusy(false);
    }
  };

  const onToggle = async (next: boolean) => {
    if (next || !serverActive) {
      setActive(next);
      return;
    }
    if (await confirm('Turn maintenance off?', 'Removes the web banner.', 'Turn off')) await save(false);
  };

  const onPublish = async () => {
    setTried(true);
    if (titleError || messageError) return;
    if (await confirm('Publish maintenance update?', 'The web app shows the banner. Every user also gets a high-priority in-app notification.', 'Publish')) await save(true);
  };

  return (
    <View style={{ backgroundColor: colors.card, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 4, paddingBottom: active ? 16 : 4, gap: 12 }}>
      <SettingRow
        title="Maintenance banner"
        sub={query.isError ? 'Could not load the current state. Pull down to retry.' : serverActive ? 'On. Web app shows the banner.' : 'Shows a banner in the web app.'}
        value={active}
        onChange={onToggle}
        disabled={!server || busy}
      />
      {active ? (
        <>
          <Field label="Banner title" placeholder="Scheduled maintenance" value={title} onChangeText={setTitle} maxLength={TITLE_MAX} editable={!busy} error={tried ? titleError : null} />
          <Field label="Banner message" placeholder="Dialer offline 11:00 PM – 11:30 PM EST." value={message} onChangeText={setMessage} maxLength={BODY_MAX} multiline editable={!busy} error={tried ? messageError : null} style={{ minHeight: 76 }} />
          <TimeChips label="Ends" options={endChoices} value={end} onChange={setEnd} disabled={busy} />
          {future(server?.startsAt) || keepEnd ? (
            <T size={13} color={colors.sub}>
              {[future(server?.startsAt) ? `Starts ${dateTime(server?.startsAt)}` : null, keepEnd ? `Currently ends ${dateTime(server?.endsAt)}` : null].filter(Boolean).join(' · ')}
            </T>
          ) : null}
          <Button text={serverActive ? 'Publish changes' : 'Publish maintenance update'} height={52} loading={busy} disabled={!dirty} onPress={onPublish} />
        </>
      ) : null}
    </View>
  );
}
