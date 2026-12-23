import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Phone } from 'lucide-react-native';
import { colors } from '@/theme';
import { Banner, Button, Card, Field, Grid, Screen, Stat, T } from '@/components/ui';
import { DISPOSITIONS } from '@/lib/constants';
import { cents, dateTime, money, timer } from '@/lib/format';
import { useDialer } from '@/store/dialer';
import { toast } from '@/store/toast';
import { submitDisposition } from '@/services/voice/session';
import { useWallet } from '@/features/shared/queries';
import { callSubtitle, callTitle, maskedPhone } from '@/features/call/parts';
import { saveCallNote, useCallNotes } from '@/features/call/callNotes';

/** After a call: the agent must log the outcome before calls resume. */
export default function Disposition() {
  const pending = useDialer((s) => s.pendingDisposition);
  const wallet = useWallet();
  const notes = useCallNotes();
  const [picked, setPicked] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!pending) {
    return (
      <Screen footer={<Button text="Back to calls" onPress={() => router.replace('/')} />}>
        <T size={30} weight="600">
          All caught up
        </T>
        <T size={16} color={colors.sub}>
          There is no call waiting for an outcome.
        </T>
      </Screen>
    );
  }

  const submit = async () => {
    if (!picked || saving) return;
    setSaving(true);
    setError(null);
    try {
      await submitDisposition(picked);
      saveCallNote(`Call ${maskedPhone(pending.from)} · ${dateTime(pending.endedAt)}`, notes.text).catch(() => toast.error('The outcome was saved, but your note was not. Add it from Notes.'));
      notes.setText('');
      toast.success('Outcome saved. You’re back online.');
    } catch (err) {
      setError((err as Error).message || 'Could not save the outcome. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      gap={18}
      footer={
        <>
          {picked ? <Button text="Submit and go back online" height={60} loading={saving} onPress={submit} /> : <Button text="Pick a disposition to continue" height={60} kind="soft" disabled />}
          <T size={14} color={colors.sub} center>
            New calls are paused until you submit.
          </T>
        </>
      }
    >
      <View style={{ gap: 6, marginTop: 8 }}>
        <T size={30} weight="600" accessibilityRole="header">
          Call ended
        </T>
        <T size={16} color={colors.sub}>
          Log how it went to start receiving calls again.
        </T>
      </View>

      <Card gap={14}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.greenDim, alignItems: 'center', justifyContent: 'center' }}>
            <Phone size={20} color={colors.green} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T size={18} weight="600" numberOfLines={1}>
              {callTitle(pending.campaignLabel, pending.lead)}
            </T>
            <T size={14} color={colors.sub} numberOfLines={1}>
              {callSubtitle(pending.from, pending.lead)}
            </T>
          </View>
        </View>
        <Grid cols={3}>
          <Stat label="Duration" value={timer(pending.durationSec)} />
          <Stat label={pending.billable ? 'Billed' : 'Charge'} value={pending.billable && pending.price != null ? money(pending.price, { cents: true }) : 'None'} color={pending.billable ? colors.green : colors.text} />
          <Stat label="Wallet" value={wallet.data ? cents(wallet.data.balance) : '—'} />
        </Grid>
        {pending.billable ? (
          <T size={13} color={colors.sub}>
            The final charge is confirmed by the server and shows in your call logs.
          </T>
        ) : null}
      </Card>

      <View style={{ gap: 10 }}>
        <T size={12} weight="500" color={colors.label} upper>
          Disposition
        </T>
        <Grid cols={3}>
          {DISPOSITIONS.map((d) => {
            const on = picked === d.value;
            return (
              <Pressable key={d.value} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={d.label} onPress={() => setPicked(d.value)} style={{ height: 54, paddingHorizontal: 6, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.green : colors.card2, borderWidth: 1, borderColor: on ? colors.green : colors.line }}>
                <T size={14} weight={on ? '600' : '500'} color={on ? colors.onGreen : colors.text} center numberOfLines={2}>
                  {d.label}
                </T>
              </Pressable>
            );
          })}
        </Grid>
      </View>

      <Field label="Notes (optional)" multiline value={notes.text} onChangeText={notes.setText} placeholder="Anything worth remembering about this caller…" />

      {error ? <Banner tone="red" text={error} /> : null}
    </Screen>
  );
}
