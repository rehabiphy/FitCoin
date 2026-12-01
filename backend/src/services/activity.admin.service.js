import mongoose from 'mongoose';
import User from '../models/User.js';

const trusted = mongoose.trusted;
const DAY = 86400000;
const escapeRegex = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A member who hasn't opened the app for this many days is inactive. */
export const INACTIVE_AFTER_DAYS = 7;

const daysAgo = (now, days) => new Date(now.getTime() - days * DAY);
const premiumNow = now => ({ premiumUntil: trusted({ $gt: now }) });
// sanitizeFilter looks inside $or / $and lists, so every operator object needs its own trusted()
const freeNow = now => ({
  $or: trusted([{ premiumUntil: trusted({ $exists: false }) }, { premiumUntil: null }, { premiumUntil: trusted({ $lte: now }) }]),
});
// lastSeenAt is backfilled on start, so a missing value only means "never seen"
const seenSince = since => ({ lastSeenAt: trusted({ $gte: since }) });
const notSeenSince = since => ({
  $or: trusted([{ lastSeenAt: trusted({ $lt: since }) }, { lastSeenAt: trusted({ $exists: false }) }, { lastSeenAt: null }]),
});

/** Headline numbers for the Activity page. Not affected by the list filters. */
export async function activitySummary() {
  const now = new Date();
  const cutoff = daysAgo(now, INACTIVE_AFTER_DAYS);
  const count = filter => User.countDocuments(filter);
  const [total, active, active24h, inactive30, new24h, new7d, new30d, activePremium, premium] = await Promise.all([
    count({}),
    count(seenSince(cutoff)),
    count(seenSince(daysAgo(now, 1))),
    count(notSeenSince(daysAgo(now, 30))),
    count({ createdAt: trusted({ $gte: daysAgo(now, 1) }) }),
    count({ createdAt: trusted({ $gte: daysAgo(now, 7) }) }),
    count({ createdAt: trusted({ $gte: daysAgo(now, 30) }) }),
    count({ $and: trusted([seenSince(cutoff), premiumNow(now)]) }),
    count(premiumNow(now)),
  ]);
  return {
    inactiveAfterDays: INACTIVE_AFTER_DAYS,
    total,
    active,
    inactive: total - active,
    active24h,
    inactive30d: inactive30,
    newUsers: { last24h: new24h, last7d: new7d, last30d: new30d },
    premium: { total: premium, active: activePremium, inactive: premium - activePremium },
  };
}

export const MEMBER_FIELDS = 'name email phone role premiumUntil currentStreak referredBy createdAt lastLoginAt lastSeenAt';

export const MEMBER_SORTS = {
  lastSeenDesc: { lastSeenAt: -1, _id: -1 },
  lastSeenAsc: { lastSeenAt: 1, _id: 1 },
  joinedDesc: { createdAt: -1, _id: -1 },
  joinedAsc: { createdAt: 1, _id: 1 },
  streakDesc: { currentStreak: -1, lastSeenAt: -1 },
};

export function memberRow(u, now) {
  const seen = u.lastSeenAt ? new Date(u.lastSeenAt) : null;
  const daysAway = seen ? Math.floor((now - seen) / DAY) : null;
  return {
    id: u._id.toString(),
    name: u.name,
    email: u.email,
    phone: u.phone || null,
    role: u.role,
    isPremium: !!u.premiumUntil && u.premiumUntil > now,
    currentStreak: u.currentStreak || 0,
    referred: !!u.referredBy,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt || null,
    lastSeenAt: seen,
    daysAway,
    active: daysAway !== null && now - seen < INACTIVE_AFTER_DAYS * DAY,
  };
}

/**
 * Member filters shared by the Activity and Give coins pages, as a list of conditions to $and.
 * status: all | active | inactive (inactive = not seen for `inactiveDays`, at least INACTIVE_AFTER_DAYS)
 * plan: all | premium | free; joinedFrom / joinedTo: sign-up window; q: name, email, phone or referral code
 */
export function memberConditions({ q, status, inactiveDays, plan, joinedFrom, joinedTo }, now) {
  const and = [];
  if (q) {
    const re = new RegExp(escapeRegex(q), 'i');
    and.push({ $or: trusted([{ name: re }, { email: re }, { phone: re }, { referralCode: re }]) });
  }
  if (status === 'active') {
    and.push(seenSince(daysAgo(now, INACTIVE_AFTER_DAYS)));
  } else if (status === 'inactive') {
    and.push(notSeenSince(daysAgo(now, Math.max(inactiveDays, INACTIVE_AFTER_DAYS))));
  }
  if (plan === 'premium') {
    and.push(premiumNow(now));
  } else if (plan === 'free') {
    and.push(freeNow(now));
  }
  if (joinedFrom || joinedTo) {
    and.push({ createdAt: trusted({ ...(joinedFrom ? { $gte: joinedFrom } : {}), ...(joinedTo ? { $lte: joinedTo } : {}) }) });
  }
  return and;
}

/** Members list for the Activity page. */
export async function listActivity({ sort, page, limit, ...filters }) {
  const now = new Date();
  const and = memberConditions(filters, now);
  const filter = and.length ? { $and: trusted(and) } : {};
  const [items, total] = await Promise.all([
    User.find(filter)
      .sort(MEMBER_SORTS[sort])
      .skip((page - 1) * limit)
      .limit(limit)
      .select(MEMBER_FIELDS)
      .lean(),
    User.countDocuments(filter),
  ]);
  return { items: items.map(u => memberRow(u, now)), page, limit, total, hasMore: page * limit < total };
}

export const ACTIVITY_SORTS = Object.keys(MEMBER_SORTS);
