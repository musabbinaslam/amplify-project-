import type { DemoHandler } from './util';
import { demoProfile, demoUser } from './session';
import { daysAgo, minutesAgo } from './util';

/**
 * Sample-data endpoints for leaderboard, scripts, notes, AI training, support,
 * referrals and settings. State lives in memory so edits show up while the app is open.
 */

let seq = 0;
const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}${(seq += 1)}`;
const now = () => new Date().toISOString();
const ME = demoUser.uid;
const MY_NAME = demoUser.name || 'Jordan Reyes';

// ── Leaderboard ──────────────────────────────────────────────────────────────
// [name, policies closed this month, billable calls, average call seconds]
const AGENTS: [string, number, number, number][] = [
  ['Dana Whitfield', 41, 148, 412],
  ['Marcus Bell', 37, 151, 388],
  ['Priya Nair', 33, 126, 441],
  ['Tom Okafor', 29, 133, 365],
  ['Elena Soto', 26, 109, 398],
  [MY_NAME, 24, 102, 372],
  ['Chris Lindqvist', 22, 117, 344],
  ['Aisha Rahman', 19, 96, 420],
  ['Ben Carver', 17, 88, 351],
  ['Lucia Marino', 15, 91, 333],
  ['Noah Fischer', 13, 74, 362],
  ['Grace Adeyemi', 11, 69, 318],
  ['Sam Patel', 9, 63, 301],
  ['Hannah Brooks', 7, 58, 287],
  ['Diego Alvarez', 5, 44, 295],
  ['Kate Morrison', 4, 39, 266],
  ['Owen Doyle', 2, 27, 248],
  ['Mei Tanaka', 1, 18, 231],
];
const PERIOD_FACTOR: Record<string, number> = { today: 0.09, week: 0.32, month: 1, all: 4.6 };

function leaderboard(period: string) {
  const factor = PERIOD_FACTOR[period] ?? 1;
  const rows = AGENTS.map(([name, policies, billable, avg], i) => {
    const policiesClosed = Math.round(policies * factor);
    const billableCalls = Math.max(policiesClosed, Math.round(billable * factor));
    return {
      agentId: name === MY_NAME ? ME : `agent_${i + 1}`,
      name,
      photoURL: null,
      calls: Math.round(billableCalls * 1.35),
      billableCalls,
      policiesClosed,
      policyClosedRate: billableCalls ? Math.round((policiesClosed / billableCalls) * 1000) / 10 : 0,
      revenue: policiesClosed * 640,
      avgDuration: avg,
      totalDuration: avg * billableCalls,
      rank: null as number | null,
    };
  });
  const entries = rows.filter((r) => r.policiesClosed > 0).map((r, i) => ({ ...r, rank: i + 1 }));
  const me = entries.find((e) => e.agentId === ME) ?? rows.find((r) => r.agentId === ME) ?? null;
  return { period, window: null, totalAgents: entries.length, entries, me, generatedAt: now() };
}

// ── Scripts ──────────────────────────────────────────────────────────────────
const customScripts = [
  {
    id: 'cs_1',
    title: 'Callback opener',
    text: "Hi, this is Jordan calling you back about the final expense coverage you asked about.\n\nDo you have two minutes so I can confirm a few details and get you an exact price?\n\nGreat. First, can you confirm your date of birth and the state you live in?",
    updatedAt: daysAgo(3, 10, 12),
  },
];

// ── Notes ────────────────────────────────────────────────────────────────────
const p = (lines: string[]) => lines.map((line) => `<p>${line || '<br>'}</p>`).join('');
const note = (id: string, title: string, lines: string[], updatedAt: string) => ({ id, title, text: lines.join('\n'), textHtml: p(lines), updatedAt });
const notes = [
  note('n1', 'Callback: Robert M. (TX)', ['Wants $10k whole life, non-smoker, 67.', 'Call back Thursday after 2 pm. Wife handles the bank account.'], minutesAgo(55)),
  note('n2', 'Objection: "I need to think about it"', ['Ask what part they want to think over.', 'Offer to hold the quote for 24 hours and set a time to call back.'], daysAgo(1, 16, 40)),
  note('n3', 'Medicare AEP reminders', ['Confirm Part A and B effective dates first.', 'Check doctors and prescriptions before quoting a plan.', '', 'Do not quote without the ZIP code.'], daysAgo(4, 11, 5)),
  note('n4', 'Carrier underwriting cheatsheet', ['COPD: graded benefit with most carriers.', 'Diabetes with insulin under 50: check the knockout list.', 'Stroke over 2 years ago: level benefit is usually fine.'], daysAgo(9, 9, 30)),
];

// ── AI training ──────────────────────────────────────────────────────────────
const rubric = (opening: number, discovery: number, objections: number, compliance: number, closing: number) => [
  { key: 'opening', label: 'Opening and rapport', score: opening },
  { key: 'discovery', label: 'Needs discovery', score: discovery },
  { key: 'objections', label: 'Objection handling', score: objections },
  { key: 'compliance', label: 'Compliance', score: compliance },
  { key: 'closing', label: 'Closing', score: closing },
];
const avgOf = (list: { score: number }[]) => Math.round(list.reduce((sum, r) => sum + r.score, 0) / Math.max(1, list.length));
const card = (n: number, days: number, campaign: string, state: string, outcome: string, durationSec: number, r: ReturnType<typeof rubric>, strengths: string[], improvements: string[]) => ({
  id: `sc_${n}`,
  callId: `CA${String(4810 + n * 37).padStart(6, '0')}`,
  date: daysAgo(days, 9 + (n % 8), (n * 13) % 60),
  campaign,
  state,
  caller: null,
  outcome,
  durationSec,
  score: avgOf(r),
  confidence: 0.78 + (n % 5) * 0.04,
  rubric: r,
  strengths,
  improvements,
  flags: [],
});
const scorecards = [
  card(1, 0, 'Final Expense', 'TX', 'sale', 252, rubric(90, 86, 78, 92, 84), ['Confirmed the beneficiary early and kept the caller engaged.', 'Read the required disclosures clearly.'], ['Paused too long after the price. Ask a closing question right away.']),
  card(2, 1, 'Final Expense', 'FL', 'no-sale', 198, rubric(82, 74, 58, 90, 61), ['Friendly opening and a clear reason for the call.'], ['Price objection went unanswered. Tie the premium to the funeral cost.', 'Offer a second coverage amount before ending the call.']),
  card(3, 1, 'Medicare', 'GA', 'callback', 341, rubric(88, 90, 80, 94, 72), ['Checked doctors and prescriptions before talking plans.', 'Set a specific callback time.'], ['Confirm the callback number before hanging up.']),
  card(4, 2, 'Final Expense', 'NC', 'sale', 415, rubric(92, 88, 86, 95, 90), ['Handled "I need to talk to my daughter" by inviting her onto the call.', 'Clean, complete application walkthrough.'], ['Could shorten the health questions by grouping them.']),
  card(5, 3, 'ACA', 'OH', 'hangup', 64, rubric(60, 42, 50, 85, 40), ['Stated the recorded-line notice.'], ['Opening ran 25 seconds before asking a question.', 'Lead with what the caller asked about.']),
  card(6, 4, 'Final Expense', 'AZ', 'no-sale', 233, rubric(80, 76, 64, 91, 66), ['Good discovery on existing coverage.'], ['Did not ask for the sale after presenting the options.']),
  card(7, 5, 'Medicare', 'TX', 'sale', 502, rubric(86, 92, 84, 96, 88), ['Explained the plan differences in plain language.'], ['Summarise the next steps once more at the end.']),
  card(8, 9, 'Final Expense', 'FL', 'callback', 187, rubric(78, 70, 62, 90, 60), ['Polite and patient with a distracted caller.'], ['Set an exact time for the callback instead of "later this week".']),
  card(9, 16, 'Final Expense', 'GA', 'no-sale', 144, rubric(72, 66, 55, 88, 52), ['Verified the state and age quickly.'], ['Skipped the budget question, so the quote missed.']),
  card(10, 34, 'ACA', 'NC', 'sale', 388, rubric(80, 78, 70, 92, 76), ['Confirmed household size and income before quoting.'], ['Slow down when reading the plan name and premium.']),
];
const drills = [
  { id: 'drill_objections', title: 'Answer the price objection', focus: 'Objection handling', reason: 'Scored under 65 on objection handling in 3 recent calls.', recommendedScript: 'I hear you. Most families tell me the same thing. A funeral runs about nine thousand dollars today. Which is easier on your family: this monthly amount, or that bill all at once?', status: 'new' },
  { id: 'drill_closing', title: 'Ask for the sale', focus: 'Closing', reason: 'Two calls ended without a closing question.', recommendedScript: 'Based on what you told me, the ten thousand dollar plan fits best. Shall we get that started today so you are covered from this month?', status: 'in-progress' },
  { id: 'drill_opening', title: 'Shorter opening', focus: 'Opening and rapport', reason: 'Openings over 20 seconds led to one hang-up.', recommendedScript: 'Hi, this is Jordan on a recorded line. You asked about final expense coverage. Is now still a good time?', status: 'new' },
];
const inRange = (iso: string, query: Record<string, string>) => {
  const day = iso.slice(0, 10);
  return (!query.from || day >= query.from) && (!query.to || day <= query.to);
};
const cardsIn = (query: Record<string, string>) => scorecards.filter((c) => inRange(c.date, query));

// ── Support chat ─────────────────────────────────────────────────────────────
type DemoMessage = { id: string; senderId: string; senderRole: 'user' | 'support' | 'admin'; senderName: string; text: string; createdAt: string; replyTo: null; type: string; attachments: unknown[]; conversationId: string };
const message = (id: string, role: DemoMessage['senderRole'], text: string, createdAt: string, attachments: unknown[] = []): DemoMessage => ({
  id,
  senderId: role === 'user' ? ME : 'staff_1',
  senderRole: role,
  senderName: role === 'user' ? MY_NAME : 'Riley',
  text,
  createdAt,
  replyTo: null,
  type: attachments.length ? 'media' : 'text',
  attachments,
  conversationId: ME,
});
const messages: DemoMessage[] = [
  message('m1', 'user', 'Hi, a call dropped after 12 seconds but I was still charged. Can you take a look?', daysAgo(1, 13, 22)),
  message('m2', 'support', 'Hi Jordan, happy to check. Do you have the time of the call or the caller number?', daysAgo(1, 13, 26)),
  message('m3', 'user', 'Around 1:10 pm, FE Inbounds, the number ended in 4471.', daysAgo(1, 13, 27)),
  message('m4', 'support', 'Found it. The caller hung up before the buffer, so that one should not have billed. I have credited $25 back to your wallet.', daysAgo(1, 13, 41)),
  message('m5', 'support', 'You can also contest a call yourself from the call log if it happens again.', daysAgo(1, 13, 42)),
];
const conversation = {
  id: ME,
  userId: ME,
  userName: MY_NAME,
  userEmail: demoUser.email,
  status: 'open',
  lastMessageAt: messages[messages.length - 1].createdAt,
  lastMessagePreview: messages[messages.length - 1].text,
  lastSenderRole: 'support' as string,
  unreadForUser: 2,
  unreadForSupport: 0,
  userLastReadAt: daysAgo(1, 13, 30) as string | null,
  supportLastReadAt: daysAgo(1, 13, 40) as string | null,
  messageCount: messages.length,
  createdAt: daysAgo(1, 13, 22),
};
const uploads = new Map<string, Record<string, unknown>>();
let autoReplied = false;

function push(msg: DemoMessage) {
  messages.push(msg);
  conversation.lastMessageAt = msg.createdAt;
  conversation.lastMessagePreview = msg.text || 'Attachment';
  conversation.lastSenderRole = msg.senderRole;
  conversation.messageCount = messages.length;
}

/** The desk "reads" a new message after a moment and answers the first one of the session. */
function deskReacts() {
  setTimeout(() => {
    conversation.supportLastReadAt = now();
    if (autoReplied) return;
    autoReplied = true;
    setTimeout(() => {
      push(message(newId('m'), 'support', 'Thanks, got it. This is the sample app, so no one is on the other end, but this is where our reply would appear.', now()));
      conversation.unreadForUser += 1;
    }, 2500);
  }, 2000);
}

type UploadedFile = { name: string; type: string; size: number };
/** Files in a multipart body: browser FormData has File entries, React Native keeps `{uri,name,type}` parts. */
function filesIn(body: unknown, field: string): UploadedFile[] {
  const form = body as { getAll?: (name: string) => unknown[]; getParts?: () => { fieldName: string; name?: string; type?: string }[] } | null;
  if (typeof form?.getParts === 'function') {
    return form
      .getParts()
      .filter((part) => part.fieldName === field)
      .map((part) => ({ name: part.name || 'file', type: part.type || 'application/octet-stream', size: 0 }));
  }
  if (typeof form?.getAll === 'function') {
    return form.getAll(field).map((entry) => {
      const file = entry as { name?: string; type?: string; size?: number };
      return { name: file?.name || 'file', type: file?.type || 'application/octet-stream', size: file?.size ?? 0 };
    });
  }
  return [];
}

// ── Referrals ────────────────────────────────────────────────────────────────
const referee = (n: number, name: string, email: string, status: string, days: number) => ({
  refereeUid: `ref_${n}`,
  refereeName: name,
  refereeEmail: email,
  status,
  discountPercent: 20,
  signupAt: daysAgo(days, 10, 15),
  firstPaymentAt: status === 'pending' ? null : daysAgo(days - 1, 12, 0),
  wentLiveAt: status === 'pending' ? null : daysAgo(days - 1, 15, 30),
  discountAppliedAt: status === 'discount_applied' ? daysAgo(days - 3, 9, 0) : null,
  discountSavedCents: status === 'discount_applied' ? 10000 : 0,
});
const referralCode = demoProfile.referralCode || 'AGENT-7K2M9Q';
const referrals = {
  code: referralCode,
  shareUrl: `https://callsflow.io/signup?ref=${referralCode}`,
  shareText: `I take live insurance calls on CallsFlow. Sign up with my link: https://callsflow.io/signup?ref=${referralCode}`,
  stats: { signups: 5, qualified: 3, pending: 2, monthCount: 2 },
  recent: [
    referee(1, 'Al*** P.', 'al***@gmail.com', 'pending', 2),
    referee(2, 'Mo*** K.', 'mo***@outlook.com', 'pending', 6),
    referee(3, 'Te*** W.', 'te***@gmail.com', 'qualified', 19),
    referee(4, 'Sa*** D.', 'sa***@yahoo.com', 'live', 33),
    referee(5, 'Ja*** R.', 'ja***@gmail.com', 'discount_applied', 61),
  ],
  config: { discountPercent: 20, expiryDays: 30, maxReferralsPerMonth: 10 },
};

