import { confirm } from '@/components/ui';
import { cents } from '@/lib/format';
import { toast } from '@/store/toast';
import { dismissSuspicious, flagAgent, forceCharge } from './api';

type Target = { agentId: string; agentName: string; campaignId?: string | null; campaignLabel?: string | null; callSid?: string | null };

export type ForceChargeOutcome = 'cancelled' | 'charged' | 'already_charged' | 'flagged';

/**
 * The website's force-charge flow (components/admin/ForceChargeFlow.jsx): confirm,
 * charge one call price, and when the wallet cannot cover it offer to flag the
 * agent instead. Throws when a request fails; the caller shows the error.
 */
export async function runForceCharge(target: Target): Promise<ForceChargeOutcome> {
  const { agentId, agentName } = target;
  const ok = await confirm(
    'Confirm force charge',
    `Deduct one call charge from ${agentName} for ${target.campaignLabel || 'their flagged campaign'}. They will be notified and their warning will clear.`,
    'Confirm charge',
    true,
  );
  if (!ok) return 'cancelled';

  const res = await forceCharge(agentId, target.campaignId, target.callSid);
  if (res.insufficientBalance) {
    const short = Number(res.shortfallCents) > 0 ? ` (short by ${cents(res.shortfallCents)})` : '';
    const flag = await confirm('Insufficient balance', `${agentName} cannot cover the penalty${short}. Flag them to pull them from the pool until an admin reviews?`, 'Flag agent', true);
    if (!flag) return 'cancelled';
    await flagAgent(agentId, 'Insufficient wallet balance — suspicious drop penalty could not be charged.');
    await dismissSuspicious(agentId);
    toast.success(`${agentName} has been flagged and removed from the pool.`);
    return 'flagged';
  }

  const amount = res.amountCents ? cents(res.amountCents) : 'the penalty';
  toast.success(res.alreadyCharged ? `${agentName} was already force charged ${amount}.` : `Force charged ${agentName} ${amount}.`);
  return res.alreadyCharged ? 'already_charged' : 'charged';
}
