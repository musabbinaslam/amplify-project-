import { apiFetch, apiFetchBlob } from './apiClient';

export function getAdminOverviewLite() {
  return apiFetch('/api/admin/overview-lite', { method: 'GET' });
}

export function listAdminUsersLite() {
  return apiFetch('/api/admin/users/all-lite', { method: 'GET' });
}

export function getAdminAnalyticsBundle({ from, to, tz } = {}) {
  const qs = new URLSearchParams();
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  if (tz) qs.set('tz', tz);
  else { try { const defaultTz = Intl.DateTimeFormat().resolvedOptions().timeZone; if (defaultTz) qs.set('tz', defaultTz); } catch { /* noop */ } }
  return apiFetch(`/api/admin/analytics-bundle${qs.toString() ? `?${qs.toString()}` : ''}`, { method: 'GET' });
}

export function getAdminSignupAnalytics({ from, to, tz } = {}) {
  const qs = new URLSearchParams();
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  if (tz) qs.set('tz', tz);
  else { try { const defaultTz = Intl.DateTimeFormat().resolvedOptions().timeZone; if (defaultTz) qs.set('tz', defaultTz); } catch { /* noop */ } }
  return apiFetch(`/api/admin/signup-analytics${qs.toString() ? `?${qs.toString()}` : ''}`, { method: 'GET' });
}

export function listAdminAgentsDirectory({ from, to } = {}) {
  const qs = new URLSearchParams();
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  return apiFetch(`/api/admin/agents${qs.toString() ? `?${qs.toString()}` : ''}`, { method: 'GET' });
}

export function getAdminAnalyticsDrilldown({ type, id, from, to, tz } = {}) {
  const qs = new URLSearchParams();
  if (type) qs.set('type', type);
  if (id) qs.set('id', id);
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  if (tz) qs.set('tz', tz);
  else { try { const defaultTz = Intl.DateTimeFormat().resolvedOptions().timeZone; if (defaultTz) qs.set('tz', defaultTz); } catch { /* noop */ } }
  return apiFetch(`/api/admin/analytics-drilldown${qs.toString() ? `?${qs.toString()}` : ''}`, { method: 'GET' });
}

export async function updateAdminCallLogDisposition(uid, callLogId, disposition) {
  return apiFetch(`/api/admin/users/${uid}/call-logs/${callLogId}/disposition`, {
    method: 'PATCH',
    body: { disposition },
  });
}

export function getAdminLiveCalls() {
  return apiFetch('/api/admin/live-calls', { method: 'GET' });
}

export function getAdminCallTrace(q) {
  const qs = new URLSearchParams();
  if (q) qs.set('q', String(q).trim());
  return apiFetch(`/api/admin/call-trace?${qs.toString()}`, { method: 'GET' });
}

export function getAdminAiCoachingOverview(params = {}) {
  const qs = new URLSearchParams();
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  return apiFetch(`/api/admin/ai-training/coaching-overview${qs.toString() ? `?${qs.toString()}` : ''}`, { method: 'GET' });
}

export function getAdminAiAgentPlans(params = {}) {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  if (params.risk) qs.set('risk', params.risk);
  if (params.search) qs.set('search', params.search);
  return apiFetch(`/api/admin/ai-training/agent-plans${qs.toString() ? `?${qs.toString()}` : ''}`, { method: 'GET' });
}

export function listAdminDids() {
  return apiFetch('/api/admin/dids', { method: 'GET' });
}

export function createAdminDid(body) {
  return apiFetch('/api/admin/dids', { method: 'POST', body });
}