export const agentExtraHandlers: DemoHandler[] = [
  { path: '/api/leaderboard', handle: ({ query }) => leaderboard(query.period || 'month') },

  {
    method: 'PATCH',
    path: /^\/api\/users\/me\/scripts\/([^/]+)$/,
    handle: ({ params, body }) => {
      const scriptId = decodeURIComponent(params[0]);
      demoProfile.scriptValues = { ...(demoProfile.scriptValues ?? {}), [scriptId]: { ...(body ?? {}) } };
      return { scriptValues: demoProfile.scriptValues[scriptId] };
    },
  },
  { path: '/api/users/me/custom-scripts', handle: () => ({ scripts: customScripts }) },
  {
    method: 'POST',
    path: '/api/users/me/custom-scripts',
    handle: ({ body }) => {
      const script = { id: newId('cs'), title: String(body?.title ?? '').trim() || 'Untitled script', text: String(body?.text ?? ''), updatedAt: now() };
      customScripts.unshift(script);
      return script;
    },
  },
  {
    method: 'PUT',
    path: /^\/api\/users\/me\/custom-scripts\/([^/]+)$/,
    handle: ({ params, body }) => {
      const script = customScripts.find((s) => s.id === decodeURIComponent(params[0]));
      if (!script) throw new Error('Script not found');
      if (typeof body?.title === 'string') script.title = body.title;
      if (typeof body?.text === 'string') script.text = body.text;
      script.updatedAt = now();
      return { success: true };
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/users\/me\/custom-scripts\/([^/]+)$/,
    handle: ({ params }) => {
      const index = customScripts.findIndex((s) => s.id === decodeURIComponent(params[0]));
      if (index >= 0) customScripts.splice(index, 1);
      return { success: true };
    },
  },

  { path: '/api/users/me/notes', handle: () => ({ notes: [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) }) },
  {
    method: 'POST',
    path: '/api/users/me/notes',
    handle: () => {
      const created = { id: newId('n'), title: 'New Note', text: '', textHtml: '', updatedAt: now() };
      notes.unshift(created);
      return created;
    },
  },
  {
    method: 'PUT',
    path: /^\/api\/users\/me\/notes\/([^/]+)$/,
    handle: ({ params, body }) => {
      const id = decodeURIComponent(params[0]);
      let target = notes.find((n) => n.id === id);
      // The server saves with merge, so a missing id is created.
      if (!target) {
        target = { id, title: 'New Note', text: '', textHtml: '', updatedAt: now() };
        notes.unshift(target);
      }
      if (typeof body?.title === 'string') target.title = body.title.slice(0, 100);
      if (typeof body?.text === 'string') target.text = body.text;
      if (typeof body?.textHtml === 'string') target.textHtml = body.textHtml;
      target.updatedAt = now();
      return { success: true };
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/users\/me\/notes\/([^/]+)$/,
    handle: ({ params }) => {
      const index = notes.findIndex((n) => n.id === decodeURIComponent(params[0]));
      if (index >= 0) notes.splice(index, 1);
      return { success: true };
    },
  },

  {
    path: '/api/users/me/ai-training/summary',
    handle: ({ query }) => {
      const rows = cardsIn(query).sort((a, b) => a.date.localeCompare(b.date));
      const half = Math.floor(rows.length / 2);
      const first = avgOf(rows.slice(0, half));
      const second = avgOf(rows.slice(half));
      return {
        summary: {
          avgScore: rows.length ? avgOf(rows) : null,
          reviewedCalls: rows.length,
          improvementPct: half > 0 && first > 0 ? Math.round(((second - first) / first) * 100) : 0,
          pendingDrills: drills.filter((d) => d.status === 'new' || d.status === 'in-progress').length,
        },
        range: { from: query.from ?? null, to: query.to ?? null },
      };
    },
  },
  {
    path: '/api/users/me/ai-training/trend',
    handle: ({ query }) => {
      const days = new Map<string, number[]>();
      for (const row of cardsIn(query)) days.set(row.date.slice(0, 10), [...(days.get(row.date.slice(0, 10)) ?? []), row.score]);
      const points = [...days.entries()].map(([day, list]) => ({ day, score: Math.round(list.reduce((a, b) => a + b, 0) / list.length) })).sort((a, b) => a.day.localeCompare(b.day));
      return { points };
    },
  },
  { path: '/api/users/me/ai-training/scorecards', handle: ({ query }) => ({ rows: cardsIn(query).sort((a, b) => b.date.localeCompare(a.date)) }) },
  { path: '/api/users/me/ai-training/drills', handle: () => ({ rows: drills }) },
  {
    method: 'POST',
    path: /^\/api\/users\/me\/ai-training\/drills\/([^/]+)\/status$/,
    handle: ({ params, body }) => {
      const drill = drills.find((d) => d.id === decodeURIComponent(params[0]));
      if (!drill) throw new Error('Drill not found');
      drill.status = String(body?.status ?? 'new');
      return { row: drill };
    },
  },

  { path: '/api/support/conversations/me', handle: () => ({ conversation, messages: messages.slice(-40), nextCursor: null }) },
  { path: /^\/api\/support\/conversations\/([^/]+)\/messages$/, handle: () => ({ conversation, messages: [], nextCursor: null, readChanged: false }) },
  {
    method: 'POST',
    path: /^\/api\/support\/conversations\/([^/]+)\/messages$/,
    handle: ({ body }) => {
      const attachments = Array.isArray(body?.attachments) ? body.attachments.map((a: { id: string }) => uploads.get(a.id)).filter(Boolean) : [];
      const sent = message(newId('m'), 'user', String(body?.text ?? '').slice(0, 4000), now(), attachments);
      push(sent);
      conversation.unreadForSupport += 1;
      deskReacts();
      return { conversation, message: sent };
    },
  },
  {
    method: 'POST',
    path: /^\/api\/support\/conversations\/([^/]+)\/read$/,
    handle: () => {
      const changed = conversation.unreadForUser > 0;
      conversation.unreadForUser = 0;
      conversation.userLastReadAt = now();
      return { conversation, changed };
    },
  },
  {
    method: 'POST',
    path: /^\/api\/support\/conversations\/([^/]+)\/media$/,
    handle: ({ body }) => {
      const [file] = filesIn(body, 'file');
      const id = newId('media');
      const mimeType = file?.type || 'application/octet-stream';
      // No file storage in the sample app: the chat shows the copy that is still on the device.
      const media = { id, name: file?.name || 'file', mimeType, size: file?.size ?? 0, kind: mimeType.startsWith('image/') ? 'image' : mimeType.startsWith('audio/') ? 'audio' : 'file', durationMs: null, url: '', thumbUrl: null, hasThumb: false };
      uploads.set(id, media);
      return { media };
    },
  },
  { method: 'POST', path: '/api/support/email', handle: () => ({ ok: true, ticketId: `CF-${Math.floor(10000 + Math.random() * 89999)}` }) },

  { path: '/api/referrals/me', handle: () => referrals },

  { method: 'POST', path: '/api/auth/revoke', handle: () => ({ success: true }) },
  { method: 'POST', path: '/api/users/me/password-changed-email', handle: () => ({ ok: true }) },
];
