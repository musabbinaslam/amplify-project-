import { ApiError } from '@/lib/errors';
import { demoCampaigns } from './core';
import { demoUser } from './session';
import type { DemoHandler } from './util';
import { daysAgo, minutesAgo } from './util';

// Sample data for admin review & tools (contests, suspicious drops, AI flags,
// agencies, phone routing, notifications) and the support desk. Everything is
// mutable so decisions made during a demo session stick until reload.

const fail = (message: string, status = 400): never => {
  throw new ApiError(message, status, { error: message });
};
const labelOf = (campaignId: string) => demoCampaigns.find((c) => c.id === campaignId)?.label ?? campaignId;
const priceOf = (campaignId: string) => demoCampaigns.find((c) => c.id === campaignId)?.price ?? 25;
const recording = (n: number) => `https://api.twilio.com/2010-04-01/Accounts/ACdemo/Recordings/RE${String(n).padStart(32, '0')}`;
const callSid = (n: number) => `CA${String(n).padStart(28, '0')}${(0x7f2e + n).toString(16)}`;
let seq = 100;
const nextId = (prefix: string) => `${prefix}-${++seq}`;
const me = { uid: demoUser.uid, name: demoUser.name ?? 'Jordan Reyes' };

const people = [
  { id: 'agent-maria', name: 'Maria Santos', email: 'maria.santos@example.com', agencyId: 'agency-lonestar' },
  { id: 'agent-devon', name: 'Devon Clarke', email: 'devon.clarke@example.com', agencyId: null },
  { id: 'agent-priya', name: 'Priya Nair', email: 'priya.nair@example.com', agencyId: 'agency-lonestar' },
  { id: 'agent-marcus', name: 'Marcus Bell', email: 'marcus.bell@example.com', agencyId: 'agency-summit' },
  { id: 'agent-hannah', name: 'Hannah Kim', email: 'hannah.kim@example.com', agencyId: null },
  { id: 'agent-luis', name: 'Luis Ortega', email: 'luis.ortega@example.com', agencyId: 'agency-summit' },
  { id: 'agent-tasha', name: 'Tasha Greene', email: 'tasha.greene@example.com', agencyId: 'agency-lonestar' },
  { id: 'agent-owen', name: 'Owen Brooks', email: 'owen.brooks@example.com', agencyId: 'agency-coastal' },
];
const person = (id: string) => people.find((p) => p.id === id);

// ── Charge contests ─────────────────────────────────────────────────────────

type Row = Record<string, any>;
const contest = (n: number, agentId: string, campaign: string, duration: number, category: string, agentReason: string, submittedAt: string, extra: Row = {}): Row => ({
  id: `contest-${n}`,
  agentId,
  agentName: person(agentId)?.name,
  callLogId: `log-c${n}`,
  callSid: callSid(n),
  callerPhone: `+1555013${String(1000 + n * 37).slice(-4)}`,
  campaign,
  campaignLabel: labelOf(campaign),
  duration,
  cost: priceOf(campaign),
  isBillable: true,
  recordingUrl: recording(n),
  status: 'pending',
  agentReason,
  category,
  proofFiles: [],
  submittedAt,
  reviewedAt: null,
  adminNote: null,
  refundAmountCents: null,
  ...extra,
});

const contests: Row[] = [
  contest(1, 'agent-maria', 'fe_inbounds', 74, 'wrong_number', 'Caller was trying to reach their pharmacy and hung up as soon as I said who we were. Never a lead for final expense.', minutesAgo(18)),
  contest(2, 'agent-devon', 'medicare_transfers', 132, 'not_interested', 'Transferred in as interested but the customer said right away they never asked for a call and already have a broker.', minutesAgo(55), {
    proofFiles: [{ proofId: 'proof-1', name: 'crm-notes.png', mimeType: 'image/png', sizeBytes: 184_220, url: '/api/admin/call-contests/contest-2/proof/proof-1' }],
  }),
  contest(3, 'agent-priya', 'fe_tv_calls', 66, 'technical_issue', 'Audio dropped out about ten seconds in. I could hear them but they could not hear me and the call ended just past the buffer.', minutesAgo(140)),
  contest(4, 'agent-marcus', 'aca_transfers', 205, 'duplicate', 'Same person I enrolled on Tuesday calling back with a billing question. I should not be charged for my own customer twice.', daysAgo(1, 16, 40)),
  contest(5, 'agent-hannah', 'fe_inbounds', 41, 'wrong_number', 'Spanish-only speaker asking for a different company. No way to continue the call.', daysAgo(2, 11, 12), {
    status: 'approved',
    reviewedAt: daysAgo(2, 13, 30),
    adminNote: 'Recording confirms a wrong number. Charge refunded.',
    refundAmountCents: 2500,
  }),
  contest(6, 'agent-luis', 'fe_inbounds_short', 95, 'not_interested', 'Customer said they were just curious and did not want a quote.', daysAgo(3, 15, 5), {
    status: 'denied',
    reviewedAt: daysAgo(3, 17, 45),
    adminNote: 'Caller asked for pricing and stayed on well past the buffer. This is a valid billable call.',
  }),
  contest(7, 'agent-tasha', 'medicare_transfers', 118, 'technical_issue', 'Call connected with heavy static and dropped. Customer never heard the intro.', daysAgo(4, 10, 20), {
    status: 'approved',
    reviewedAt: daysAgo(4, 12, 2),
    adminNote: 'Static is audible for the whole recording. Refund approved.',
    refundAmountCents: 3500,
  }),
];

const contestHandlers: DemoHandler[] = [
  {
    path: '/api/admin/call-contests',
    handle: ({ query }) => {
      const status = query.status || 'pending';
      const rows = contests.filter((c) => status === 'all' || c.status === status).sort((a, b) => String(b.submittedAt).localeCompare(String(a.submittedAt)));
      return { contests: rows.slice(0, Number(query.limit) || 50) };
    },
  },
  {
    method: 'POST',
    path: /^\/api\/admin\/call-contests\/([^/]+)\/(approve|deny)$/,
    handle: ({ params, body }) => {
      const row = contests.find((c) => c.id === params[0]) ?? fail('Contest not found', 404);
      if (row.status !== 'pending') fail('This contest has already been reviewed.', 409);
      const note = String((params[1] === 'approve' ? body?.reason : body?.adminNote) ?? '').trim();
      if (note.length < 10) fail(params[1] === 'approve' ? 'A reason of at least 10 characters is required.' : 'A note of at least 10 characters is required.');
      row.status = params[1] === 'approve' ? 'approved' : 'denied';
      row.reviewedAt = new Date().toISOString();
      row.adminNote = note;
      if (params[1] === 'approve') row.refundAmountCents = Math.round(row.cost * 100);
      return { success: true, refundAmountCents: row.refundAmountCents ?? undefined };
    },
  },
];

