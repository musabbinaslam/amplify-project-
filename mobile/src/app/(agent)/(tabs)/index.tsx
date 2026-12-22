import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight, MessageCircle, Phone, Power, ShieldAlert, ShieldCheck } from 'lucide-react-native';
import { colors } from '@/theme';
import { Banner, Bubble, Button, Card, Grid, Screen, Stat, T, confirm } from '@/components/ui';
import { SUPPORT_EMAIL } from '@/lib/config';
import { duration, money, timer } from '@/lib/format';
import { agencyGate, personaVerified, useAuth } from '@/store/auth';
import { useDialer } from '@/store/dialer';
import { toast } from '@/store/toast';
import { goLive, goOffline } from '@/services/voice/session';
import { useCampaigns, useTodayStats } from '@/features/shared/queries';
import { BrandHeader, PulseRings, callTitle, useElapsed } from '@/features/call/parts';

/** Calls tab: go live, see the live session, or learn why going live is blocked. */
export default function CallsTab() {
  const profile = useAuth((s) => s.profile);
  const { callState, campaign, licensedStates, wentLiveAt, notice, incoming, pendingDisposition, liveAgents } = useDialer();
  const today = useTodayStats();
  const campaigns = useCampaigns();
  const [busy, setBusy] = useState(false);

  // The remembered campaign may be out of date: refresh its price and buffer, and drop it if it can no longer be used.
  useEffect(() => {
    if (callState !== 'offline' || !campaign || !campaigns.data) return;
    const fresh = campaigns.data.find((c) => c.id === campaign.id);
    if (!fresh || fresh.paused || fresh.locked || fresh.acaTransferEnabled) {
      useDialer.getState().set({ campaign: null, notice: { code: 'CAMPAIGN_UNAVAILABLE', message: `${campaign.label} is not available right now. Choose a campaign to go live.` } });
    } else if (fresh.price !== campaign.price || fresh.buffer !== campaign.buffer || fresh.label !== campaign.label) {
      useDialer.getState().set({ campaign: fresh });
    }
  }, [callState, campaign, campaigns.data]);
  const elapsed = useElapsed(callState === 'offline' || callState === 'connecting' ? null : wentLiveAt);

  if (profile?.flagged) return <Flagged reason={profile.flagReason} />;

  const gate = agencyGate(profile);
  const verified = personaVerified(profile);
  const live = callState !== 'offline' && callState !== 'connecting';
  const connecting = callState === 'connecting' || busy;

  const onGoLive = async () => {
    if (!campaign) return router.push('/setup/mic');
    setBusy(true);
    try {
      await goLive(campaign, licensedStates);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const onGoOffline = async () => {
    if (await confirm('Go offline?', 'You will stop receiving calls until you go live again.', 'Go offline', true)) await goOffline();
  };

  const m = today.data?.metrics;

  return (
    <Screen gap={14} bottomInset={false} onRefresh={() => today.refetch()} refreshing={today.isRefetching}>
      <BrandHeader />

      {profile?.suspiciousWarningActive ? <Banner tone="yellow" text="Several of your calls ended just before the buffer. Calls that keep ending this way are reviewed and may be charged." /> : null}

      {gate ? (
        <Blocked icon={ShieldAlert} title="Agency approval needed" body={gate.message} action={<Button text="Contact support" kind="soft" height={48} onPress={() => router.push('/support')} />} />
      ) : !verified ? (
        <Blocked
          icon={ShieldCheck}
          title="Verify your identity"
          body="A quick ID check is required before you can take calls. It takes about two minutes."
          action={<Button text="Start verification" height={52} onPress={() => router.push('/verify')} />}
        />
      ) : live ? (
        <View style={{ backgroundColor: '#111a11', borderWidth: 1, borderColor: 'rgba(37,244,37,0.28)', borderRadius: 28, paddingTop: 20, paddingHorizontal: 20, paddingBottom: 10, gap: 10, alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 28, paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#173a17' }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.green }} />
            <T size={13} weight="600" color={colors.green} tabular>
              Online · {timer(elapsed)}
            </T>
          </View>
          <View style={{ paddingVertical: 22 }}>
            <PulseRings size={116}>
              <View style={{ width: 116, height: 116, borderRadius: 58, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center' }}>
                <Phone size={44} color={colors.onGreen} />
              </View>
            </PulseRings>
          </View>
          <T size={26} weight="600" center accessibilityRole="header">
            {callState === 'wrapup' ? 'Finish your last call' : 'Listening for calls'}
          </T>
          <T size={15} color={colors.sub} center lh={1.4}>
            {callState === 'wrapup' ? 'Log the outcome to start receiving calls again.' : 'You can lock your phone. We’ll ring you.'}
          </T>
          {pendingDisposition ? <Button text="Log call outcome" height={48} onPress={() => router.push('/call/disposition')} style={{ alignSelf: 'stretch', marginTop: 4 }} /> : null}
          <Pressable accessibilityRole="button" onPress={onGoOffline} style={{ height: 44, paddingHorizontal: 18, justifyContent: 'center' }}>
            <T size={15} weight="600" color={colors.red}>
              Go offline
            </T>
          </Pressable>
        </View>
      ) : (
        <View style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 28, paddingTop: 20, paddingHorizontal: 20, paddingBottom: 24, gap: 12, alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 28, paddingHorizontal: 12, borderRadius: 14, backgroundColor: colors.soft }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#8a8a8a' }} />
            <T size={13} weight="500" color="#c9c7c7">
              {connecting ? 'Connecting…' : 'Offline'}
            </T>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go live"
            accessibilityState={{ busy: connecting, disabled: connecting }}
            disabled={connecting}
            onPress={onGoLive}
            style={({ pressed }) => ({ width: 148, height: 148, borderRadius: 74, marginVertical: 8, backgroundColor: 'rgba(37,244,37,0.1)', borderWidth: 2, borderColor: colors.green, alignItems: 'center', justifyContent: 'center', opacity: connecting ? 0.5 : pressed ? 0.8 : 1 })}
          >
            <Power size={56} color={colors.green} />
          </Pressable>
          <T size={26} weight="600" center accessibilityRole="header">
            {connecting ? 'Going live…' : campaign ? 'Tap to go live' : 'Set up to go live'}
          </T>
          <T size={15} color={colors.sub} center lh={1.4}>
            Inbound calls ring this phone the moment a consumer dials in.
          </T>
          {notice ? <Banner tone="red" text={notice.message} action={notice.code === 'INSUFFICIENT_BALANCE' ? <Button text="Add credits" height={44} kind="soft" onPress={() => router.push('/wallet')} /> : undefined} /> : null}
        </View>
      )}

      {callState === 'ringing' && incoming ? (
        <Pressable accessibilityRole="button" onPress={() => router.push('/call/incoming')} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 20, backgroundColor: '#1f1f1f', borderWidth: 1, borderColor: 'rgba(37,244,37,0.4)' }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center' }}>
            <Phone size={20} color={colors.onGreen} />
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <T size={16} weight="600">
              New call routed to you
            </T>
            <T size={14} color={colors.sub} numberOfLines={1}>
              {callTitle(campaign?.label, incoming.lead)} · tap to open
            </T>
          </View>
          <ChevronRight size={20} color={colors.label} />
        </Pressable>
      ) : null}

      <Card gap={14}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ gap: 2, flex: 1 }}>
            <T size={12} weight="500" color={colors.label} upper>
              Campaign
            </T>
            <T size={18} weight="600" numberOfLines={1}>
              {campaign?.label ?? 'Not chosen yet'}
            </T>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={campaign ? 'Change campaign' : 'Choose campaign'}
            disabled={live}
            onPress={() => router.push(campaign ? '/setup/campaign' : '/setup/mic')}
            style={{ height: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', justifyContent: 'center', opacity: live ? 0.4 : 1 }}
          >
            <T size={14} weight="500">
              {campaign ? 'Change' : 'Set up'}
            </T>
          </Pressable>
        </View>
        {campaign ? (
          <Grid cols={3}>
            <Stat label="Price" value={`${money(campaign.price)} / call`} />
            <Stat label="Buffer" value={`${campaign.buffer} sec`} />
            <Stat label="Licensed" value={`${licensedStates.length} state${licensedStates.length === 1 ? '' : 's'}`} />
          </Grid>
        ) : (
          <T size={14} color={colors.sub} lh={1.4}>
            Pick a campaign and your licensed states, then go live.
          </T>
        )}
        {live ? (
          <T size={13} color={colors.sub}>
            Go offline to change your campaign or states.
          </T>
        ) : null}
      </Card>

      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 24 }}>
          <T size={12} weight="500" color={colors.label} upper>
            Today
          </T>
          <Pressable accessibilityRole="link" onPress={() => router.push('/logs')} hitSlop={10}>
            <T size={14} weight="500" color={colors.green}>
              See call logs
            </T>
          </Pressable>
        </View>
        <Grid cols={3}>
          <Stat big bg={colors.card} label="Calls taken" value={m ? m.totalCalls : '—'} />
          <Stat big bg={colors.card} label="Billed" value={m ? m.sales : '—'} />
          <Stat big bg={colors.card} label="Talk time" value={m ? duration(m.totalTalkTimeSecs) : '—'} />
        </Grid>
        {liveAgents != null ? (
          <T size={13} color={colors.sub}>
            {liveAgents} agent{liveAgents === 1 ? '' : 's'} available across CallsFlow right now.
          </T>
        ) : null}
      </View>
    </Screen>
  );
}

function Blocked({ icon, title, body, action }: { icon: typeof ShieldAlert; title: string; body: string; action: React.ReactNode }) {
  return (
    <View style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 28, padding: 20, gap: 12 }}>
      <Bubble icon={icon} tone="yellow" />
      <T size={22} weight="600" accessibilityRole="header">
        {title}
      </T>
      <T size={15} color={colors.sub} lh={1.4}>
        {body}
      </T>
      {action}
    </View>
  );
}

