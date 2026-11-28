import mongoose from 'mongoose';
import Banner from '../models/Banner.js';
import BannerImage from '../models/BannerImage.js';
import ApiError from '../utils/ApiError.js';

/**
 * Home-screen banners: the rules shared by the admin API and the app's read.
 * Same behaviour as the Rehabiphy app's banners: two carousels, whole-IST-day
 * schedules, an on/off switch, drag order, and a tap that opens an app screen or
 * a web page.
 */

export const PLACEMENTS = ['top', 'bottom'];
export const LINK_TYPES = ['none', 'screen', 'url'];
// App screens a banner can open — handled in app/src/components/HomeBanners.js.
// Keep the ids in step with that file and admin/src/pages/Banners.jsx.
export const LINK_SCREENS = [
  'premium',
  'referral',
  'challenges',
  'leaderboard',
  'wallet',
  'activity',
  'steps',
  'badges',
  'notifications',
  'token_rules',
];

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const IST_MS = 5.5 * 60 * 60 * 1000;

const istDate = instant => new Date(instant.getTime() + IST_MS).toISOString().slice(0, 10);
function istMidnight(date) {
  if (!DATE_RE.test(date || '')) {
    return null;
  }
  const d = new Date(`${date}T00:00:00+05:30`);
  // Rejects impossible dates (2026-02-31) as well as unparsable ones
  return Number.isNaN(d.getTime()) || istDate(d) !== date ? null : d;
}

export function statusOf(b, now = new Date()) {
  if (!b.active) {
    return 'hidden';
  }
  if (b.startsAt > now) {
    return 'scheduled';
  }
  if (b.endsAt && b.endsAt <= now) {
    return 'ended';
  }
  return 'live';
}

/** Path under the API (/api/v1) — clients add their own API address, so no proxy settings matter. */
const imagePath = id => (id ? `/banners/media/${id}` : null);

const toAdmin = (b, now = new Date()) => ({
  id: b._id.toString(),
  title: b.title,
  imageId: b.image?.toString() || null,
  image: imagePath(b.image),
  placement: b.placement,
  sortOrder: b.sortOrder,
  startDate: istDate(b.startsAt),
  // Stored as the midnight after the last day
  endDate: b.endsAt ? istDate(new Date(b.endsAt.getTime() - 1)) : null,
  active: b.active,
  linkType: b.linkType,
  linkTarget: b.linkTarget,
  status: statusOf(b, now),
  updatedAt: b.updatedAt,
});

// sanitizeFilter strips operators unless they are marked trusted
const trusted = mongoose.trusted;
const liveFilter = (now = new Date()) => ({
  active: true,
  startsAt: trusted({ $lte: now }),
  $or: [{ endsAt: null }, { endsAt: trusted({ $gt: now }) }],
});

/** GET /banners → { top: [...], bottom: [...] }: only the banners live now, in order. */
export async function listLive() {
  const rows = await Banner.find(liveFilter()).sort({ sortOrder: 1, createdAt: 1 }).lean();
  const out = Object.fromEntries(PLACEMENTS.map(p => [p, []]));
  for (const b of rows) {
    out[b.placement]?.push({
      id: b._id.toString(),
      title: b.title,
      image: imagePath(b.image),
      startsAt: b.startsAt,
      endsAt: b.endsAt,
      link: b.linkType === 'none' || !b.linkTarget ? null : { type: b.linkType, target: b.linkTarget },
    });
  }
  return out;
}

/** The picture behind GET /banners/media/:id, or null. */
export async function getImage(id) {
  if (!mongoose.isValidObjectId(id)) {
    return null;
  }
  return BannerImage.findById(id).lean();
}

// ---------- admin ----------

/** Validates a whole banner. Returns the fields to store, or throws a 400. */
async function parse(body = {}) {
  const fail = message => {
    throw ApiError.badRequest(message, 'VALIDATION_ERROR');
  };
  const title = String(body.title ?? '').trim();
  if (!title || title.length > 120) {
    fail('Give the banner a name (up to 120 characters)');
  }
  if (!PLACEMENTS.includes(body.placement)) {
    fail('Choose Top or Bottom');
  }
  if (!mongoose.isValidObjectId(body.imageId) || !(await BannerImage.exists({ _id: body.imageId }))) {
    fail('Upload an image');
  }
  const startsAt = istMidnight(body.startDate);
  if (!startsAt) {
    fail('Choose a valid start date');
  }
  let endsAt = null;
  if (body.endDate) {
    const last = istMidnight(body.endDate);
    if (!last) {
      fail('Choose a valid end date');
    }
    endsAt = new Date(last.getTime() + DAY_MS);
    if (endsAt <= startsAt) {
      fail("The end date can't be before the start date");
    }
  }
  const linkType = body.linkType || 'none';
  if (!LINK_TYPES.includes(linkType)) {
    fail('Choose what tapping the banner does');
  }
  const target = String(body.linkTarget ?? '').trim();
  if (linkType === 'screen' && !LINK_SCREENS.includes(target)) {
    fail('Choose the app screen to open');
  }
  if (linkType === 'url') {
    let ok = false;
    try {
      ok = target.length <= 500 && new URL(target).protocol === 'https:';
    } catch {
      ok = false;
    }
    if (!ok) {
      fail('The link must be a full https:// address');
    }
  }
  return {
    title,
    placement: body.placement,
    image: body.imageId,
    startsAt,
    endsAt,
    active: body.active !== false,
    linkType,
    linkTarget: linkType === 'none' ? null : target,
  };
}

