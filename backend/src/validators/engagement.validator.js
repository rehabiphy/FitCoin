import { z } from 'zod';
import { ACTIVITY_IDS, SESSION_IDS } from '../config/activities.js';

export const activityIdParam = z.enum(ACTIVITY_IDS, { error: 'Unknown activity' });
export const sessionActivityParam = z.enum(SESSION_IDS, { error: 'This activity has no sessions' });

export const sleepLogSchema = z.object({
  hours: z.number({ error: 'Hours are required' }).min(0.5, { error: 'Log at least 30 minutes' }).max(14, { error: 'Up to 14 hours' }),
});

export const habitSelectionSchema = z.object({
  habits: z
    .array(activityIdParam, { error: 'Pick your habits' })
    .min(1, { error: 'Pick at least one habit' })
    .max(ACTIVITY_IDS.length),
});

export const finishSessionSchema = z.object({
  // Distance in km for cycling, or minutes actually spent (≤ timed) for others
  value: z.number().min(0).max(1000).optional(),
  // GPS rides only: the route as an encoded polyline (to check the distance) and the time ridden
  path: z.string().max(9000).optional(),
  durationSeconds: z.number().int().min(0).optional(),
});

export const leaderboardQuerySchema = z.object({
  period: z.enum(['weekly', 'monthly', 'all']).default('weekly'),
  limit: z.coerce.number().int().min(3).max(100).default(50),
});

export const challengesQuerySchema = z.object({
  filter: z.enum(['all', 'daily', 'weekly', 'event', 'joined']).default('all'),
});

export const marketQuerySchema = z.object({
  category: z.string().trim().max(40).optional(),
  q: z.string().trim().max(60).optional(),
});

export const idParam = z.string().trim().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/, { error: 'Invalid id' });

const fcmToken = z.string({ error: 'Push token is required' }).trim().min(20).max(4096);

export const registerDeviceSchema = z.object({
  token: fcmToken,
  platform: z.enum(['android', 'ios', 'web']).default('android'),
  appVersion: z.string().trim().max(32).optional(),
});

export const removeDeviceSchema = z.object({ token: fcmToken });

export const notificationPrefsSchema = z
  .object({
    reminders: z.boolean().optional(),
    tips: z.boolean().optional(),
    rewards: z.boolean().optional(),
  })
  .refine(p => Object.keys(p).length > 0, { error: 'Nothing to update' });

// Referral codes look like AISH2104 (older ones AXYIO-AISHA21A); links and typing may use lower case
export const referralCodeParam = z.string().trim().min(3).max(32).regex(/^[A-Za-z0-9-]+$/, { error: 'Invite code not found' });

export const applyReferralSchema = z.object({
  code: z
    .string({ error: 'Enter a referral code' })
    .trim()
    .min(3, { error: 'Enter a referral code' })
    .max(32, { error: 'That code is too long' })
    .regex(/^[A-Za-z0-9-]+$/, { error: 'Codes only contain letters, numbers and dashes' })
    .transform(v => v.toUpperCase()),
});
