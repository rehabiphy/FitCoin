import mongoose from 'mongoose';
import ApiError from '../utils/ApiError.js';
import CoinGrant from '../models/CoinGrant.js';
import DeviceToken from '../models/DeviceToken.js';
import Notification from '../models/Notification.js';
import Transaction from '../models/Transaction.js';
import User from '../models/User.js';
import { MEMBER_SORTS, MEMBER_FIELDS, memberConditions, memberRow } from './activity.admin.service.js';
import { allowsCategory, sendToTokens } from './push.service.js';
import { BALANCE_SUM } from './wallet.service.js';

const trusted = mongoose.trusted;
const round2 = n => Math.round(n * 100) / 100;
const BATCH = 500;
/** Most members one distribution can pay (the request waits for all of them). */
export const MAX_RECIPIENTS = 20000;
// A grant still "running" after this long was cut off (server restart) and can be finished
const STALLED_MS = 2 * 60 * 1000;

const oid = id => new mongoose.Types.ObjectId(String(id));
const combine = and => (and.length ? { $and: trusted(and) } : {});

/** Members by current balance. Members without any ledger rows have a balance of 0. */
async function balanceCondition(min, max) {
  const lo = min ?? -Infinity;
  const hi = max ?? Infinity;
  const inRange = { $and: [...(min === undefined ? [] : [{ $gte: ['$b', lo] }]), ...(max === undefined ? [] : [{ $lte: ['$b', hi] }])] };
  const zeroMatches = lo <= 0 && hi >= 0;
  const rows = await Transaction.aggregate([
    { $group: { _id: '$user', b: { $sum: BALANCE_SUM } } },
    { $set: { b: { $round: ['$b', 2] } } },
    { $match: { $expr: zeroMatches ? { $not: [inRange] } : inRange } },
  ]);
  const ids = rows.map(r => r._id);
  return { _id: zeroMatches ? trusted({ $nin: ids }) : trusted({ $in: ids }) };
}

async function recipientFilter(filters, now = new Date()) {
  const and = memberConditions(filters, now);
  const { minStreak, maxStreak, minBalance, maxBalance, gifts } = filters;
  if (minStreak) {
    and.push({ currentStreak: trusted({ $gte: minStreak }) });
  }
  if (maxStreak !== undefined) {
    // "Not greater than" also matches members without the field
    and.push({ currentStreak: trusted({ $not: { $gt: maxStreak } }) });
  }
  if (minBalance !== undefined || maxBalance !== undefined) {
    and.push(await balanceCondition(minBalance, maxBalance));
  }
  if (gifts !== 'any') {
    const ids = await Transaction.distinct('user', { 'meta.grant': trusted({ $exists: true }) });
    and.push({ _id: gifts === 'never' ? trusted({ $nin: ids }) : trusted({ $in: ids }) });
  }
  return combine(and);
}

/** Members to choose from, with their wallet balance and coins already given by admins. */
export async function listRecipients({ sort, page, limit, ...filters }) {
  const now = new Date();
  const filter = await recipientFilter(filters, now);
  const [users, total] = await Promise.all([
    User.find(filter).sort(MEMBER_SORTS[sort]).skip((page - 1) * limit).limit(limit).select(MEMBER_FIELDS).lean(),
    User.countDocuments(filter),
  ]);
  const wallets = await Transaction.aggregate([
    { $match: { user: { $in: users.map(u => u._id) } } },
    {
      $group: {
        _id: '$user',
        balance: { $sum: BALANCE_SUM },
        gifted: { $sum: { $cond: [{ $ifNull: ['$meta.grant', false] }, '$amount', 0] } },
      },
    },
  ]);
  const byUser = new Map(wallets.map(w => [w._id.toString(), w]));
  return {
    items: users.map(u => {
      const w = byUser.get(u._id.toString());
      return { ...memberRow(u, now), balance: round2(w?.balance || 0), gifted: round2(w?.gifted || 0) };
    }),
    page,
    limit,
    total,
    hasMore: page * limit < total,
    maxRecipients: MAX_RECIPIENTS,
  };
}

