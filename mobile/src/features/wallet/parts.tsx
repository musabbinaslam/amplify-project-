import type { ComponentType } from 'react';
import { Pressable, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { colors, tones, type Tone } from '@/theme';
import { T } from '@/components/ui';
import { api } from '@/lib/api';
import { CREDIT_TIERS, POPULAR_TIER } from '@/lib/config';
import { cents, dateTime } from '@/lib/format';
import type { WalletTransaction } from '@/lib/types';

/** The server also sends what a charge was for; the shared type leaves it out. */
export type Transaction = WalletTransaction & { metadata?: { campaignLabel?: string; campaignId?: string } | null };

/** Row title from the transaction's source, e.g. "Call charge · FE Inbounds". */
export function transactionTitle(t: Transaction) {
  switch (t.source) {
    case 'call_deduction': {
      const campaign = t.metadata?.campaignLabel || t.metadata?.campaignId;
      return campaign ? `Call charge · ${campaign}` : 'Call charge';
    }
    case 'stripe_checkout':
      return 'Credits added';
    case 'call_refund':
      return 'Call charge credited';
    case 'referral_discount':
      return 'Referral discount bonus';
    case 'manual':
      return t.type === 'credit' ? 'Credit from CallsFlow' : 'Adjustment by CallsFlow';
    default:
      return t.description || (t.type === 'credit' ? 'Credit' : 'Charge');
  }
}

export function TransactionRow({ t, last }: { t: Transaction; last?: boolean }) {
  const credit = t.type === 'credit';
  const amount = `${credit ? '+' : '−'}${cents(Math.abs(Number(t.amountCents) || 0))}`;
  const meta = [dateTime(t.createdAt), t.balanceAfterCents != null ? `balance ${cents(t.balanceAfterCents)}` : ''].filter(Boolean).join(' · ');
  return (
    <View accessible accessibilityLabel={`${transactionTitle(t)}, ${amount}, ${meta}`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 58, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.lineSoft }}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={16} weight="500" numberOfLines={1}>
          {transactionTitle(t)}
        </T>
        <T size={13} color={colors.sub} tabular numberOfLines={1}>
          {meta}
        </T>
      </View>
      <T size={16} weight="600" color={credit ? colors.green : colors.text} tabular>
        {amount}
      </T>
    </View>
  );
}

/** Top-up amounts the server accepts, in one row. */
export function TierPicker({ value, onChange, disabled }: { value: number; onChange: (amountCents: number) => void; disabled?: boolean }) {
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 6, paddingTop: 8 }}>
      {CREDIT_TIERS.map((tier) => {
        const on = tier === value;
        const label = cents(tier, { cents: false });
        return (
          <Pressable
            key={tier}
            accessibilityRole="radio"
            accessibilityLabel={tier === POPULAR_TIER ? `${label}, most popular` : label}
            accessibilityState={{ selected: on, checked: on, disabled: !!disabled }}
            disabled={disabled}
            onPress={() => onChange(tier)}
            style={{ flex: 1, height: 48, borderRadius: 14, borderWidth: 1.5, borderColor: on ? colors.green : 'rgba(255,255,255,0.14)', backgroundColor: on ? colors.greenDim : colors.card, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}
          >
            {tier === POPULAR_TIER ? (
              <View style={{ position: 'absolute', top: -9, height: 16, paddingHorizontal: 6, borderRadius: 8, backgroundColor: colors.green, justifyContent: 'center' }}>
                <T size={10} weight="700" color={colors.onGreen}>
                  Popular
                </T>
              </View>
            ) : null}
            <T size={15} weight="600" color={on ? colors.green : colors.text} tabular numberOfLines={1} adjustsFontSizeToFit>
              {label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

export type BoxTone = 'green' | 'yellow' | 'red' | 'neutral';

const BOX_BG: Record<BoxTone, string> = { green: '#111a11', yellow: '#1c1808', red: '#1f1310', neutral: colors.card };

/** Message with a round icon, as in the design's "Payment verified" box. */
export function StatusBox({ tone, icon: Icon, text }: { tone: BoxTone; icon: ComponentType<{ size?: number; color?: string }>; text: string }) {
  const { fg, bg } = tones[tone as Tone];
  return (
    <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: BOX_BG[tone], borderWidth: 1, borderColor: colors.line }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={16} color={fg} />
      </View>
      <T size={15} lh={1.4} style={{ flex: 1 }}>
        {text}
      </T>
    </View>
  );
}

export type ReferralDiscount = { hasDiscount?: boolean; percent?: number; expiresAt?: string | null; expired?: boolean; used?: boolean };

/** Referral discount waiting to be applied to the next top-up. Stays quiet when it cannot be loaded. */
export const useReferralDiscount = () =>
  useQuery({ queryKey: ['referral-discount'], queryFn: () => api<ReferralDiscount>('/api/referrals/discount/status'), staleTime: 60_000, retry: false });