export function patchAdminDid(id, body) {
  return apiFetch(`/api/admin/dids/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

export function deleteAdminDid(id) {
  return apiFetch(`/api/admin/dids/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function postAdminBroadcastNotification(body) {
  return apiFetch('/api/admin/notifications/broadcast', { method: 'POST', body });
}

export function postAdminTargetedNotification(body) {
  return apiFetch('/api/admin/notifications/targeted', { method: 'POST', body });
}

export function listAdminBroadcasts({ limit = 50, cursor } = {}) {
  const qs = new URLSearchParams();
  if (limit) qs.set('limit', String(limit));
  if (cursor) qs.set('cursor', cursor);
  return apiFetch(`/api/admin/notifications/broadcasts${qs.toString() ? `?${qs.toString()}` : ''}`, { method: 'GET' });
}

export function patchAdminBroadcast(id, body) {
  return apiFetch(`/api/admin/notifications/broadcasts/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

export function deleteAdminBroadcast(id) {
  return apiFetch(`/api/admin/notifications/broadcasts/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function getAdminMaintenanceState() {
  return apiFetch('/api/admin/maintenance', { method: 'GET' });
}

export function patchAdminMaintenanceState(body) {
  return apiFetch('/api/admin/maintenance', { method: 'PATCH', body });
}

export function getAdminCampaignControls() {
  return apiFetch('/api/admin/campaign-controls', { method: 'GET' });
}

export function patchAdminCampaignControl(campaignId, body) {
  return apiFetch(`/api/admin/campaign-controls/${encodeURIComponent(campaignId)}`, { method: 'PATCH', body });
}

export function forceRemoveAgent(agentId) {
  return apiFetch(`/api/admin/agents/${encodeURIComponent(agentId)}/force-remove`, { method: 'POST' });
}

export function listAdminUsers() {
  return apiFetch('/api/admin/users', { method: 'GET' });
}

export function patchManagerSettings(uid, { role, managedAgents, teamName }) {
  const body = { role, managedAgents };
  if (teamName !== undefined) body.teamName = teamName;
  return apiFetch(`/api/admin/users/${encodeURIComponent(uid)}/manager-settings`, {
    method: 'PATCH',
    body,
  });
}

export function patchSupportRole(uid, role) {
  return apiFetch(`/api/admin/users/${encodeURIComponent(uid)}/support-role`, {
    method: 'PATCH',
    body: { role },
  });
}

export function listAdminManagers(params = {}) {
  const qs = new URLSearchParams();
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch(`/api/admin/managers${suffix}`, { method: 'GET' });
}

export function getAdminManager(uid, params = {}) {
  const qs = new URLSearchParams();
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch(`/api/admin/managers/${encodeURIComponent(uid)}${suffix}`, { method: 'GET' });
}

export function flagAdminAgent(agentId, reason) {
  return apiFetch(`/api/admin/agents/${encodeURIComponent(agentId)}/flag`, { method: 'POST', body: JSON.stringify({ reason }) });
}

export function resumeAdminAgent(agentId) {
  return apiFetch(`/api/admin/agents/${encodeURIComponent(agentId)}/resume`, { method: 'POST' });
}

export function patchAdminAgentPause(agentId, paused) {
  return apiFetch(`/api/admin/agents/${encodeURIComponent(agentId)}/pause`, {
    method: 'PATCH',
    body: { paused },
  });
}

export function listAdminCallContests(status = 'pending', limit = 50) {
  const qs = new URLSearchParams();
  if (status) qs.set('status', status);
  if (limit) qs.set('limit', String(limit));
  return apiFetch(`/api/admin/call-contests?${qs.toString()}`, { method: 'GET' });
}

export function approveAdminCallContest(contestId, reason) {
  return apiFetch(`/api/admin/call-contests/${encodeURIComponent(contestId)}/approve`, {
    method: 'POST',
    body: { reason },
  });
}

export function denyAdminCallContest(contestId, adminNote) {
  return apiFetch(`/api/admin/call-contests/${encodeURIComponent(contestId)}/deny`, {
    method: 'POST',
    body: { adminNote },
  });
}

export function refundAdminCall({ agentId, callLogId, reason }) {
  return apiFetch('/api/admin/call-logs/refund', {
    method: 'POST',
    body: { agentId, callLogId, reason },
  });
}

export function upsertAdminCampaign({ id, label, buffer, price, allowRefunds, isRaw, acaTransferEnabled }) {
  return apiFetch('/api/admin/campaigns', {
    method: 'POST',
    body: { id, label, buffer, price, allowRefunds, isRaw, acaTransferEnabled },
  });
}

export function deleteAdminCampaign(campaignId) {
  return apiFetch(`/api/admin/campaigns/${encodeURIComponent(campaignId)}`, {
    method: 'DELETE',
  });
}

export function listAdminQaRules() {
  return apiFetch('/api/admin/qa-rules', { method: 'GET' });
}

export function createAdminQaRule(payload) {
  return apiFetch('/api/admin/qa-rules', { method: 'POST', body: payload });
}

export function updateAdminQaRule(ruleId, payload) {
  return apiFetch(`/api/admin/qa-rules/${encodeURIComponent(ruleId)}`, { method: 'PATCH', body: payload });
}

export function deleteAdminQaRule(ruleId) {
  return apiFetch(`/api/admin/qa-rules/${encodeURIComponent(ruleId)}`, { method: 'DELETE' });
}

export function listAdminQaReviews(status = 'pending_review', limit = 20, page = 1) {
  const qs = new URLSearchParams();
  if (status) qs.set('status', status);
  if (limit) qs.set('limit', String(limit));
  if (page) qs.set('page', String(page));
  return apiFetch(`/api/admin/qa-reviews?${qs.toString()}`, { method: 'GET' });
}

export function countAdminQaReviewsPending() {
  return apiFetch('/api/admin/qa-reviews/pending-count', { method: 'GET' });
}

export function getAdminQaPipelineStatus() {
  return apiFetch('/api/admin/qa-reviews/status', { method: 'GET' });
}

export function setAdminAiFlagsEnabled(enabled) {
  return apiFetch('/api/admin/qa-reviews/enabled', {
    method: 'PATCH',
    body: { enabled: Boolean(enabled) },
  });
}

export function backfillAdminQaReviews({
  limit = 1,
  force = false,
  fromClear = false,
  uid = '',
} = {}) {
  return apiFetch('/api/admin/qa-reviews/backfill', {
    method: 'POST',
    body: { limit, force, fromClear, uid },
  });
}

export function reanalyzeAdminQaReview(agentId, callLogId) {
  return apiFetch(`/api/admin/qa-reviews/${encodeURIComponent(agentId)}/${encodeURIComponent(callLogId)}/reanalyze`, {
    method: 'POST',
    body: {},
  });
}

export function reanalyzeAdminQaReviewsBatch(items = []) {
  return apiFetch('/api/admin/qa-reviews/reanalyze-batch', {
    method: 'POST',
    body: { items },
  });
}

export function confirmAdminQaReview(agentId, callLogId, note) {
  return apiFetch(`/api/admin/qa-reviews/${encodeURIComponent(agentId)}/${encodeURIComponent(callLogId)}/confirm`, {
    method: 'POST',
    body: { note },
  });
}

export function dismissAdminQaReview(agentId, callLogId, note) {
  return apiFetch(`/api/admin/qa-reviews/${encodeURIComponent(agentId)}/${encodeURIComponent(callLogId)}/dismiss`, {
    method: 'POST',
    body: { note },
  });
}

export function listSuspiciousAgents() {
  return apiFetch('/api/admin/suspicious-agents', { method: 'GET' });
}

export function dismissSuspiciousAgent(agentId) {
  return apiFetch(`/api/admin/suspicious-agents/${encodeURIComponent(agentId)}/dismiss`, { method: 'POST' });
}

export function forceChargeSuspiciousAgent(agentId, campaignId, callSid) {
  const body = {};
  if (campaignId) body.campaignId = campaignId;
  if (callSid) body.callSid = callSid;
  return apiFetch(`/api/admin/suspicious-agents/${encodeURIComponent(agentId)}/force-charge`, {
    method: 'POST',
    body,
  });
}

export async function downloadAdminExcelReport(params = {}) {
  const { blob, filename } = await apiFetchBlob('/api/admin/export/excel', {
    method: 'POST',
    body: params,
  });
  const fallbackName = `CallsFlow_Export_${params.reportType || 'all'}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  const resolvedName = filename || fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = resolvedName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return { filename: resolvedName };
}

export function getMedicareRetargetStats() {
  return apiFetch('/api/admin/medicare-retarget/stats', { method: 'GET' });
}

export function discoverMedicareRetargetUsers({ dryRun = false } = {}) {
  const qs = dryRun ? '?dryRun=1' : '';
  return apiFetch(`/api/admin/medicare-retarget/discover${qs}`, { method: 'POST' });
}

export function listMedicareRetargetUsers({ status = 'all', page = 1, pageSize = 25 } = {}) {
  const qs = new URLSearchParams();
  if (status && status !== 'all') qs.set('status', status);
  qs.set('page', String(page));
  qs.set('pageSize', String(pageSize));
  return apiFetch(`/api/admin/medicare-retarget/users?${qs.toString()}`, { method: 'GET' });
}

export function runMedicareRetargetTick() {
  return apiFetch('/api/admin/medicare-retarget/run', { method: 'POST' });
}

export function getMedicareCustomAudiences() {
  return apiFetch('/api/admin/medicare-retarget/custom/audiences', { method: 'GET' });
}

export function countMedicareCustomAudience(audience) {
  const qs = new URLSearchParams({ audience });
  return apiFetch(`/api/admin/medicare-retarget/custom/audience-count?${qs.toString()}`, { method: 'GET' });
}

export function previewMedicareCustomEmail(copy) {
  return apiFetch('/api/admin/medicare-retarget/custom/preview', {
    method: 'POST',
    body: { copy },
  });
}

export function sendMedicareCustomTestEmail({ copy, to, name }) {
  return apiFetch('/api/admin/medicare-retarget/custom/test', {
    method: 'POST',
    body: { copy, to, name },
  });
}

export function listMedicareCustomRecipients() {
  return apiFetch('/api/admin/medicare-retarget/custom/recipients', { method: 'GET' });
}

/** Pass `userIds` to send only to hand-picked people; otherwise the whole `audience` group gets it. */
export function sendMedicareCustomBroadcast({ copy, audience, userIds }) {
  return apiFetch('/api/admin/medicare-retarget/custom/send', {
    method: 'POST',
    body: userIds ? { copy, userIds, confirm: true } : { copy, audience, confirm: true },
  });
}

export function listMedicareCustomBroadcasts({ limit = 10 } = {}) {
  return apiFetch(`/api/admin/medicare-retarget/custom/broadcasts?limit=${limit}`, { method: 'GET' });
}

export function cancelMedicareCustomBroadcast(id) {
  return apiFetch(`/api/admin/medicare-retarget/custom/broadcasts/${encodeURIComponent(id)}/cancel`, { method: 'POST' });
}

export async function downloadPingExcelReport(params = {}) {
  const { blob, filename } = await apiFetchBlob('/api/admin/export/pings', {
    method: 'POST',
    body: params,
  });
  const dateStr = new Date().toISOString().slice(0, 10);
  const safeCampaign = params.campaign && params.campaign !== 'all'
    ? params.campaign.replace(/[^a-zA-Z0-9_-]/g, '_')
    : 'All_Campaigns';
  const fallbackName = `CallsFlow_Pings_${safeCampaign}_${dateStr}.xlsx`;
  const resolvedName = filename || fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = resolvedName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return { filename: resolvedName };
}