// ── Suspicious drops ────────────────────────────────────────────────────────

const drop = (n: number, campaign: string, duration: number, timestamp: string): Row => ({
  id: `log-s${n}`,
  callSid: callSid(40 + n),
  from: `+1555014${String(2000 + n * 53).slice(-4)}`,
  duration,
  campaign,
  campaignLabel: labelOf(campaign),
  recordingUrl: recording(40 + n),
  timestamp,
});

const suspicious: Row[] = [
  {
    agentId: 'agent-luis',
    agentName: 'Luis Ortega',
    email: 'luis.ortega@example.com',
    suspiciousDropCount: 3,
    suspiciousDropDate: minutesAgo(25),
    todayCallTotal: 14,
    flaggedLogs: [drop(1, 'fe_tv_calls', 57, minutesAgo(25)), drop(2, 'fe_tv_calls', 58, minutesAgo(71)), drop(3, 'fe_tv_calls', 55, minutesAgo(118))],
  },
  {
    agentId: 'agent-owen',
    agentName: 'Owen Brooks',
    email: 'owen.brooks@example.com',
    suspiciousDropCount: 2,
    suspiciousDropDate: minutesAgo(96),
    todayCallTotal: 9,
    // Demo: this agent's wallet cannot cover the charge.
    insufficient: true,
    flaggedLogs: [drop(4, 'medicare_transfers', 87, minutesAgo(96)), drop(5, 'medicare_transfers', 88, minutesAgo(203))],
  },
  {
    agentId: 'agent-hannah',
    agentName: 'Hannah Kim',
    email: 'hannah.kim@example.com',
    suspiciousDropCount: 2,
    suspiciousDropDate: minutesAgo(180),
    todayCallTotal: 21,
    flaggedLogs: [drop(6, 'fe_inbounds_short', 28, minutesAgo(180)), drop(7, 'fe_inbounds_short', 27, minutesAgo(260))],
  },
];
const flaggedAgents = new Set<string>();
const removeSuspicious = (agentId: string) => {
  const i = suspicious.findIndex((a) => a.agentId === agentId);
  if (i >= 0) suspicious.splice(i, 1);
};

const suspiciousHandlers: DemoHandler[] = [
  { path: '/api/admin/suspicious-agents', handle: () => ({ agents: suspicious.map(({ insufficient: _i, ...a }) => a) }) },
  {
    method: 'POST',
    path: /^\/api\/admin\/suspicious-agents\/([^/]+)\/dismiss$/,
    handle: ({ params }) => {
      removeSuspicious(params[0]);
      return { success: true };
    },
  },
  {
    method: 'POST',
    path: /^\/api\/admin\/suspicious-agents\/([^/]+)\/force-charge$/,
    handle: ({ params, body }) => {
      const agent = suspicious.find((a) => a.agentId === params[0]) ?? fail('Agent not found', 404);
      const campaignId = String(body?.campaignId || agent.flaggedLogs[0]?.campaign || '');
      const amountCents = priceOf(campaignId) * 100;
      if (agent.insufficient) return { success: false, insufficientBalance: true, shortfallCents: amountCents - 900, amountCents, campaignLabel: labelOf(campaignId) };
      removeSuspicious(agent.agentId);
      return { success: true, amountCents, campaignLabel: labelOf(campaignId) };
    },
  },
  {
    method: 'POST',
    path: /^\/api\/admin\/agents\/([^/]+)\/flag$/,
    handle: ({ params, body }) => {
      if (!String(body?.reason ?? '').trim()) fail('A reason is required.');
      flaggedAgents.add(params[0]);
      return { success: true, flagged: true };
    },
  },
];

// ── AI flags ────────────────────────────────────────────────────────────────

const qa = (n: number, agentId: string, campaign: string, duration: number, createdAt: string, status: string, review: Row = {}): Row => ({
  id: `log-q${n}`,
  callLogId: `log-q${n}`,
  agentId,
  agentName: person(agentId)?.name,
  agentFlagged: false,
  campaign,
  campaignLabel: labelOf(campaign),
  duration,
  recordingUrl: recording(70 + n),
  createdAt,
  qaAudioReview: { status, model: 'gemini-2.5-flash', source: 'auto', generatedAt: createdAt, violations: [], review: null, ...review },
});