function Flagged({ reason }: { reason?: string | null }) {
  return (
    <Screen bottomInset={false}>
      <BrandHeader showBell={false} />
      <View style={{ backgroundColor: '#1f1310', borderWidth: 1, borderColor: 'rgba(255,115,81,0.3)', borderRadius: 20, paddingVertical: 18, paddingHorizontal: 16, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Bubble icon={ShieldAlert} tone="red" />
          <T size={22} weight="600" accessibilityRole="header">
            Account Flagged
          </T>
        </View>
        <T size={16} color="#e4e2e2" lh={1.4}>
          {reason || 'Your account has been flagged due to inactivity or a low billable rate.'}
        </T>
        <T size={15} color={colors.textDim} lh={1.4}>
          Please contact{' '}
          <T size={15} weight="600" color={colors.green} onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} accessibilityRole="link">
            {SUPPORT_EMAIL}
          </T>{' '}
          to restore access.
        </T>
      </View>
      <View style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 28, paddingVertical: 24, paddingHorizontal: 20, gap: 12, alignItems: 'center' }}>
        <View style={{ width: 120, height: 120, borderRadius: 60, borderWidth: 2, borderColor: '#3a3a3a', alignItems: 'center', justifyContent: 'center' }}>
          <Power size={48} color="#8a8a8a" />
        </View>
        <T size={22} weight="600" center>
          Going live is paused
        </T>
        <T size={15} color={colors.sub} center lh={1.4}>
          You won’t receive calls until an admin clears the flag.
        </T>
      </View>
      <Button text="Open support chat" icon={<MessageCircle size={20} color={colors.onGreen} />} onPress={() => router.push('/support')} />
      <Button text="Review my recent calls" kind="ghost" onPress={() => router.push('/logs')} />
    </Screen>
  );
}
