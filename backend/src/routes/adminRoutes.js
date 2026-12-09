const express = require('express');
const { verifyFirebaseToken } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/requireAdmin');
const adminController = require('../controllers/adminController');
const qaReviewController = require('../controllers/qaReviewController');
const { getCallTrace } = require('../controllers/callTraceController');

const router = express.Router();

router.use(verifyFirebaseToken);
router.use(requireAdmin);

router.get('/overview-lite', adminController.getOverviewLite);
router.get('/call-trace', getCallTrace);
router.get('/users/all-lite', adminController.listAllUsersLite);
router.get('/analytics-bundle', adminController.getAnalyticsBundle);
router.get('/analytics-drilldown', adminController.getAnalyticsDrilldown);
router.get('/signup-analytics', adminController.getSignupAnalytics);
router.get('/live-calls', adminController.getLiveCalls);
router.get('/agents', adminController.listAgentsDirectory);
router.post('/agents/:agentId/force-remove', adminController.forceRemoveAgent);

// Data & Excel Report Export
router.post('/export/excel', adminController.exportExcelReport);

// Ping & Confirm Log Export (Redis-backed, last 14 days)
router.get('/export/pings', adminController.exportPingExcelReport);
router.post('/export/pings', adminController.exportPingExcelReport);

// Manager role administration — list all users + set role/managedAgents allowlist
router.get('/users', adminController.getAllUsers);
router.get('/managers', adminController.listManagerTeams);
router.get('/managers/:uid', adminController.getManagerTeam);
router.patch('/users/:uid/manager-settings', adminController.patchManagerSettings);
router.patch('/users/:uid/support-role', adminController.patchSupportRole);

router.post('/agents/:agentId/flag', adminController.flagAgent);
router.post('/agents/:agentId/resume', adminController.resumeAgent);
router.patch('/agents/:agentId/pause', adminController.toggleAgentPause);
router.get('/ai-training/coaching-overview', adminController.getAiCoachingOverview);
router.get('/ai-training/agent-plans', adminController.getAiCoachingAgentPlans);
router.get('/dids', adminController.listDids);
router.post('/dids', adminController.createDid);

router.patch('/users/:uid/call-logs/:callLogId/disposition', adminController.patchAdminCallLogDisposition);

// Settings & Config
router.patch('/dids/:id', adminController.patchDid);
router.delete('/dids/:id', adminController.deleteDid);

router.post('/notifications/broadcast', adminController.postBroadcastNotification);
router.post('/notifications/targeted', adminController.postTargetedNotification);
router.get('/notifications/broadcasts', adminController.getBroadcastNotifications);
router.patch('/notifications/broadcasts/:id', adminController.patchBroadcastNotification);
router.delete('/notifications/broadcasts/:id', adminController.deleteBroadcastNotification);
router.get('/maintenance', adminController.getMaintenance);
router.patch('/maintenance', adminController.patchMaintenance);
router.get('/campaign-controls', adminController.getCampaignControls);
router.patch('/campaign-controls/:campaignId', adminController.patchCampaignControls);
router.post('/campaigns', adminController.upsertCampaign);
router.delete('/campaigns/:campaignId', adminController.deleteCampaign);



router.get('/call-contests', adminController.listCallContests);
router.post('/call-contests/:contestId/approve', adminController.approveCallContest);
router.post('/call-contests/:contestId/deny', adminController.denyCallContest);
router.post('/call-logs/refund', adminController.refundCall);

router.get('/qa-rules', qaReviewController.listQaRules);
router.post('/qa-rules', qaReviewController.createQaRule);
router.patch('/qa-rules/:ruleId', qaReviewController.updateQaRule);
router.delete('/qa-rules/:ruleId', qaReviewController.deleteQaRule);
router.get('/qa-reviews', qaReviewController.listQaReviews);
router.get('/qa-reviews/pending-count', qaReviewController.countPendingQaReviews);
router.get('/qa-reviews/status', qaReviewController.getQaPipelineStatus);
router.patch('/qa-reviews/enabled', qaReviewController.setQaReviewsEnabled);
router.post('/qa-reviews/backfill', qaReviewController.backfillQaAudioReviews);
router.post('/qa-reviews/reanalyze-batch', qaReviewController.reanalyzeQaAudioReviewBatch);
router.post('/qa-reviews/:agentId/:callLogId/reanalyze', qaReviewController.reanalyzeQaAudioReview);
router.post('/qa-reviews/:agentId/:callLogId/confirm', qaReviewController.confirmQaReview);
router.post('/qa-reviews/:agentId/:callLogId/dismiss', qaReviewController.dismissQaReview);

// Agency management
const agencyController = require('../controllers/agencyController');
router.get('/agencies', agencyController.listAgencies);
router.post('/agencies', agencyController.createAgency);
router.get('/agencies/:id', agencyController.getAgency);
router.patch('/agencies/:id', agencyController.updateAgency);
router.delete('/agencies/:id', agencyController.deleteAgency);
router.get('/agencies/:id/members', agencyController.listAgencyMembers);
router.post('/agencies/:id/members', agencyController.assignAgencyMember);
router.patch('/agencies/:id/members/:uid', agencyController.updateAgencyMemberRole);
router.delete('/agencies/:id/members/:uid', agencyController.removeAgencyMember);
router.post('/agencies/:id/lock-campaigns', agencyController.lockCampaignsForAgency);
router.get('/agencies/:id/dids', agencyController.listAgencyDids);
router.post('/agencies/:id/dids', agencyController.assignAgencyDid);
router.get('/agencies/:id/invite', agencyController.getAdminAgencyInvite);
router.post('/agencies/:id/invite/rotate', agencyController.rotateAdminAgencyInvite);
router.post('/agencies/:id/approve', agencyController.approveAgency);
router.post('/agencies/:id/reject', agencyController.rejectAgency);