const qaReviews: Row[] = [
  qa(1, 'agent-marcus', 'medicare_transfers', 412, minutesAgo(34), 'pending_review', {
    summary: 'The agent told the caller the plan was endorsed by Medicare and that enrollment had to happen today to keep the price.',
    transcript:
      'Agent: Thanks for holding, this is Marcus on a recorded line.\nCustomer: Hi, I got a card in the mail about extra benefits.\nAgent: Right, this plan is approved and recommended by Medicare itself, so you are in good hands.\nCustomer: Oh, I did not know Medicare recommended plans.\nAgent: They do, and if we do not enroll you today the zero premium goes away tomorrow.\nCustomer: I would like to talk to my daughter first.\nAgent: I understand, but the offer ends tonight.',
    violations: [
      { ruleId: 'gov-endorsement', ruleName: 'Claims of government endorsement', severity: 'high', quote: 'This plan is approved and recommended by Medicare itself.', timestampSec: 48, confidence: 0.93 },
      { ruleId: 'false-urgency', ruleName: 'False urgency', severity: 'medium', quote: 'If we do not enroll you today the zero premium goes away tomorrow.', timestampSec: 121, confidence: 0.81 },
    ],
  }),
  qa(2, 'agent-tasha', 'fe_inbounds', 268, minutesAgo(92), 'pending_review', {
    summary: 'The agent quoted a guaranteed payout without mentioning the two-year waiting period on the policy discussed.',
    transcript:
      'Agent: So for thirty-nine dollars a month your family gets ten thousand dollars, guaranteed, from day one.\nCustomer: From the first day? Even with my heart condition?\nAgent: Yes ma\'am, guaranteed acceptance.\nCustomer: That sounds good. What do you need from me?',
    violations: [{ ruleId: 'benefit-misstatement', ruleName: 'Misstating policy benefits', severity: 'high', quote: 'Your family gets ten thousand dollars, guaranteed, from day one.', timestampSec: 95, confidence: 0.77 }],
  }),
  qa(3, 'agent-devon', 'aca_transfers', 351, minutesAgo(205), 'pending_review', {
    summary: 'Recording disclosure was given late, about a minute into the call, after personal details were collected.',
    transcript: 'Agent: Can I get your date of birth and zip code?\nCustomer: Sure, March ninth, nineteen sixty-one, seven five two oh one.\nAgent: Thank you. Also, just so you know, this call is recorded for quality.',
    violations: [{ ruleId: 'recording-disclosure', ruleName: 'Late recording disclosure', severity: 'low', quote: 'Also, just so you know, this call is recorded for quality.', timestampSec: 64, confidence: 0.69 }],
  }),
  qa(4, 'agent-priya', 'fe_tv_calls', 0, minutesAgo(3), 'processing', { summary: '', transcript: '' }),
  qa(5, 'agent-luis', 'medicare_transfers', 503, daysAgo(1, 15, 20), 'confirmed', {
    summary: 'The agent enrolled the caller without reading the required disclaimer and spoke over two requests to stop.',
    transcript: 'Customer: I do not want to change anything today.\nAgent: It only takes a minute, I am putting it through now.\nCustomer: Please stop.',
    violations: [{ ruleId: 'consent', ruleName: 'Enrollment without consent', severity: 'high', quote: 'It only takes a minute, I am putting it through now.', timestampSec: 301, confidence: 0.95 }],
    review: { by: me.name, at: daysAgo(1, 17, 5), note: 'Clear violation. Agent flagged and removed from the Medicare pool.' },
  }),
  qa(6, 'agent-hannah', 'fe_inbounds_short', 187, daysAgo(2, 12, 44), 'dismissed', {
    summary: 'Possible pressure language near the end of the call.',
    transcript: 'Agent: I can hold this rate until Friday if you want time to think.\nCustomer: That works, call me Thursday.',
    violations: [{ ruleId: 'false-urgency', ruleName: 'False urgency', severity: 'low', quote: 'I can hold this rate until Friday.', timestampSec: 160, confidence: 0.41 }],
    review: { by: me.name, at: daysAgo(2, 14, 10), note: 'Agent offered more time, not less. Not a violation.' },
  }),
  qa(7, 'agent-maria', 'fe_inbounds', 322, minutesAgo(48), 'clear', {
    summary: 'No compliance issues found. Disclosures were read and the caller agreed to the application.',
    transcript: 'Agent: This call is recorded. I am a licensed agent in Texas.\nCustomer: Okay.\nAgent: Let me walk you through the two options you qualify for.',
  }),
  qa(8, 'agent-owen', 'aca_transfers', 240, minutesAgo(130), 'clear', {
    summary: 'No compliance issues found.',
    transcript: 'Agent: Thanks for calling, this line is recorded.\nCustomer: I need a plan for my family of four.',
  }),
];
const qaSettings = { enabled: true };
const qaCount = (status: string) => qaReviews.filter((r) => r.qaAudioReview.status === status).length;
const findQa = (agentId: string, callId: string) => qaReviews.find((r) => r.agentId === agentId && (r.callLogId === callId || r.id === callId)) ?? fail('Review not found', 404);

const qaHandlers: DemoHandler[] = [
  {
    path: '/api/admin/qa-reviews',
    handle: ({ query }) => {
      const status = query.status || 'pending_review';
      const limit = Number(query.limit) || 20;
      const page = Math.max(1, Number(query.page) || 1);
      const rows = qaReviews.filter((r) => r.qaAudioReview.status === status).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      return { reviews: rows.slice((page - 1) * limit, page * limit), page, total: rows.length, totalPages: Math.max(1, Math.ceil(rows.length / limit)) };
    },
  },
  {
    path: '/api/admin/qa-reviews/status',
    handle: () => ({
      state: !qaSettings.enabled ? 'disabled' : qaCount('processing') ? 'analyzing' : 'idle',
      aiFlagsGeminiEnabled: qaSettings.enabled,
      aiFlagsRuntimeEnabled: qaSettings.enabled,
      aiFlagsEnvLocked: false,
      model: 'gemini-2.5-flash',
      activeRuleCount: 6,
      counts: { processing: qaCount('processing'), pending: qaCount('pending_review'), clear: qaCount('clear'), confirmed: qaCount('confirmed'), dismissed: qaCount('dismissed') },
    }),
  },
  {
    method: 'PATCH',
    path: '/api/admin/qa-reviews/enabled',
    handle: ({ body }) => {
      qaSettings.enabled = Boolean(body?.enabled);
      return { success: true, enabled: qaSettings.enabled, envLocked: false };
    },
  },
  {
    method: 'POST',
    path: /^\/api\/admin\/qa-reviews\/([^/]+)\/([^/]+)\/(confirm|dismiss|reanalyze)$/,
    handle: ({ params, body }) => {
      const row = findQa(params[0], params[1]);
      if (params[2] === 'reanalyze') {
        if (!qaSettings.enabled) fail('AI Flags is turned off.', 503);
        if (row.qaAudioReview.status === 'processing') fail('This call is already being analyzed.', 409);
        // The fixture keeps its findings; a real run would replace them a minute later.
        row.qaAudioReview = { ...row.qaAudioReview, status: 'processing', review: null };
        return { started: true, message: 'Re-analysis started.' };
      }
      const note = String(body?.note ?? '').trim();
      row.qaAudioReview.status = params[2] === 'confirm' ? 'confirmed' : 'dismissed';
      row.qaAudioReview.review = { by: me.name, at: new Date().toISOString(), note };
      if (params[2] === 'confirm') {
        row.agentFlagged = true;
        flaggedAgents.add(row.agentId);
      }
      return { success: true, status: row.qaAudioReview.status };
    },
  },
];

// ── Agencies ────────────────────────────────────────────────────────────────

