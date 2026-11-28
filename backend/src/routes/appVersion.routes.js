import { Router } from 'express';
import { z } from 'zod';
import * as appVersion from '../controllers/appVersion.controller.js';
import { validateQuery } from '../middlewares/validate.middleware.js';

const checkQuerySchema = z.object({
  platform: z.enum(['android']).default('android'),
  versionCode: z.coerce.number().int().min(0).max(2147483647).optional(),
  versionName: z.string().trim().max(40).optional(),
});

const router = Router();

router.get('/', validateQuery(checkQuerySchema), appVersion.check);

export default router;