const nextOrder = async placement => {
  const last = await Banner.findOne({ placement }).sort({ sortOrder: -1 }).select('sortOrder').lean();
  return (last?.sortOrder ?? -1) + 1;
};

// Deletes pictures no banner uses: the replaced or deleted banner's, and uploads
// that were never saved (older than a day, so one being edited right now is safe).
async function removeUnusedImages(ids = []) {
  try {
    const used = new Set((await Banner.distinct('image')).map(String));
    const dayAgo = new Date(Date.now() - DAY_MS);
    const stale = await BannerImage.find({ createdAt: trusted({ $lt: dayAgo }) }).select('_id').lean();
    const drop = [...ids.map(String), ...stale.map(s => s._id.toString())].filter(id => !used.has(id));
    if (drop.length) {
      await BannerImage.deleteMany({ _id: trusted({ $in: drop }) });
    }
  } catch (err) {
    console.error('Banner image cleanup failed:', err.message);
  }
}

export async function listAll() {
  const rows = await Banner.find().sort({ placement: -1, sortOrder: 1, createdAt: 1 }).lean();
  const now = new Date();
  return { banners: rows.map(b => toAdmin(b, now)), screens: LINK_SCREENS };
}

export async function create(body) {
  const data = await parse(body);
  const banner = await Banner.create({ ...data, sortOrder: await nextOrder(data.placement) });
  return toAdmin(banner);
}

async function findBanner(id) {
  const banner = mongoose.isValidObjectId(id) ? await Banner.findById(id) : null;
  if (!banner) {
    throw ApiError.notFound('Banner not found');
  }
  return banner;
}

/** The whole banner; moving it to the other carousel puts it last there. */
export async function update(id, body) {
  const banner = await findBanner(id);
  const data = await parse(body);
  const oldImage = banner.image;
  if (data.placement !== banner.placement) {
    data.sortOrder = await nextOrder(data.placement);
  }
  banner.set(data);
  await banner.save();
  if (String(oldImage) !== String(banner.image)) {
    await removeUnusedImages([oldImage]);
  }
  return toAdmin(banner);
}

export async function setActive(id, active) {
  if (typeof active !== 'boolean') {
    throw ApiError.badRequest('active must be true or false', 'VALIDATION_ERROR');
  }
  const banner = await findBanner(id);
  banner.active = active;
  await banner.save();
  return toAdmin(banner);
}

/** ids: that carousel's full new order. */
export async function reorder(placement, ids) {
  if (!PLACEMENTS.includes(placement) || !Array.isArray(ids)) {
    throw ApiError.badRequest('placement and ids are required', 'VALIDATION_ERROR');
  }
  const rows = await Banner.find({ placement }).select('_id').lean();
  const have = new Set(rows.map(r => r._id.toString()));
  if (ids.length !== have.size || new Set(ids).size !== ids.length || !ids.every(i => have.has(String(i)))) {
    throw ApiError.conflict('The banners changed meanwhile — reload and try again');
  }
  await Banner.bulkWrite(ids.map((bid, i) => ({ updateOne: { filter: { _id: bid }, update: { $set: { sortOrder: i } } } })));
  return listAll();
}

export async function remove(id) {
  const banner = await findBanner(id);
  await banner.deleteOne();
  await removeUnusedImages([banner.image]);
}

// JPEG, PNG or WebP, judged by the file's first bytes (not by what the browser claims)
function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

/** Stores an uploaded picture → { imageId, image }. */
export async function uploadImage(buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) {
    throw ApiError.badRequest('No image uploaded', 'VALIDATION_ERROR');
  }
  if (buf.length > MAX_IMAGE_BYTES) {
    throw ApiError.badRequest('Image must be 3 MB or smaller', 'VALIDATION_ERROR');
  }
  const contentType = sniff(buf);
  if (!contentType) {
    throw ApiError.badRequest('Use a JPG, PNG or WebP image', 'VALIDATION_ERROR');
  }
  const img = await BannerImage.create({ data: buf, contentType, size: buf.length });
  removeUnusedImages(); // tidy old unsaved uploads in the background
  return { imageId: img._id.toString(), image: imagePath(img._id) };
}