const agencies: Row[] = [
  { id: 'agency-lonestar', name: 'Lone Star Benefits', slug: 'lone-star-benefits', status: 'active', lockedCampaignIds: ['fe_tv_calls'], createdAt: daysAgo(120), createdByUid: 'founder-lonestar', inviteCode: 'LSB-4Q7X2M' },
  { id: 'agency-summit', name: 'Summit Senior Advisors', slug: 'summit-senior-advisors', status: 'active', lockedCampaignIds: [], createdAt: daysAgo(64), createdByUid: 'founder-summit', inviteCode: 'SSA-9K3T8R' },
  { id: 'agency-coastal', name: 'Coastal Coverage Group', slug: 'coastal-coverage-group', status: 'suspended', lockedCampaignIds: [], createdAt: daysAgo(210), createdByUid: 'founder-coastal', inviteCode: 'CCG-2H6W5P' },
  {
    id: 'agency-brightpath',
    name: 'Brightpath Insurance',
    slug: 'brightpath-insurance',
    status: 'pending',
    lockedCampaignIds: [],
    createdAt: minutesAgo(190),
    createdByUid: 'founder-brightpath',
    inviteCode: 'BPI-7N4C1D',
    application: { founderUid: 'founder-brightpath', founderName: 'Elena Park', founderEmail: 'elena@brightpath.example', phone: '+15550176621', weeklySpend: '$5,000 - $10,000', usedInbound: 'Yes', verticals: ['Final Expense', 'Medicare'], hearAbout: 'Referral from another agency', website: 'https://brightpath.example', submittedAt: minutesAgo(190) },
  },
  {
    id: 'agency-keystone',
    name: 'Keystone Life Partners',
    slug: 'keystone-life-partners',
    status: 'rejected',
    lockedCampaignIds: [],
    rejectReason: 'Could not verify the business or any active licenses.',
    createdAt: daysAgo(9),
    createdByUid: 'founder-keystone',
    inviteCode: 'KLP-5B8V3Z',
    application: { founderUid: 'founder-keystone', founderName: 'Raymond Diaz', founderEmail: 'ray@keystonelife.example', phone: '+15550193308', weeklySpend: 'Under $1,000', usedInbound: 'No', verticals: ['ACA'], hearAbout: 'Search', submittedAt: daysAgo(9) },
  },
];
const members: Record<string, Row[]> = {
  'agency-lonestar': [
    { uid: 'founder-lonestar', name: 'Grace Whitfield', email: 'grace@lonestar.example', role: 'founder' },
    ...['agent-maria', 'agent-priya', 'agent-tasha'].map((id) => ({ uid: id, name: person(id)?.name, email: person(id)?.email, role: 'agent' })),
  ],
  'agency-summit': [
    { uid: 'founder-summit', name: 'Daniel Osei', email: 'daniel@summitsenior.example', role: 'founder' },
    ...['agent-marcus', 'agent-luis'].map((id) => ({ uid: id, name: person(id)?.name, email: person(id)?.email, role: 'agent' })),
  ],
  'agency-coastal': [
    { uid: 'founder-coastal', name: 'Nora Phillips', email: 'nora@coastalcoverage.example', role: 'founder' },
    { uid: 'agent-owen', name: 'Owen Brooks', email: 'owen.brooks@example.com', role: 'agent' },
  ],
  'agency-brightpath': [{ uid: 'founder-brightpath', name: 'Elena Park', email: 'elena@brightpath.example', role: 'founder' }],
  'agency-keystone': [{ uid: 'founder-keystone', name: 'Raymond Diaz', email: 'ray@keystonelife.example', role: 'founder' }],
};
const agencyView = ({ inviteCode: _c, ...a }: Row) => ({ ...a, agentCount: members[a.id]?.length ?? 0 });
const findAgency = (id: string) => agencies.find((a) => a.id === id) ?? fail('Agency not found', 404);
const slugify = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const agencyHandlers: DemoHandler[] = [
  { path: '/api/admin/agencies', handle: () => ({ agencies: agencies.map(agencyView) }) },
  {
    method: 'POST',
    path: '/api/admin/agencies',
    handle: ({ body }) => {
      const name = String(body?.name ?? '').trim();
      if (!name) fail('Agency name is required');
      const slug = slugify(String(body?.slug || name));
      if (agencies.some((a) => a.slug === slug)) fail('An agency with this slug already exists', 409);
      const agency = { id: nextId('agency'), name, slug, status: 'active', lockedCampaignIds: [], createdAt: new Date().toISOString(), createdByUid: me.uid, inviteCode: `${slug.slice(0, 3).toUpperCase()}-${String(seq).padStart(6, '0')}` };
      agencies.unshift(agency);
      members[agency.id] = [];
      return { agency: agencyView(agency) };
    },
  },
  {
    method: 'PATCH',
    path: /^\/api\/admin\/agencies\/([^/]+)$/,
    handle: ({ params, body }) => {
      const agency = findAgency(params[0]);
      if (body?.name !== undefined) {
        if (!String(body.name).trim()) fail('Agency name is required');
        agency.name = String(body.name).trim();
      }
      if (body?.status !== undefined) {
        if (!['active', 'suspended'].includes(body.status)) fail('Invalid status');
        agency.status = body.status;
      }
      if (Array.isArray(body?.lockedCampaignIds)) agency.lockedCampaignIds = body.lockedCampaignIds;
      return { agency: agencyView(agency) };
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/admin\/agencies\/([^/]+)$/,
    handle: ({ params }) => {
      const agency = findAgency(params[0]);
      if ((members[agency.id] ?? []).length) fail('Cannot delete agency with assigned users');
      agencies.splice(agencies.indexOf(agency), 1);
      const updatedRouteIds = routes.filter((r) => r.agencyId === agency.id).map((r) => ((r.agencyId = null), r.id));
      return { success: true, unlockedCampaignIds: agency.lockedCampaignIds, updatedRouteIds };
    },
  },
  {
    method: 'POST',
    path: /^\/api\/admin\/agencies\/([^/]+)\/(approve|reject)$/,
    handle: ({ params, body }) => {
      const agency = findAgency(params[0]);
      agency.status = params[1] === 'approve' ? 'active' : 'rejected';
      agency.rejectReason = params[1] === 'reject' ? String(body?.reason ?? '').trim() || null : null;
      return { agency: agencyView(agency) };
    },
  },
  {
    method: 'POST',
    path: /^\/api\/admin\/agencies\/([^/]+)\/lock-campaigns$/,
    handle: ({ params, body }) => {
      const agency = findAgency(params[0]);
      const ids: string[] = Array.isArray(body?.lockedCampaignIds) ? body.lockedCampaignIds : [];
      const taken = ids.find((id) => agencies.some((a) => a.id !== agency.id && (a.lockedCampaignIds ?? []).includes(id)));
      if (taken) fail(`${labelOf(taken)} is already exclusive to another agency`, 409);
      agency.lockedCampaignIds = ids.filter((id) => demoCampaigns.some((c) => c.id === id));
      return { agency: agencyView(agency), lockedCampaignIds: agency.lockedCampaignIds };
    },
  },
  { path: /^\/api\/admin\/agencies\/([^/]+)\/members$/, handle: ({ params }) => ({ members: (members[findAgency(params[0]).id] ?? []).map((m) => ({ ...m, platformRole: 'agent', agencyId: params[0] })) }) },
  {
    method: 'DELETE',
    path: /^\/api\/admin\/agencies\/([^/]+)\/members\/([^/]+)$/,
    handle: ({ params }) => {
      const agency = findAgency(params[0]);
      members[agency.id] = (members[agency.id] ?? []).filter((m) => m.uid !== params[1]);
      return { success: true };
    },
  },
  {
    path: /^\/api\/admin\/agencies\/([^/]+)\/invite$/,
    handle: ({ params }) => {
      const agency = findAgency(params[0]);
      const url = `https://callsflow.example/join/${agency.inviteCode}`;
      return { code: agency.inviteCode, shareUrl: url, joinUrl: url, agencyName: agency.name, status: agency.status };
    },
  },
];

// ── Phone routing ───────────────────────────────────────────────────────────

const routes: Row[] = [
  { id: 'did-1', phoneE164: '+18335550110', campaignId: 'fe_inbounds', label: 'TV spot A', active: true, agencyId: null },
  { id: 'did-2', phoneE164: '+18335550134', campaignId: 'fe_inbounds_short', label: 'Mailer Q3', active: true, agencyId: null },
  { id: 'did-3', phoneE164: '+18335550158', campaignId: 'fe_tv_calls', label: 'Late night TV', active: true, agencyId: 'agency-lonestar' },
  // Exclusive campaign without its agency: the screen flags this one.
  { id: 'did-4', phoneE164: '+18335550171', campaignId: 'fe_tv_calls', label: 'Daytime TV', active: true, agencyId: null },
  { id: 'did-5', phoneE164: '+18335550192', campaignId: 'medicare_transfers', label: 'Transfer partner', active: true, agencyId: 'agency-summit' },
  { id: 'did-6', phoneE164: '+18335550127', campaignId: 'medicare_inbound_2', label: '', active: false, agencyId: null },
  { id: 'did-7', phoneE164: '+18335550146', campaignId: 'aca_transfers', label: 'ACA warm transfers', active: true, agencyId: null },
];
const normalizeE164 = (input: unknown) => {
  const raw = String(input ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return raw.startsWith('+') && digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
};
const checkRouteAgency = (campaignId: string, agencyId: string | null) => {
  if (agencyId && !agencies.some((a) => a.id === agencyId)) fail('Agency not found');
  const owner = agencies.find((a) => (a.lockedCampaignIds ?? []).includes(campaignId));
  if (owner && owner.id !== agencyId) fail(`Campaign is locked to ${owner.name}. Assign the route to that agency.`);
};

const routeHandlers: DemoHandler[] = [
  { path: '/api/admin/dids', handle: () => ({ dids: routes }) },
  {
    method: 'POST',
    path: '/api/admin/dids',
    handle: ({ body }) => {
      const phoneE164 = normalizeE164(body?.phoneE164) ?? fail('Invalid phone number');
      const campaignId = String(body?.campaignId ?? '');
      if (!demoCampaigns.some((c) => c.id === campaignId)) fail('Invalid campaignId');
      if (routes.some((r) => r.phoneE164 === phoneE164)) fail('A route for this phone number already exists', 409);
      const agencyId = body?.agencyId || null;
      checkRouteAgency(campaignId, agencyId);
      const route = { id: nextId('did'), phoneE164, campaignId, label: String(body?.label ?? '').trim(), active: body?.active !== false, agencyId };
      routes.push(route);
      return route;
    },
  },
  {
    method: 'PATCH',
    path: /^\/api\/admin\/dids\/([^/]+)$/,
    handle: ({ params, body }) => {
      const route = routes.find((r) => r.id === params[0]) ?? fail('Route not found', 404);
      if (body?.agencyId !== undefined) {
        checkRouteAgency(route.campaignId, body.agencyId || null);
        route.agencyId = body.agencyId || null;
      }
      if (body?.active !== undefined) route.active = Boolean(body.active);
      return route;
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/admin\/dids\/([^/]+)$/,
    handle: ({ params }) => {
      const i = routes.findIndex((r) => r.id === params[0]);
      if (i < 0) fail('Route not found', 404);
      routes.splice(i, 1);
      return { success: true };
    },
  },
];

// ── Notifications ───────────────────────────────────────────────────────────

const allUsers = [
  ...people.map(({ id, name, email }) => ({ id, name, email, phone: '' })),
  { id: 'founder-lonestar', name: 'Grace Whitfield', email: 'grace@lonestar.example', phone: '' },
  { id: 'founder-summit', name: 'Daniel Osei', email: 'daniel@summitsenior.example', phone: '' },
  { id: 'founder-brightpath', name: 'Elena Park', email: 'elena@brightpath.example', phone: '' },
  { id: 'agent-sofia', name: 'Sofia Alvarez', email: 'sofia.alvarez@example.com', phone: '' },
  { id: 'agent-ben', name: 'Ben Whitaker', email: 'ben.whitaker@example.com', phone: '' },
  { id: me.uid, name: me.name, email: demoUser.email ?? '', phone: '' },
];
const TOTAL_USERS = 212;
const broadcasts: Row[] = [
  { id: 'bc-1', type: 'admin_broadcast', title: 'New campaign: ACA Transfers', body: 'ACA Transfers is live for licensed agents. Check the Campaigns tab for pricing and the 120 second buffer.', priority: 'normal', revoked: false, recipientCount: TOTAL_USERS, createdAtIso: daysAgo(1, 10, 15), expiresAt: null },
  { id: 'bc-2', type: 'maintenance', title: 'Scheduled maintenance', body: 'Dialer offline 11:00 PM – 11:30 PM EST on Sunday.', priority: 'high', revoked: false, recipientCount: TOTAL_USERS, createdAtIso: daysAgo(4, 18, 0), expiresAt: daysAgo(3, 23, 30) },
  { id: 'bc-3', type: 'admin_broadcast', title: 'Weekend bonus hours', body: 'FE Inbounds volume is up this weekend. Go live Saturday 9 AM – 2 PM EST for the best call flow.', priority: 'low', revoked: false, recipientCount: 208, createdAtIso: daysAgo(6, 9, 30), expiresAt: daysAgo(4, 9, 30) },
  { id: 'bc-4', type: 'admin_broadcast', title: 'Updated script for Medicare', body: 'Sent to the wrong group.', priority: 'normal', revoked: true, recipientCount: 0, createdAtIso: daysAgo(8, 13, 45), expiresAt: null },
];
const maintenance: Row = { active: false, title: '', message: '', startsAt: null, endsAt: null };
const checkDraft = (body: any) => {
  const title = String(body?.title ?? '').trim();
  const text = String(body?.body ?? '').trim();
  if (!title || !text) fail('title and body are required');
  if (title.length > 140) fail('title must be 140 characters or fewer');
  if (text.length > 2000) fail('body must be 2000 characters or fewer');
  const priority = ['low', 'normal', 'high'].includes(body?.priority) ? body.priority : 'normal';
  return { title, body: text, priority, expiresAt: body?.expiresAt || null };
};
const addBroadcast = (draft: Row, recipientCount: number, type = 'admin_broadcast') => {
  const row = { id: nextId('bc'), type, revoked: false, recipientCount, createdAtIso: new Date().toISOString(), ...draft };
  broadcasts.unshift(row);
  return row;
};

const notificationHandlers: DemoHandler[] = [
  { path: '/api/admin/notifications/broadcasts', handle: ({ query }) => ({ rows: broadcasts.slice(0, Number(query.limit) || 50) }) },
  {
    method: 'POST',
    path: '/api/admin/notifications/broadcast',
    handle: ({ body }) => {
      const row = addBroadcast(checkDraft(body), TOTAL_USERS);
      return { success: true, broadcastId: row.id, recipientCount: row.recipientCount };
    },
  },
  {
    method: 'POST',
    path: '/api/admin/notifications/targeted',
    handle: ({ body }) => {
      const ids: string[] = Array.isArray(body?.userIds) ? [...new Set<string>(body.userIds)] : [];
      if (!ids.length) fail('userIds is required');
      const row = addBroadcast(checkDraft(body), ids.length);
      return { success: true, broadcastId: row.id, recipientCount: ids.length };
    },
  },
  {
    method: 'PATCH',
    path: /^\/api\/admin\/notifications\/broadcasts\/([^/]+)$/,
    handle: ({ params, body }) => {
      const row = broadcasts.find((b) => b.id === params[0]) ?? fail('Broadcast not found', 404);
      if (row.revoked) fail('A revoked broadcast cannot be edited');
      const draft = checkDraft(body);
      Object.assign(row, { title: draft.title, body: draft.body, priority: draft.priority });
      return { success: true, row, updatedCount: row.recipientCount };
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/admin\/notifications\/broadcasts\/([^/]+)$/,
    handle: ({ params }) => {
      const row = broadcasts.find((b) => b.id === params[0]) ?? fail('Broadcast not found', 404);
      const removedCount = row.revoked ? 0 : row.recipientCount;
      Object.assign(row, { revoked: true, recipientCount: 0 });
      return { success: true, row, removedCount };
    },
  },
  { path: '/api/admin/maintenance', handle: () => ({ maintenance }) },
  {
    method: 'PATCH',
    path: '/api/admin/maintenance',
    handle: ({ body }) => {
      const active = Boolean(body?.active);
      const title = String(body?.title ?? '').trim();
      const message = String(body?.message ?? '').trim();
      if (active && (!title || !message)) fail('title and message are required when maintenance is active');
      Object.assign(maintenance, { active, title: active ? title : '', message: active ? message : '', startsAt: active ? body?.startsAt ?? null : null, endsAt: active ? body?.endsAt ?? null : null });
      if (active) addBroadcast({ title, body: message, priority: 'high', expiresAt: maintenance.endsAt }, TOTAL_USERS, 'maintenance');
      return { success: true, maintenance };
    },
  },
  { path: '/api/admin/users/all-lite', handle: () => ({ users: allUsers }) },
];

// ── Support desk ────────────────────────────────────────────────────────────

const msg = (n: number, conversationId: string, staff: null | 'me' | 'nina', text: string, createdAt: string, attachments: Row[] = []): Row => ({
  id: `m-${String(n).padStart(4, '0')}`,
  conversationId,
  senderId: staff === 'me' ? me.uid : staff === 'nina' ? 'support-nina' : conversationId,
  senderRole: staff === 'me' ? 'admin' : staff === 'nina' ? 'support' : 'user',
  senderName: staff === 'me' ? me.name : staff === 'nina' ? 'Nina Patel' : allUsers.find((u) => u.id === conversationId)?.name,
  text,
  createdAt,
  attachments,
});

const threads: Record<string, Row[]> = {
  'agent-maria': [
    msg(1, 'agent-maria', null, 'Hi, I topped up $200 about twenty minutes ago and my wallet still shows the old balance.', minutesAgo(26)),
    msg(2, 'agent-maria', null, 'Here is the receipt from my bank.', minutesAgo(25), [{ id: 'media-1', name: 'receipt.pdf', mimeType: 'application/pdf', size: 82_114, kind: 'file', durationMs: null, url: '/api/support-desk/conversations/agent-maria/media/media-1' }]),
    msg(3, 'agent-maria', null, 'I have calls waiting and cannot go live. Can someone look at this?', minutesAgo(6)),
  ],
  'agent-devon': [
    msg(4, 'agent-devon', null, 'Is there a way to pause a campaign from my side without going offline on the others?', minutesAgo(190)),
    msg(5, 'agent-devon', 'me', 'Yes. On the Go Live screen, untick the campaign and tap Update. The others stay live.', minutesAgo(171)),
    msg(6, 'agent-devon', null, 'Got it, thanks. One more thing: my contest from yesterday still says pending.', minutesAgo(64)),
  ],
  'agent-priya': [
    msg(7, 'agent-priya', null, 'My headset mic is not being picked up in the app since the update.', minutesAgo(320)),
    msg(8, 'agent-priya', 'nina', 'Sorry about that. Can you open Settings, Audio, and tell me which input is selected?', minutesAgo(300)),
    msg(9, 'agent-priya', null, 'It says "Default". I switched it to the headset and it works now.', minutesAgo(281)),
    msg(10, 'agent-priya', 'nina', 'Great. I will leave this open for today in case it comes back.', minutesAgo(275)),
  ],
  'agent-marcus': [
    msg(11, 'agent-marcus', 'me', 'Hi Marcus, one of your Medicare calls was flagged for review. Nothing to do yet, I will follow up once it has been checked.', minutesAgo(30)),
  ],
  'agent-hannah': [
    msg(12, 'agent-hannah', null, 'Can I get an invoice for my September top-ups?', daysAgo(2, 9, 12)),
    msg(13, 'agent-hannah', 'nina', 'Sent to your email on file. Let us know if you need anything else.', daysAgo(2, 9, 40)),
    msg(14, 'agent-hannah', null, 'Received, thank you!', daysAgo(2, 9, 44)),
  ],
  'agent-luis': [
    msg(15, 'agent-luis', null, 'Why was I charged for a 58 second call on FE TV?', daysAgo(5, 14, 2)),
    msg(16, 'agent-luis', 'me', 'The buffer on FE TV Calls is 60 seconds, so that call was not billed. The charge you see is for the call right after it.', daysAgo(5, 14, 30)),
  ],
};
// A long history so "Load earlier messages" has something to load.
for (let i = 0; i < 46; i += 1) {
  threads['agent-devon'].unshift(msg(900 - i, 'agent-devon', i % 2 ? 'me' : null, i % 2 ? `Thanks for the update. Noted on our side (${46 - i}).` : `Checking in about my account, day ${46 - i}.`, daysAgo(2 + Math.floor(i / 4), 16 - (i % 4), 10)));
}

const conversations: Row[] = [
  { id: 'agent-maria', status: 'waiting', assignedTo: null, assignedName: null, unreadForSupport: 3, closedAt: null },
  { id: 'agent-devon', status: 'waiting', assignedTo: me.uid, assignedName: me.name, unreadForSupport: 1, closedAt: null },
  { id: 'agent-priya', status: 'open', assignedTo: 'support-nina', assignedName: 'Nina Patel', unreadForSupport: 0, closedAt: null },
  { id: 'agent-marcus', status: 'open', assignedTo: me.uid, assignedName: me.name, unreadForSupport: 0, closedAt: null },
  { id: 'agent-hannah', status: 'closed', assignedTo: 'support-nina', assignedName: 'Nina Patel', unreadForSupport: 0, closedAt: daysAgo(2, 10, 0) },
  { id: 'agent-luis', status: 'closed', assignedTo: me.uid, assignedName: me.name, unreadForSupport: 0, closedAt: daysAgo(5, 15, 0) },
];
const preview = (m?: Row) => (m ? m.text || (m.attachments?.length ? `Sent ${m.attachments.length === 1 ? 'an attachment' : `${m.attachments.length} attachments`}` : '') : '');
const convoView = (c: Row): Row => {
  const list = threads[c.id] ?? [];
  const last = list[list.length - 1];
  const user = allUsers.find((u) => u.id === c.id);
  const lastStaff = [...list].reverse().find((m) => m.senderRole !== 'user');
  return { ...c, userId: c.id, userName: user?.name ?? 'Customer', userEmail: user?.email ?? '', lastMessageAt: last?.createdAt ?? null, lastMessagePreview: preview(last).slice(0, 140), lastSenderRole: last?.senderRole ?? null, lastStaffId: lastStaff?.senderId ?? null, messageCount: list.length, createdAt: list[0]?.createdAt ?? null };
};
const findConvo = (id: string) => conversations.find((c) => c.id === id) ?? fail('Conversation not found', 404);
const uploads: Record<string, Row> = {};
const waitLabel = (iso: string) => {
  const mins = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  return mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${mins % 60}m`;
};
const staffMessage = (id: string, text: string, attachmentIds: unknown) => {
  const body = String(text ?? '').trim();
  const ids: string[] = Array.isArray(attachmentIds) ? attachmentIds : [];
  if (!body && !ids.length) fail('Message text or an attachment is required');
  if (body.length > 4000) fail('Message is too long');
  if (ids.length > 5) fail('Up to 5 attachments per message');
  const message = { id: `m-${Date.now()}-${++seq}`, conversationId: id, senderId: me.uid, senderRole: 'admin', senderName: me.name, text: body, createdAt: new Date().toISOString(), attachments: ids.map((mediaId) => uploads[mediaId]).filter(Boolean) };
  (threads[id] ??= []).push(message);
  return message;
};

const deskHandlers: DemoHandler[] = [
  {
    path: '/api/support-desk/conversations',
    handle: ({ query }) => {
      const closed = query.status === 'closed';
      const rows = conversations.filter((c) => (c.status === 'closed') === closed).map(convoView).sort((a, b) => String(b.lastMessageAt).localeCompare(String(a.lastMessageAt)));
      return { rows, staffOnline: 2 };
    },
  },
  {
    path: '/api/support-desk/kpis',
    handle: () => {
      const views = conversations.map(convoView);
      const waiting = views.filter((c) => c.status !== 'closed' && c.lastSenderRole === 'user');
      const oldest = waiting.map((c) => c.lastMessageAt as string).sort()[0];
      return { open: views.filter((c) => c.status !== 'closed').length, waiting: waiting.length, closed: views.filter((c) => c.status === 'closed').length, closedToday: 0, oldestWaitLabel: oldest ? waitLabel(oldest) : '—', conversationsToday: 4, avgFirstReplyLabel: '6m' };
    },
  },
  {
    path: '/api/support-desk/users/search',
    handle: ({ query }) => {
      const q = String(query.q ?? '').trim().toLowerCase();
      if (q.length < 2) return { users: [] };
      return { users: allUsers.filter((u) => u.id !== me.uid && (u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))).slice(0, Number(query.limit) || 20) };
    },
  },
  {
    method: 'POST',
    path: '/api/support-desk/conversations/outbound',
    handle: ({ body }) => {
      const userId = String(body?.userId ?? '');
      if (!userId) fail('userId is required');
      let convo = conversations.find((c) => c.id === userId);
      if (!convo) {
        convo = { id: userId, status: 'open', assignedTo: me.uid, assignedName: me.name, unreadForSupport: 0, closedAt: null };
        conversations.push(convo);
      }
      const message = staffMessage(userId, body?.text, body?.attachments);
      Object.assign(convo, { status: 'open', closedAt: null });
      return { conversation: convoView(convo), message };
    },
  },
  {
    path: /^\/api\/support-desk\/conversations\/([^/]+)\/messages$/,
    handle: ({ params, query }) => {
      const convo = findConvo(params[0]);
      const all = threads[convo.id] ?? [];
      const limit = Math.min(100, Number(query.limit) || 40);
      // The cursor is the id of the oldest message already loaded.
      const end = query.cursor ? Math.max(0, all.findIndex((m) => m.id === query.cursor)) : all.length;
      const start = Math.max(0, end - limit);
      const readChanged = query.markRead === '1' && convo.unreadForSupport > 0;
      if (query.markRead === '1') convo.unreadForSupport = 0;
      return { conversation: convoView(convo), messages: all.slice(start, end), nextCursor: start > 0 ? all[start].id : null, readChanged };
    },
  },
  {
    method: 'POST',
    path: /^\/api\/support-desk\/conversations\/([^/]+)\/messages$/,
    handle: ({ params, body }) => {
      const convo = findConvo(params[0]);
      const message = staffMessage(convo.id, body?.text, body?.attachments);
      // A staff reply reopens a closed thread, as on the server.
      Object.assign(convo, { status: 'open', closedAt: null, unreadForSupport: 0 });
      return { conversation: convoView(convo), message };
    },
  },
  {
    method: 'POST',
    path: /^\/api\/support-desk\/conversations\/([^/]+)\/media$/,
    handle: ({ params, body }) => {
      findConvo(params[0]);
      const mimeType = String(body?.mimeType || 'application/octet-stream');
      if (Number(body?.size) > 10 * 1024 * 1024) fail('File is too large (max 10 MB)', 413);
      const id = nextId('media');
      const kind = mimeType.startsWith('image/') ? 'image' : mimeType.startsWith('audio/') ? 'audio' : 'file';
      // Sample mode has no file store: point images back at the picked file so they still show.
      const url = kind === 'image' && body?.uri ? String(body.uri) : `/api/support-desk/conversations/${params[0]}/media/${id}`;
      uploads[id] = { id, name: String(body?.name || 'attachment'), mimeType, size: Number(body?.size) || 0, kind, durationMs: null, url, thumbUrl: url, hasThumb: kind === 'image' };
      return { media: uploads[id] };
    },
  },
  {
    method: 'POST',
    path: /^\/api\/support-desk\/conversations\/([^/]+)\/(read|claim|close)$/,
    handle: ({ params }) => {
      const convo = findConvo(params[0]);
      if (params[1] === 'read') convo.unreadForSupport = 0;
      if (params[1] === 'claim') {
        if (convo.status === 'closed') fail('Conversation is closed', 409);
        Object.assign(convo, { assignedTo: me.uid, assignedName: me.name });
      }
      if (params[1] === 'close') Object.assign(convo, { status: 'closed', closedAt: new Date().toISOString(), unreadForSupport: 0 });
      return { conversation: convoView(convo) };
    },
  },
  {
    path: /^\/api\/support-desk\/conversations\/([^/]+)\/customer-summary$/,
    handle: ({ params }) => {
      const user = allUsers.find((u) => u.id === params[0]) ?? fail('User not found', 404);
      const n = user.id.length;
      return {
        user: { id: user.id, name: user.name, email: user.email, role: user.id.startsWith('founder') ? 'founder' : 'agent', createdAt: daysAgo(40 + n * 6), avatarUrl: null },
        wallet: { balanceCents: 4200 + n * 1375, balanceFormatted: `$${((4200 + n * 1375) / 100).toFixed(2)}` },
        recentCalls: [0, 1, 2, 3].map((i) => ({ id: `${user.id}-call-${i}`, createdAt: minutesAgo(35 + i * 210), duration: [312, 58, 644, 127][i], status: ['completed', 'no-answer', 'completed', 'completed'][i], caller: `+1555016${String(3000 + n * 91 + i * 7).slice(-4)}` })),
        internalNotes: user.id === 'agent-devon' ? [{ id: 'note-1', text: 'Prefers replies by chat, not phone. Works evenings.', authorName: 'Nina Patel', authorRole: 'support', createdAt: daysAgo(12) }] : [],
      };
    },
  },
];

// ── Shared fallback ─────────────────────────────────────────────────────────

/** The admin overview group owns this endpoint; this copy only answers if theirs is missing. */
const overviewFallback: DemoHandler = {
  path: '/api/admin/overview-lite',
  handle: () => ({
    campaigns: demoCampaigns.map((c) => ({ id: c.id, label: c.label, buffer: c.buffer, price: c.price, paused: Boolean(c.paused) })),
    agents: people.map((p) => ({ id: p.id, agentId: p.id, name: p.name, email: p.email, agencyId: p.agencyId, flagged: flaggedAgents.has(p.id) })),
    liveCalls: [
      { callSid: callSid(201), agentId: 'agent-maria', agentName: 'Maria Santos', agencyId: 'agency-lonestar', campaignId: 'fe_tv_calls', startedAt: minutesAgo(4) },
      { callSid: callSid(202), agentId: 'agent-priya', agentName: 'Priya Nair', agencyId: 'agency-lonestar', campaignId: 'fe_inbounds', startedAt: minutesAgo(2) },
      { callSid: callSid(203), agentId: 'agent-marcus', agentName: 'Marcus Bell', agencyId: 'agency-summit', campaignId: 'medicare_transfers', startedAt: minutesAgo(7) },
      { callSid: callSid(204), agentId: 'agent-devon', agentName: 'Devon Clarke', agencyId: null, campaignId: 'aca_transfers', startedAt: minutesAgo(1) },
    ],
  }),
};

/** Sample-data endpoints for admin review & tools and the support desk. */
export const adminExtraHandlers: DemoHandler[] = [...contestHandlers, ...suspiciousHandlers, ...qaHandlers, ...agencyHandlers, ...routeHandlers, ...notificationHandlers, ...deskHandlers, overviewFallback];
