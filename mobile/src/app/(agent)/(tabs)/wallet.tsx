import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, CircleAlert, Gift, Hourglass, ReceiptText, TriangleAlert, X } from 'lucide-react-native';
import { colors } from '@/theme';
import { Button, EmptyState, ErrorState, H1, Label, Loading, Screen, T } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { LOW_BALANCE_CENTS, POPULAR_TIER } from '@/lib/config';
import { cents, dateOnly, money } from '@/lib/format';
import { queryClient } from '@/lib/queryClient';
import { useDialer } from '@/store/dialer';
import { useWallet } from '@/features/shared/queries';
import { buyCredits, confirmCheckout, type CheckoutResult } from '@/features/wallet/checkout';
import { StatusBox, TierPicker, TransactionRow, useReferralDiscount, type BoxTone, type Transaction } from '@/features/wallet/parts';

type Outcome = { tone: BoxTone; icon: ComponentType<{ size?: number; color?: string }>; text: string };

const PENDING: Outcome = { tone: 'yellow', icon: Hourglass, text: 'Payment received. Your credits are still being processed and will show up here shortly.' };

const CANCELLED: Outcome = { tone: 'neutral', icon: X, text: 'Checkout was cancelled. You have not been charged.' };

function outcomeOf(result: CheckoutResult): Outcome {
  if (result.status === 'paid') return { tone: 'green', icon: Check, text: result.credited ? 'Payment verified. Credits were added to your wallet.' : 'Payment successful. Credits have been added to your wallet.' };
  return result.status === 'pending' ? PENDING : CANCELLED;
}

