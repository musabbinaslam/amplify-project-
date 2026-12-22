import * as WebBrowser from 'expo-web-browser';
import { api } from '@/lib/api';
import { APP_SCHEME, DEMO } from '@/lib/config';
import { queryClient } from '@/lib/queryClient';

export type CheckoutResult = { status: 'paid'; credited: boolean } | { status: 'pending' } | { status: 'cancelled' };

const param = (url: string, key: string) => {
  const match = url.match(new RegExp(`[?&]${key}=([^&#]+)`));
  return match ? decodeURIComponent(match[1]) : null;
};

/**
 * Buys wallet credits with Stripe Checkout in the system browser sheet.
 * The server sends Stripe back to an https page that bounces into the app
 * (callsflow://billing?payment=success&session_id=…), then the payment is
 * confirmed with the server before the wallet is refreshed.
 *
 * `amountCents` must be one of CREDIT_TIERS; the server rejects anything else.
 */
export async function buyCredits(amountCents: number): Promise<CheckoutResult> {
  const { url } = await api<{ url: string }>('/api/stripe/create-checkout', { method: 'POST', body: { amountCents, client: 'mobile' } });
  if (DEMO) {
    await queryClient.invalidateQueries({ queryKey: ['wallet'] });
    return { status: 'paid', credited: true };
  }
  const result = await WebBrowser.openAuthSessionAsync(url, `${APP_SCHEME}://billing`);
  if (result.type !== 'success' || !result.url) return { status: 'cancelled' };
  if (param(result.url, 'payment') !== 'success') return { status: 'cancelled' };
  const sessionId = param(result.url, 'session_id');
  if (!sessionId) return { status: 'pending' };
  return confirmCheckout(sessionId);
}

/** Confirms a finished checkout. Safe to call more than once for the same session. */
export async function confirmCheckout(sessionId: string): Promise<CheckoutResult> {
  try {
    const res = await api<{ success: boolean; credited: boolean }>('/api/stripe/verify-checkout', { method: 'POST', body: { sessionId } });
    await queryClient.invalidateQueries({ queryKey: ['wallet'] });
    return { status: 'paid', credited: !!res.credited };
  } catch (err) {
    // 409 = Stripe has not marked it paid yet; the webhook credits the wallet when it does.
    if ((err as { status?: number }).status === 409) return { status: 'pending' };
    throw err;
  }
}
