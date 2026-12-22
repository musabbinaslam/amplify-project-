import { useEffect, useRef, useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Check, Copy, Share2, Users } from 'lucide-react-native';
import { colors } from '@/theme';
import { Avatar, Banner, Button, Card, EmptyState, ErrorState, Grid, Label, Loading, Pill, Screen, Stat, T, TopBar } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { dateOnly } from '@/lib/format';
import { toast } from '@/store/toast';
import { STATUS, useReferralDiscount, useReferrals } from '@/features/referral/api';

const STEPS = ['They sign up', 'Top up $500+', 'Go live'];

const shortDate = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : null) });
};

/** Referral program: the agent's code and link, how many signed up, and who. */
export default function ReferralScreen() {
  const referrals = useReferrals();
  const discount = useReferralDiscount();
  const [copied, setCopied] = useState<null | 'code' | 'link'>(null);
  const reset = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (reset.current && clearTimeout(reset.current)), []);

  const data = referrals.data;

  const copy = async (what: 'code' | 'link') => {
    if (!data) return;
    try {
      await Clipboard.setStringAsync(what === 'code' ? data.code : data.shareUrl);
      setCopied(what);
      toast.success(what === 'code' ? 'Code copied' : 'Link copied');
      if (reset.current) clearTimeout(reset.current);
      reset.current = setTimeout(() => setCopied(null), 2000);
    } catch {
      toast.error('Could not copy. Press and hold the text to copy it yourself.');
    }
  };

  const share = async () => {
    if (!data) return;
    try {
      const text = data.shareText || 'Join me on CallsFlow.';
      // The server's share text normally ends with the link already.
      await Share.share({ message: text.includes(data.shareUrl) ? text : `${text} ${data.shareUrl}` });
    } catch {
      // No share sheet (some browsers): copying the link is the next best thing.
      await copy('link');
    }
  };

  const refresh = () => {
    referrals.refetch();
    discount.refetch();
  };

  const d = discount.data;

  return (
    <Screen gap={14} onRefresh={refresh} refreshing={referrals.isRefetching}>
      <TopBar title="Referral program" />

      {referrals.isLoading ? (
        <Loading label="Loading your referrals" />
      ) : referrals.isError && !data ? (
        <ErrorState message={errorMessage(referrals.error)} onRetry={refresh} />
      ) : data ? (
        <>
          {d?.hasDiscount ? (
            <Banner tone="green" text={`You have a ${d.percent}% discount ready for your next top-up.${d.expiresAt ? ` Expires ${dateOnly(d.expiresAt)}.` : ''}`} />
          ) : d?.expired && !d.used ? (
            <Banner tone="yellow" text="Your referral discount expired. Refer another agent to earn a new one." />
          ) : null}

          <View style={{ backgroundColor: '#111a11', borderRadius: 20, padding: 16, gap: 14 }}>
            <T size={16} lh={1.45} color="#e4e2e2">
              Share your link and earn {data.config?.discountPercent ? `${data.config.discountPercent}% off` : 'a discount on'} your next top-up when a fellow agent goes live.
            </T>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {STEPS.map((step, i) => (
                <View key={step} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                  <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(37,244,37,0.16)', alignItems: 'center', justifyContent: 'center' }}>
                    <T size={14} weight="600" color={colors.green}>
                      {i + 1}
                    </T>
                  </View>
                  <T size={13} color={colors.textDim} center>
                    {step}
                  </T>
                </View>
              ))}
            </View>
          </View>

          <Card>
            <Label>Your referral code</Label>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1, height: 52, borderRadius: 14, backgroundColor: colors.card2, paddingHorizontal: 16, justifyContent: 'center' }}>
                <T size={19} weight="600" numberOfLines={1} adjustsFontSizeToFit selectable>
                  {data.code}
                </T>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={copied === 'code' ? 'Code copied' : 'Copy referral code'}
                onPress={() => copy('code')}
                style={({ pressed }) => ({ height: 52, minWidth: 104, paddingHorizontal: 16, borderRadius: 14, backgroundColor: colors.green, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: pressed ? 0.85 : 1 })}
              >
                {copied === 'code' ? <Check size={18} color={colors.onGreen} strokeWidth={2.6} /> : <Copy size={18} color={colors.onGreen} />}
                <T size={16} weight="600" color={colors.onGreen}>
                  {copied === 'code' ? 'Copied' : 'Copy'}
                </T>
              </Pressable>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`Copy referral link ${data.shareUrl}`} onPress={() => copy('link')} style={{ minHeight: 44, justifyContent: 'center' }}>
              <T size={14} color={colors.sub} numberOfLines={1}>
                {copied === 'link' ? 'Link copied' : data.shareUrl}
              </T>
            </Pressable>
            <Button text="Share link" kind="ghost" height={48} icon={<Share2 size={18} color={colors.text} />} onPress={share} />
          </Card>

          <Grid cols={3}>
            <Stat big label="Total Signups" value={data.stats?.signups ?? 0} bg={colors.card} />
            <Stat big label="Qualified" value={data.stats?.qualified ?? 0} color={colors.green} bg={colors.card} />
            <Stat big label="Pending" value={data.stats?.pending ?? 0} bg={colors.card} />
          </Grid>
          {data.config?.maxReferralsPerMonth ? (
            <T size={13} color={colors.sub}>
              Monthly limit: {data.stats?.monthCount ?? 0} of {data.config.maxReferralsPerMonth} referrals used.
            </T>
          ) : null}

          <Label>Referral activity</Label>
          {data.recent?.length ? (
            <View>
              {data.recent.map((row, i) => {
                const status = STATUS[row.status] ?? { label: String(row.status || 'Pending'), tone: 'neutral' as const };
                const name = row.refereeName || row.refereeEmail || 'New agent';
                return (
                  <View key={row.refereeUid || i} accessible accessibilityLabel={`${name}, ${status.label}${row.signupAt ? `, signed up ${shortDate(row.signupAt)}` : ''}`} style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: i === data.recent.length - 1 ? 0 : 1, borderBottomColor: colors.lineSoft }}>
                    <Avatar name={name} size={38} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <T size={16} weight="600" numberOfLines={1}>
                        {name}
                      </T>
                      <T size={14} color={colors.sub} numberOfLines={1}>
                        {row.signupAt ? `Signed up ${shortDate(row.signupAt)}` : row.refereeEmail && row.refereeName ? row.refereeEmail : 'Signed up'}
                      </T>
                    </View>
                    <Pill text={status.label} tone={status.tone} />
                  </View>
                );
              })}
            </View>
          ) : (
            <EmptyState icon={Users} title="No referrals yet" body="Share your link with fellow agents to get started." action={<Button text="Share link" height={48} onPress={share} />} />
          )}
        </>
      ) : null}
    </Screen>
  );
}
