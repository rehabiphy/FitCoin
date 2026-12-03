import express, { Router } from 'express';
import * as banner from '../controllers/banner.controller.js';
import * as admin from '../controllers/admin.controller.js';
import { requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { validate, validateQuery } from '../middlewares/validate.middleware.js';
import { validateParam } from '../middlewares/params.middleware.js';
import { idParam } from '../validators/engagement.validator.js';
import {
  announcementSchema,
  appVersionSchema,
  challengeSchema,
  challengeStatusSchema,
  objectIdParam,
  grantPremiumSchema,
  halvingSettingsSchema,
  halvingStepSchema,
  rewardConfigSchema,
  usersQuerySchema,
  activityQuerySchema,
  coinGrantSchema,
  grantIdParam,
  grantsQuerySchema,
  recipientsQuerySchema,
  coinSummaryQuerySchema,
  coinCreditsQuerySchema,
} from '../validators/admin.validator.js';

const router = Router();

router.use(requireAuth, requireRole('admin'));

router.get('/overview', admin.overview);
router.get('/config', admin.getConfig);
router.put('/config', validate(rewardConfigSchema), admin.updateConfig);
router.get('/halving', admin.getHalving);
router.put('/halving', validate(halvingSettingsSchema), admin.updateHalving);
router.post('/halving/halve', validate(halvingStepSchema), admin.halveNow);
router.post('/halving/undo', validate(halvingStepSchema), admin.undoHalve);
router.get('/activity/summary', admin.activityStats);
router.get('/activity', validateQuery(activityQuerySchema), admin.activityList);
// Give coins
router.get('/coins/recipients', validateQuery(recipientsQuerySchema), admin.coinRecipients);
router.get('/coins/grants', validateQuery(grantsQuerySchema), admin.coinGrants);
router.post('/coins/grants', validate(coinGrantSchema), admin.giveCoins);
router.post('/coins/grants/:id/resume', validateParam('id', grantIdParam), admin.resumeCoins);
router.get('/coins/grants/:id/recipients', validateParam('id', grantIdParam), validateQuery(grantsQuerySchema), admin.coinGrantMembers);
// Coins issued: every credit in the ledger, by source (admin gifts included)
router.get('/coins/summary', validateQuery(coinSummaryQuerySchema), admin.coinsSummary);
router.get('/coins/credits', validateQuery(coinCreditsQuerySchema), admin.coinCredits);
router.get('/users', validateQuery(usersQuerySchema), admin.users);
router.post('/users/:id/premium', validateParam('id', idParam), validate(grantPremiumSchema), admin.grant);
router.delete('/users/:id/premium', validateParam('id', idParam), admin.revoke);
router.get('/challenges', admin.challenges);
router.post('/challenges', validate(challengeSchema), admin.createChallenge);
router.put('/challenges/:id', validateParam('id', objectIdParam), validate(challengeSchema), admin.updateChallenge);
router.patch('/challenges/:id/status', validateParam('id', objectIdParam), validate(challengeStatusSchema), admin.setChallengeStatus);
router.get('/notifications', admin.notificationsInfo);
router.post('/notifications', validate(announcementSchema), admin.sendAnnouncement);
router.get('/app-version', admin.getAppVersion);
router.put('/app-version', validate(appVersionSchema), admin.updateAppVersion);
// Home-screen banners ("App banners")
const imageBody = express.raw({ type: ['image/webp', 'image/jpeg', 'image/png'], limit: '3mb' });
router.get('/banners', banner.adminList);
router.post('/banners', banner.adminCreate);
router.post('/banners/upload-image', imageBody, banner.adminUploadImage);
router.put('/banners/order', banner.adminReorder);
router.put('/banners/:id', banner.adminUpdate);
router.put('/banners/:id/active', banner.adminSetActive);
router.delete('/banners/:id', banner.adminRemove);

export default router;
