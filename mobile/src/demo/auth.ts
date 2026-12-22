import { ApiError } from '@/lib/errors';
import type { DemoHandler } from './util';
import { demoProfile } from './session';

/** Invite codes the sample sign-up accepts (fictional agencies). */
const demoInvites: Record<string, { agencyId: string; name: string }> = {
  'AGENCY-7H2KQ9': { agencyId: 'ag_northstar', name: 'Northstar Senior Benefits' },
  'AGENCY-M4T8ZX': { agencyId: 'ag_bluegrass', name: 'Bluegrass Final Expense Group' },
};

const normalizeCode = (raw: unknown) =>
  decodeURIComponent(String(raw ?? ''))
    .trim()
    .toUpperCase();

/** Sample-data endpoints for sign-in, sign-up, identity check and terms. */
export const authHandlers: DemoHandler[] = [
  // Always the same neutral answer, like the server: never reveals whether the email has an account.
  { method: 'POST', path: '/api/public/auth/forgot-password', handle: () => ({ ok: true }) },

  {
    path: /^\/api\/public\/agency-invites\/([^/]+)$/,
    handle: ({ params }) => {
      const code = normalizeCode(params[0]);
      const invite = demoInvites[code];
      if (!invite) throw new ApiError('Invite code not found', 404, { valid: false });
      return { valid: true, code, name: invite.name };
    },
  },
  {
    method: 'POST',
    path: '/api/agency-invites/claim',
    handle: ({ body }) => {
      const invite = demoInvites[normalizeCode(body?.code)];
      if (!invite) throw new ApiError('Invalid invite code', 400);
      Object.assign(demoProfile, { agencyId: invite.agencyId, agencyName: invite.name, agencyRole: 'agency_agent', agencyStatus: 'active' });
      return { success: true, agencyId: invite.agencyId, agencyName: invite.name, role: 'agency_agent' };
    },
  },
  {
    method: 'POST',
    path: '/api/agency/register',
    handle: ({ body }) => {
      const name = String(body?.name ?? '').trim();
      if (!name) throw new ApiError('Agency name is required', 400);
      const agency = { id: 'ag_demo_application', name, status: 'pending', website: String(body?.website ?? '') };
      Object.assign(demoProfile, { agencyId: agency.id, agencyName: name, agencyRole: 'agency_admin', agencyStatus: 'pending' });
      return { agency };
    },
  },
  {
    method: 'POST',
    path: '/api/referrals/claim',
    handle: ({ body }) => {
      if (!/^AGENT-[A-Z0-9]{6}$/.test(normalizeCode(body?.code))) throw new ApiError('Invalid referral code', 400);
      return { success: true, discountPercent: 10 };
    },
  },

  { method: 'POST', path: '/api/users/me/welcome-email', handle: () => ({ success: true, alreadySent: true }) },

  // The real endpoint asks Persona for the inquiry's status; the sample account is simply approved.
  {
    method: 'POST',
    path: '/api/persona/confirm',
    handle: ({ body }) => {
      const inquiryId = String(body?.inquiryId ?? '').trim();
      if (!inquiryId) throw new ApiError('inquiryId is required', 400);
      demoProfile.personaStatus = 'verified';
      return { ok: true, personaStatus: 'verified', inquiryId, status: 'approved' };
    },
  },
];
