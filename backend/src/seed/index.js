import Challenge from '../models/Challenge.js';
import Reward from '../models/Reward.js';
import User, { uniqueReferralCode } from '../models/User.js';
import AppSetting from '../models/AppSetting.js';
import DeviceToken from '../models/DeviceToken.js';
import RefreshToken from '../models/RefreshToken.js';
import { LEGACY_METRICS } from '../config/challenges.js';
import { CHALLENGES } from './challenges.js';
import { MARKET_REWARDS } from './rewards.js';

/**
 * Challenges saved before they were editable had a fixed `metric` name; give
 * those goal fields. Runs on every start but only touches documents without a goal.
 * `metric` is left in place so an older server on the same database keeps working.
 */
async function migrateLegacyChallenges() {
  const old = await Challenge.collection.find({ metric: { $exists: true }, activity: { $exists: false } }).toArray();
  await Promise.all(
    old.map(doc =>
      Challenge.collection.updateOne(
        { _id: doc._id },
        {
          $set: { ...(LEGACY_METRICS[doc.metric] || { activity: 'walk', goalType: 'total' }), archived: doc.archived ?? false },
        },
      ),
    ),
  );
}

/**
 * Referral codes are now four letters of the name + four digits (PART9801). Gives
 * every member with an older code (AXYIO-PARTH34CE, FIT-PARTH34CE) a new one and
 * keeps the old one in legacyReferralCodes, so links already shared still work.
 * Runs on every start but only touches codes in the old format.
 */
async function migrateLegacyReferralCodes() {
  const old = await User.collection
    .find({ referralCode: { $exists: true, $not: /^[A-Z]{4}\d{4,5}$/ } })
    .project({ name: 1, referralCode: 1 })
    .toArray();
  for (const doc of old) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const code = await uniqueReferralCode(User, doc.name);
        await User.collection.updateOne(
          { _id: doc._id, referralCode: doc.referralCode },
          { $set: { referralCode: code }, $addToSet: { legacyReferralCodes: doc.referralCode } },
        );
        break;
      } catch (err) {
        // Someone took that code in the meantime; try another
        if (err?.code !== 11000) {
          throw err;
        }
      }
    }
  }
}

/**
 * The reward unit was renamed from FIT to axyio. The Premium plan text saved from
 * the admin panel (title, tagline, benefits) still said FIT; this rewrites it.
 * Runs on every start but only writes when there is something to change.
 */
async function migrateLegacyTokenName() {
  const doc = await AppSetting.collection.findOne({ key: 'rewards' });
  const premium = doc?.value?.premium;
  if (!premium) {
    return;
  }
  const fix = text => (typeof text === 'string' ? text.replace(/\bFIT\b/g, 'axyio') : text);
  const set = {};
  for (const field of ['title', 'tagline']) {
    if (fix(premium[field]) !== premium[field]) {
      set[`value.premium.${field}`] = fix(premium[field]);
    }
  }
  if (Array.isArray(premium.benefits) && premium.benefits.some(b => fix(b) !== b)) {
    set['value.premium.benefits'] = premium.benefits.map(fix);
  }
  if (Object.keys(set).length) {
    await AppSetting.collection.updateOne({ _id: doc._id }, { $set: set });
  }
}

/** { userId -> latest value of `field` } over the given members' rows of a model. */
async function latestByUser(Model, field, ids) {
  const rows = await Model.aggregate([{ $match: { user: { $in: ids } } }, { $group: { _id: '$user', at: { $max: '$' + field } } }]);
  return new Map(rows.map(r => [r._id.toString(), r.at]));
}

/**
 * Members who signed up before lastSeenAt was tracked get a best guess: the latest of
 * their newest session refresh (the app refreshes when it opens), the last time their
 * phone registered for push (each app launch), their last sign-in and their sign-up.
 * Runs on every start but only touches members without lastSeenAt, 500 at a time.
 */
async function backfillLastSeen() {
  while (true) {
    const users = await User.collection
      .find({ lastSeenAt: { $exists: false } })
      .project({ lastLoginAt: 1, createdAt: 1 })
      .limit(500)
      .toArray();
    if (!users.length) {
      return;
    }
    const ids = users.map(u => u._id);
    const [phones, sessions] = await Promise.all([latestByUser(DeviceToken, 'lastSeenAt', ids), latestByUser(RefreshToken, 'createdAt', ids)]);
    const ops = users.map(u => {
      const id = u._id.toString();
      const times = [phones.get(id), sessions.get(id), u.lastLoginAt, u.createdAt]
        .filter(Boolean)
        .map(d => new Date(d).getTime())
        .filter(Number.isFinite);
      const seen = new Date(times.length ? Math.max(...times) : Date.now());
      // Only if a real request hasn't set it in the meantime
      return { updateOne: { filter: { _id: u._id, lastSeenAt: { $exists: false } }, update: { $set: { lastSeenAt: seen } } } };
    });
    await User.collection.bulkWrite(ops, { ordered: false });
  }
}

/**
 * Makes sure the built-in challenges and marketplace items exist. Runs on every
 * start. Challenges are only inserted when missing (the admin panel owns them
 * after that); marketplace definitions are updated from code, but remaining
 * stock is never reset.
 */
export async function ensureSeedData() {
  await migrateLegacyChallenges();
  await migrateLegacyReferralCodes();
  await migrateLegacyTokenName();
  await backfillLastSeen();
  await Promise.all([
    ...CHALLENGES.map(c => Challenge.updateOne({ slug: c.slug }, { $setOnInsert: c }, { upsert: true })),
    ...MARKET_REWARDS.map(({ stock, ...r }) =>
      Reward.updateOne({ slug: r.slug }, { $set: r, $setOnInsert: { stock } }, { upsert: true }),
    ),
  ]);
}
