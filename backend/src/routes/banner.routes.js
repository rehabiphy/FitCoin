import { Router } from 'express';
import * as banner from '../controllers/banner.controller.js';

// Public: the app shows banners before and after sign-in, and images load without a token
const router = Router();

router.get('/', banner.list);
router.get('/media/:id', banner.media);

export default router;
