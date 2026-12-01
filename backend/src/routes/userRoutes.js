const express = require('express');
const { verifyFirebaseToken } = require('../middleware/auth');
const { getDashboardSummary } = require('../controllers/dashboardSummaryController');
const { aiTrainingReadLimiter, aiTrainingWriteLimiter, passwordResetLimiter } = require('../middleware/security');
const { postPasswordChangedNotice } = require('../controllers/authEmailController');
const {
  getMe,
  getMeBootstrap,
  patchMe,
  postWelcomeEmail,
  patchSettings,
  patchScript,
  postRegenerateApiKey,
  getSlugAvailability,
  getActivity,
  getNotifications,
  patchNotificationRead,
  patchNotificationsReadAll,
  getMaintenance,
  getAiTrainingSummary,
  getAiTrainingTrend,
  getAiTrainingScorecards,
  getAiTrainingDrills,
  postAiTrainingDrillStatus,
  getAiCoachingPlan,
  patchAiCoachingTask,
  getAiCoachingImpact,
  listNotes,
  createNote,
  updateNote,
  deleteNote,
  listCustomScripts,
  createCustomScript,
  uploadCustomScript,
  updateCustomScript,
  deleteCustomScript,
  getAvailableCampaigns,
  acceptTerms,
  patchMyCallLogDisposition,
} = require('../controllers/userController');
const multer = require('multer');
const os = require('os');

const upload = multer({ dest: os.tmpdir() });

const router = express.Router();

router.use(verifyFirebaseToken);

router.get('/me/campaigns', getAvailableCampaigns);
router.get('/me', getMe);
router.get('/me/bootstrap', getMeBootstrap);
router.get('/me/dashboard-summary', getDashboardSummary);
router.patch('/me', patchMe);
router.post('/me/welcome-email', postWelcomeEmail);
router.post('/me/password-changed-email', passwordResetLimiter, postPasswordChangedNotice);
router.get('/me/slug-availability', getSlugAvailability);
router.get('/me/activity', getActivity);
router.patch('/me/call-logs/:callLogId/disposition', patchMyCallLogDisposition);
router.get('/me/notifications', getNotifications);
router.patch('/me/notifications/read-all', patchNotificationsReadAll);
router.patch('/me/notifications/:id/read', patchNotificationRead);
router.get('/me/maintenance', getMaintenance);
router.get('/me/ai-training/summary', aiTrainingReadLimiter, getAiTrainingSummary);
router.get('/me/ai-training/trend', aiTrainingReadLimiter, getAiTrainingTrend);
router.get('/me/ai-training/scorecards', aiTrainingReadLimiter, getAiTrainingScorecards);
router.get('/me/ai-training/drills', aiTrainingReadLimiter, getAiTrainingDrills);
router.post('/me/ai-training/drills/:drillId/status', aiTrainingWriteLimiter, postAiTrainingDrillStatus);
router.get('/me/ai-training/coaching-plan', aiTrainingReadLimiter, getAiCoachingPlan);
router.patch('/me/ai-training/coaching-plan/tasks/:taskId', aiTrainingWriteLimiter, patchAiCoachingTask);
router.get('/me/ai-training/coaching-plan/impact', aiTrainingReadLimiter, getAiCoachingImpact);
router.patch('/me/settings', patchSettings);
router.patch('/me/scripts/:scriptId', patchScript);
router.get('/me/notes', listNotes);
router.post('/me/notes', createNote);
router.put('/me/notes/:noteId', updateNote);
router.delete('/me/notes/:noteId', deleteNote);
router.post('/me/api-key/regenerate', postRegenerateApiKey);

router.get('/me/custom-scripts', listCustomScripts);
router.post('/me/custom-scripts', createCustomScript);
router.post('/me/custom-scripts/upload', upload.single('file'), uploadCustomScript);
router.put('/me/custom-scripts/:scriptId', updateCustomScript);
router.delete('/me/custom-scripts/:scriptId', deleteCustomScript);

router.post('/accept-terms', acceptTerms);

module.exports = router;