// Suspicious drop pattern review
const suspiciousController = require('../controllers/suspiciousController');
router.get('/suspicious-agents', suspiciousController.listSuspiciousAgents);
router.post('/suspicious-agents/:agentId/dismiss', suspiciousController.dismissSuspiciousAgent);
router.post('/suspicious-agents/:agentId/force-charge', suspiciousController.forceChargeSuspiciousAgent);

const medicareRetarget = require('../services/medicareRetargetService');
router.get('/medicare-retarget/stats', async (req, res) => {
  try {
    const stats = await medicareRetarget.getMedicareRetargetStats();
    res.json(stats);
  } catch (err) {
    console.error('[Admin] medicare-retarget stats:', err.message);
    res.status(500).json({ error: err.message || 'Failed to load Medicare retarget stats' });
  }
});
router.post('/medicare-retarget/discover', async (req, res) => {
  try {
    const dryRun = req.query.dryRun === '1' || req.query.dryRun === 'true' || req.body?.dryRun === true;
    const out = await medicareRetarget.backfillMedicareUnpaidFlags({ dryRun });
    res.json(out);
  } catch (err) {
    console.error('[Admin] medicare-retarget discover:', err.message);
    res.status(500).json({ error: err.message || 'Failed to discover unpaid Medicare signups' });
  }
});
router.get('/medicare-retarget/users', async (req, res) => {
  try {
    const status = req.query.status && req.query.status !== 'all' ? String(req.query.status) : null;
    const page = Number(req.query.page) || 1;
    const pageSize = Number(req.query.pageSize) || 25;
    const out = await medicareRetarget.listMedicareRetargetUsers({ status, page, pageSize });
    res.json(out);
  } catch (err) {
    console.error('[Admin] medicare-retarget users:', err.message);
    res.status(500).json({ error: err.message || 'Failed to load Medicare retarget users' });
  }
});
router.post('/medicare-retarget/run', async (req, res) => {
  try {
    const summary = await medicareRetarget.runMedicareRetargetTick({
      force: true,
    });
    res.json(summary);
  } catch (err) {
    console.error('[Admin] medicare-retarget run:', err.message);
    res.status(500).json({ error: err.message || 'Failed to run Medicare retarget tick' });
  }
});

const medicareBroadcast = require('../services/medicareRetargetBroadcastService');
function sendBroadcastError(res, label, err) {
  const status = err.status || 500;
  if (status >= 500) console.error(`[Admin] medicare-retarget ${label}:`, err.message);
  res.status(status).json({ error: err.message || 'Request failed', runningId: err.runningId });
}
router.get('/medicare-retarget/custom/audiences', (req, res) => {
  res.json({
    audiences: medicareBroadcast.listAudiences(),
    templates: medicareBroadcast.starterTemplates(),
    limits: medicareBroadcast.LIMITS,
  });
});
router.get('/medicare-retarget/custom/audience-count', async (req, res) => {
  try {
    res.json(await medicareBroadcast.countAudience(String(req.query.audience || 'active')));
  } catch (err) {
    sendBroadcastError(res, 'audience-count', err);
  }
});
router.get('/medicare-retarget/custom/recipients', async (req, res) => {
  try {
    res.json({ items: await medicareBroadcast.listRecipients() });
  } catch (err) {
    sendBroadcastError(res, 'recipients', err);
  }
});
router.post('/medicare-retarget/custom/preview', (req, res) => {
  try {
    res.json(medicareBroadcast.previewCustomEmail(req.body?.copy || {}, { name: req.body?.name || undefined }));
  } catch (err) {
    sendBroadcastError(res, 'preview', err);
  }
});
router.post('/medicare-retarget/custom/test', async (req, res) => {
  try {
    const to = req.body?.to || req.user?.email;
    res.json(await medicareBroadcast.sendCustomTestEmail({ copy: req.body?.copy || {}, to, name: req.body?.name }));
  } catch (err) {
    sendBroadcastError(res, 'test send', err);
  }
});
router.post('/medicare-retarget/custom/send', async (req, res) => {
  try {
    if (req.body?.confirm !== true) {
      return res.status(400).json({ error: 'Send must be confirmed' });
    }
    const broadcast = await medicareBroadcast.startCustomBroadcast({
      copy: req.body?.copy || {},
      audience: String(req.body?.audience || 'active'),
      userIds: Array.isArray(req.body?.userIds) ? req.body.userIds : undefined,
      createdBy: req.user?.email || req.user?.uid || null,
    });
    res.status(202).json(broadcast);
  } catch (err) {
    sendBroadcastError(res, 'send', err);
  }
});
router.get('/medicare-retarget/custom/broadcasts', async (req, res) => {
  try {
    res.json({ items: await medicareBroadcast.listBroadcasts({ limit: req.query.limit }) });
  } catch (err) {
    sendBroadcastError(res, 'broadcasts', err);
  }
});
router.get('/medicare-retarget/custom/broadcasts/:id', async (req, res) => {
  try {
    const out = await medicareBroadcast.getBroadcast(req.params.id);
    if (!out) return res.status(404).json({ error: 'Broadcast not found' });
    res.json(out);
  } catch (err) {
    sendBroadcastError(res, 'broadcast', err);
  }
});
router.post('/medicare-retarget/custom/broadcasts/:id/cancel', async (req, res) => {
  try {
    const out = await medicareBroadcast.cancelBroadcast(req.params.id);
    if (!out) return res.status(404).json({ error: 'Broadcast not found' });
    res.json(out);
  } catch (err) {
    sendBroadcastError(res, 'cancel', err);
  }
});

module.exports = router;

