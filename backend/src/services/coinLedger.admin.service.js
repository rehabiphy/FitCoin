import mongoose from 'mongoose';
import CoinGrant from '../models/CoinGrant.js';
import Transaction from '../models/Transaction.js';
import User from '../models/User.js';
import { BALANCE_SUM } from './wallet.service.js';

const trusted = mongoose.trusted;
const round2 = n => Math.round(n * 100) / 100;
const escapeRegex = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Where coins come from, for the admin "Coins issued" page. Every coin is a ledger row
 * (Transaction); admin gifts are the rows with meta.grant (see coinGrant.service.js).
 */
export const COIN_SOURCES = {
  steps: { label: 'Steps', match: { category: 'steps' } },
  habits: { label: 'Other habits', match: { category: 'activity' } },
  streak: { label: 'Streak bonuses', match: { category: 'streak' } },
  challenge: { label: 'Challenges', match: { category: 'challenge' } },
  referral: { label: 'Referrals', match: { category: 'referral' } },
  admin: { label: 'Admin gifts', match: { 'meta.grant': { $exists: true } } },
  other: { label: 'Other', match: { category: { $in: ['system', 'marketplace'] }, 'meta.grant': { $exists: false } } },
};
export const COIN_SOURCE_IDS = Object.keys(COIN_SOURCES);

// The same mapping as COIN_SOURCES, as an aggregation expression
const SOURCE_EXPR = {
  $switch: {
    branches: [
      { case: { $ne: [{ $ifNull: ['$meta.grant', null] }, null] }, then: 'admin' },
      { case: { $eq: ['$category', 'steps'] }, then: 'steps' },
      { case: { $eq: ['$category', 'activity'] }, then: 'habits' },
      { case: { $eq: ['$category', 'streak'] }, then: 'streak' },
      { case: { $eq: ['$category', 'challenge'] }, then: 'challenge' },
      { case: { $eq: ['$category', 'referral'] }, then: 'referral' },
    ],
    default: 'other',
  },
};

// Coins issued = completed credits. A debit (redemption, fee) is never "issued".
const ISSUED = { amount: { $gt: 0 }, status: 'completed' };

const period = ({ from, to }) => (from || to ? { createdAt: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } } : {});

/** For find(): the global sanitizeFilter only lets through operator objects marked trusted. */
function trustAll(value) {
  if (Array.isArray(value)) {
    return value.map(trustAll);
  }
  if (value && typeof value === 'object' && !(value instanceof Date) && !(value instanceof mongoose.Types.ObjectId)) {
    const out = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, trustAll(v)]));
    return Object.keys(out).some(k => k.startsWith('$')) ? trusted(out) : out;
  }
  return value;
}

/**
 * Totals for the page: coins issued in the period by source (admin gifts included),
 * coins held in wallets right now, and what each admin gave.
 */
export async function coinSummary({ from, to }) {
  const inPeriod = period({ from, to });
  const [bySource, [wallets], admins] = await Promise.all([
    Transaction.aggregate([
      { $match: { ...ISSUED, ...inPeriod } },
      { $group: { _id: SOURCE_EXPR, coins: { $sum: '$amount' }, credits: { $sum: 1 }, users: { $addToSet: '$user' } } },
      { $project: { coins: 1, credits: 1, members: { $size: '$users' } } },
    ]),
    // Right now, whatever the period: the sum of every member's balance
    Transaction.aggregate([
      { $group: { _id: '$user', b: { $sum: BALANCE_SUM } } },
      { $group: { _id: null, coins: { $sum: '$b' }, holders: { $sum: { $cond: [{ $gt: ['$b', 0] }, 1, 0] } } } },
    ]),
    CoinGrant.aggregate([
      { $match: { credited: { $gt: 0 }, ...inPeriod } },
      {
        $group: {
          _id: '$by',
          name: { $last: '$byName' },
          grants: { $sum: 1 },
          paid: { $sum: '$credited' },
          coins: { $sum: { $multiply: ['$amount', '$credited'] } },
          lastAt: { $max: '$createdAt' },
        },
      },
      { $sort: { coins: -1 } },
    ]),
  ]);

  const rows = new Map(bySource.map(r => [r._id, r]));
  const sources = COIN_SOURCE_IDS.map(id => ({
    id,
    label: COIN_SOURCES[id].label,
    coins: round2(rows.get(id)?.coins || 0),
    credits: rows.get(id)?.credits || 0,
    members: rows.get(id)?.members || 0,
  }));
  const issued = round2(sources.reduce((s, r) => s + r.coins, 0));
  const byAdmins = sources.find(s => s.id === 'admin').coins;

  return {
    issued,
    byAdmins,
    byApp: round2(issued - byAdmins),
    credits: sources.reduce((s, r) => s + r.credits, 0),
    sources,
    inWallets: { coins: round2(wallets?.coins || 0), holders: wallets?.holders || 0 },
    admins: admins.map(a => ({
      id: a._id?.toString() || null,
      name: a.name || 'Unknown admin',
      grants: a.grants,
      paid: a.paid,
      coins: round2(a.coins),
      lastAt: a.lastAt,
    })),
  };
}

/** Members whose name or email matches, for searching the list (capped: a search should be specific). */
async function matchingUsers(q) {
  const re = new RegExp(escapeRegex(q), 'i');
  const users = await User.find({ $or: trusted([{ name: re }, { email: re }, { phone: re }]) })
    .select('_id')
    .limit(1000)
    .lean();
  return users.map(u => u._id);
}

/** Every coin credit, newest first: who got it, from where, and (for gifts) which admin sent it. */
export async function listCoinCredits({ from, to, source, q, page, limit }) {
  const filter = { ...ISSUED, ...period({ from, to }), ...(source ? COIN_SOURCES[source].match : {}) };
  if (q) {
    filter.user = { $in: await matchingUsers(q) };
  }
  const safe = trustAll(filter);
  const [rows, total] = await Promise.all([
    Transaction.find(safe)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('user', 'name email')
      .lean(),
    Transaction.countDocuments(safe),
  ]);

  const grantIds = [...new Set(rows.map(t => t.meta?.grant).filter(Boolean))];
  const grants = grantIds.length ? await CoinGrant.find({ _id: trusted({ $in: grantIds }) }).select('byName').lean() : [];
  const byGrant = new Map(grants.map(g => [g._id.toString(), g.byName]));

  return {
    items: rows.map(t => {
      const grant = t.meta?.grant || null;
      const src = grant
        ? 'admin'
        : (COIN_SOURCE_IDS.find(id => id !== 'admin' && id !== 'other' && COIN_SOURCES[id].match.category === t.category) ?? 'other');
      return {
        id: t._id.toString(),
        member: t.user ? { id: t.user._id.toString(), name: t.user.name, email: t.user.email } : null,
        source: src,
        title: t.title,
        subtitle: t.subtitle || null,
        amount: round2(t.amount),
        multiplier: t.meta?.multiplier > 1 ? t.meta.multiplier : null,
        by: grant ? byGrant.get(grant) || 'Unknown admin' : null,
        activityDate: t.activityDate || null,
        createdAt: t.createdAt,
      };
    }),
    page,
    limit,
    total,
    hasMore: page * limit < total,
  };
}