const grantView = g => ({
  id: g._id.toString(),
  amount: g.amount,
  title: g.title,
  message: g.message || null,
  notify: g.notify,
  recipientCount: g.recipientCount,
  credited: g.credited,
  total: round2(g.amount * g.credited),
  status: g.status === 'running' && Date.now() - new Date(g.updatedAt).getTime() > STALLED_MS ? 'failed' : g.status,
  by: g.byName || null,
  createdAt: g.createdAt,
  completedAt: g.completedAt || null,
});

/** Runs upserts; if another run inserted the same rows at that moment, a second pass just finds them. */
async function upsertAll(Model, ops) {
  if (!ops.length) {
    return;
  }
  try {
    await Model.bulkWrite(ops, { ordered: false });
  } catch (err) {
    if (err?.code !== 11000) {
      throw err;
    }
    await Model.bulkWrite(ops, { ordered: false });
  }
}

/** The in-app notification (and push) for the members of one batch; each member gets it once. */
async function notifyBatch(grant, users) {
  const title = `You received ${grant.amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })} axyio 🎁`;
  const body = grant.message || `${grant.title}. It’s already in your wallet.`;
  const key = u => `grant:${grant._id}:${u._id}`;
  const existing = new Set(await Notification.distinct('dedupeKey', { dedupeKey: trusted({ $in: users.map(key) }) }));
  const fresh = users.filter(u => !existing.has(key(u)));
  await upsertAll(
    Notification,
    fresh.map(u => ({
      updateOne: {
        filter: { dedupeKey: key(u) },
        update: { $setOnInsert: { user: u._id, type: 'reward', title, body, icon: 'Gift', color: 'gold', read: false } },
        upsert: true,
      },
    })),
  );
  const ids = fresh.filter(u => allowsCategory(u, 'rewards')).map(u => u._id);
  if (ids.length) {
    // Best effort, and the admin shouldn't wait on FCM
    DeviceToken.distinct('token', { user: trusted({ $in: ids }) })
      .then(tokens => sendToTokens(tokens, { title, body, category: 'rewards', data: { type: 'reward', route: 'Wallet' } }))
      .catch(err => console.error('Grant push failed:', err.message));
  }
}

const creditedCount = id => Transaction.countDocuments({ 'meta.grant': id.toString() });

/**
 * Pays every recipient of a grant. Each member has one ledger row per grant (unique refKey),
 * so running it again — after a crash, or twice at once — only pays whoever is missing.
 */
async function runGrant(grantId) {
  const grant = await CoinGrant.findById(grantId).select('+recipients').lean();
  try {
    for (let i = 0; i < grant.recipients.length; i += BATCH) {
      const users = await User.find({ _id: trusted({ $in: grant.recipients.slice(i, i + BATCH) }) })
        .select('notificationPrefs')
        .lean();
      await upsertAll(
        Transaction,
        users.map(u => ({
          updateOne: {
            filter: { refKey: `grant:${grant._id}:${u._id}` },
            update: {
              $setOnInsert: {
                user: u._id,
                type: 'bonus',
                category: 'system',
                amount: grant.amount,
                title: grant.title,
                subtitle: grant.message || 'Gift from the axyio team',
                status: 'completed',
                // No activityDate: a gift isn't part of the day's habit earnings or weekly chart
                meta: { grant: grant._id.toString() },
              },
            },
            upsert: true,
          },
        })),
      );
      if (grant.notify) {
        // The coins are what matters; a notification problem must not stop the rest being paid
        await notifyBatch(grant, users).catch(err => console.error('Grant notification failed:', err.message));
      }
      await CoinGrant.updateOne({ _id: grant._id }, { credited: await creditedCount(grant._id) });
    }
  } catch (err) {
    console.error(`Coin grant ${grant._id} stopped:`, err);
    await CoinGrant.updateOne({ _id: grant._id }, { status: 'failed', credited: await creditedCount(grant._id).catch(() => 0) }).catch(() => {});
    throw new ApiError(500, 'Some members were not paid yet. Use “Finish” in the history to pay the rest; nobody is paid twice.', 'GRANT_INCOMPLETE');
  }
  return grantView(
    await CoinGrant.findByIdAndUpdate(
      grant._id,
      { status: 'completed', completedAt: new Date(), credited: await creditedCount(grant._id) },
      { returnDocument: 'after' },
    ).lean(),
  );
}