const failure = (err: unknown, fallback: string): Outcome => ({ tone: 'red', icon: CircleAlert, text: errorMessage(err, fallback) });
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Wallet tab: balance, top-up through Stripe Checkout, and the latest transactions. */
export default function WalletTab() {
  const params = useLocalSearchParams<{ payment?: string; session_id?: string }>();
  const wallet = useWallet();
  const discount = useReferralDiscount();
  const campaign = useDialer((s) => s.campaign ?? s.draft.campaign);
  const [picked, setPicked] = useState<number>(POPULAR_TIER);
  const [paying, setPaying] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [confirmedSession, setConfirmedSession] = useState<string | null>(null);
  const [pulling, setPulling] = useState(false);
  const inFlight = useRef(false);
  const handledReturn = useRef<string | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  // The Stripe webhook credits a pending payment a few seconds later; look again so the balance catches up.
  const recheckSoon = useCallback(() => {
    timers.current.push(...[5000, 15000].map((ms) => setTimeout(() => void queryClient.invalidateQueries({ queryKey: ['wallet'] }), ms)));
  }, []);

  const show = (next: Outcome, pending = false) => {
    setOutcome(next);
    if (pending) recheckSoon();
  };

  // Stripe can also hand the result back as a link into this screen: /wallet?payment=success&session_id=…
  const payment = first(params.payment);
  const sessionId = first(params.session_id);
  const confirming = payment === 'success' && !!sessionId && confirmedSession !== sessionId;
  const linkOutcome = !payment ? null : payment !== 'success' ? CANCELLED : sessionId ? null : PENDING;

  useEffect(() => {
    if (payment !== 'success') return;
    const key = sessionId ?? 'no-session';
    if (handledReturn.current === key) return;
    handledReturn.current = key;
    if (!sessionId) return recheckSoon();
    confirmCheckout(sessionId)
      .then((result) => {
        setOutcome(outcomeOf(result));
        if (result.status === 'pending') recheckSoon();
      })
      .catch((err) => setOutcome(failure(err, 'Your payment went through, but the credits could not be confirmed yet. Pull down to refresh in a moment.')))
      .finally(() => {
        setConfirmedSession(sessionId);
        router.setParams({ payment: undefined, session_id: undefined });
      });
  }, [payment, sessionId, recheckSoon]);

  const addCredits = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPaying(true);
    setOutcome(null);
    if (payment) router.setParams({ payment: undefined, session_id: undefined });
    try {
      const result = await buyCredits(picked);
      show(outcomeOf(result), result.status === 'pending');
    } catch (err) {
      show(failure(err, 'Checkout could not be opened. Try again.'));
    } finally {
      inFlight.current = false;
      setPaying(false);
    }
  };

  const refresh = async () => {
    setPulling(true);
    await Promise.all([wallet.refetch(), discount.refetch()]);
    setPulling(false);
  };

  const balance = wallet.data?.balance ?? 0;
  const transactions = (wallet.data?.transactions ?? []) as Transaction[];
  const sum = (type: 'credit' | 'debit') => transactions.filter((t) => (t.type === 'credit') === (type === 'credit')).reduce((total, t) => total + Math.abs(Number(t.amountCents) || 0), 0);
  // The server sends at most 50 transactions, so beyond that these are not lifetime totals.
  const capped = transactions.length >= 50;
  const covers = campaign && campaign.price > 0 ? Math.max(0, Math.floor(balance / Math.round(campaign.price * 100))) : null;
  const percent = discount.data?.hasDiscount && !discount.data.expired ? Number(discount.data.percent) || 0 : 0;
  const pickedLabel = cents(picked, { cents: false });
  const banner = outcome ?? linkOutcome;
  const busy = paying || confirming;

  return (
    <Screen bottomInset={false} onRefresh={refresh} refreshing={pulling}>
      <H1 title="Wallet" />

      {banner ? <StatusBox {...banner} /> : null}

      {wallet.isPending ? (
        <Loading label="Loading wallet" />
      ) : wallet.isError && !wallet.data ? (
        <ErrorState message={errorMessage(wallet.error)} onRetry={() => wallet.refetch()} />
      ) : (
        <>
          {balance < LOW_BALANCE_CENTS ? <StatusBox tone="yellow" icon={TriangleAlert} text="Low balance. Add credits to continue taking calls." /> : null}
          <View style={{ paddingTop: 18, paddingHorizontal: 18, paddingBottom: 16, borderRadius: 24, backgroundColor: '#111a11', borderWidth: 1, borderColor: 'rgba(37,244,37,0.28)', gap: 4 }}>
            <T size={12} weight="500" color="#b5c9b5" upper>
              Account balance
            </T>
            <T size={46} weight="600" lh={1.1} tabular numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={`Balance ${cents(balance)}`}>
              {cents(balance)}
            </T>
            {covers != null && campaign ? (
              <T size={15} color="#c9c7c7" lh={1.35}>
                Covers about {covers} {campaign.label} {covers === 1 ? 'call' : 'calls'} at {money(campaign.price)}
              </T>
            ) : null}
            {transactions.length ? (
              <T size={14} color={colors.sub} tabular lh={1.35}>
                {capped ? 'Last 50 transactions: ' : ''}
                {capped ? `${cents(sum('credit'))} added · ${cents(sum('debit'))} spent` : `Credits added ${cents(sum('credit'))} · Total spent ${cents(sum('debit'))}`}
              </T>
            ) : null}
          </View>
        </>
      )}

      <View style={{ gap: 10 }}>
        <Label>Add call credits</Label>
        <TierPicker value={picked} onChange={setPicked} disabled={busy} />
        {percent > 0 ? (
          <StatusBox
            tone="green"
            icon={Gift}
            text={`${percent}% referral discount: you pay ${cents(Math.round(picked * (1 - percent / 100)))} for ${pickedLabel} of credits.${discount.data?.expiresAt ? ` Expires ${dateOnly(discount.data.expiresAt)}.` : ''}`}
          />
        ) : null}
        <Button text={`Add ${pickedLabel} credits`} loading={busy} onPress={addCredits} />
        <T size={14} color={colors.sub} lh={1.4}>
          Paid in secure checkout. All sales are final and no disputes are accepted.
        </T>
      </View>

      {wallet.data ? (
        <View style={{ gap: 2 }}>
          <Label style={{ marginBottom: 4 }}>Transaction history</Label>
          {transactions.length === 0 ? (
            <EmptyState icon={ReceiptText} title="No transactions yet" body="Top-ups, call charges and credits will appear here." />
          ) : (
            transactions.map((t, i) => <TransactionRow key={t.id} t={t} last={i === transactions.length - 1} />)
          )}
          {capped ? (
            <T size={13} color={colors.label} center style={{ paddingTop: 12 }}>
              Showing your latest 50 transactions.
            </T>
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}