/** Retry of a request we already have: finish it if needed, never start a new one. */
const continueGrant = grant => (grant.status === 'completed' ? grantView(grant) : runGrant(grant._id));

/**
 * Gives `amount` to each selected member: either `userIds`, or everyone matching `filters`
 * except `excludeIds`. `expectedCount` is how many members the admin confirmed; if the
 * selection means a different number now, nothing is sent.
 */
export async function createGrant({ requestId, amount, title, message, notify, userIds, filters, excludeIds, expectedCount }, admin) {
  const previous = await CoinGrant.findOne({ requestId }).lean();
  if (previous) {
    return continueGrant(previous);
  }

  let filter;
  if (userIds) {
    filter = { _id: trusted({ $in: userIds.map(oid) }) };
  } else {
    filter = { $and: trusted([await recipientFilter(filters), { _id: trusted({ $nin: excludeIds.map(oid) }) }]) };
  }
  const users = await User.find(filter).select('_id').sort({ _id: 1 }).limit(MAX_RECIPIENTS + 1).lean();
  if (!users.length) {
    throw ApiError.badRequest('No members match this selection', 'NO_RECIPIENTS');
  }
  if (users.length > MAX_RECIPIENTS) {
    throw ApiError.badRequest(`One distribution can pay at most ${MAX_RECIPIENTS.toLocaleString('en-IN')} members. Narrow the filters.`, 'TOO_MANY_RECIPIENTS');
  }
  if (users.length !== expectedCount) {
    throw ApiError.conflict(
      `The selection changed: it now has ${users.length} member${users.length === 1 ? '' : 's'} instead of ${expectedCount}. Nothing was sent. Review it and try again.`,
      'SELECTION_CHANGED',
    );
  }

  let grant;
  try {
    grant = await CoinGrant.create({
      requestId,
      amount,
      title,
      message: message || undefined,
      notify,
      recipients: users.map(u => u._id),
      recipientCount: users.length,
      by: admin._id,
      byName: admin.name,
    });
  } catch (err) {
    if (err?.code !== 11000) {
      throw err;
    }
    return continueGrant(await CoinGrant.findOne({ requestId }).lean());
  }
  return runGrant(grant._id);
}

/** Pays the members an interrupted grant didn't reach. */
export async function resumeGrant(id) {
  const grant = await CoinGrant.findById(id).lean();
  if (!grant) {
    throw ApiError.notFound('Distribution not found');
  }
  return continueGrant(grant);
}

export async function listGrants({ page, limit }) {
  const [items, total, [sum]] = await Promise.all([
    CoinGrant.find({}).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    CoinGrant.countDocuments({}),
    CoinGrant.aggregate([{ $group: { _id: null, coins: { $sum: { $multiply: ['$amount', '$credited'] } }, gifts: { $sum: '$credited' } } }]),
  ]);
  return { items: items.map(grantView), page, limit, total, hasMore: page * limit < total, totals: { coins: round2(sum?.coins || 0), gifts: sum?.gifts || 0 } };
}

/** Members a grant paid. */
export async function grantRecipients(id, { page, limit }) {
  const filter = { 'meta.grant': id };
  const [rows, total] = await Promise.all([
    Transaction.find(filter).sort({ _id: 1 }).skip((page - 1) * limit).limit(limit).populate('user', 'name email').lean(),
    Transaction.countDocuments(filter),
  ]);
  return {
    items: rows.map(t => ({ id: t._id.toString(), name: t.user?.name || 'Deleted account', email: t.user?.email || '', amount: t.amount, createdAt: t.createdAt })),
    page,
    limit,
    total,
    hasMore: page * limit < total,
  };
}
