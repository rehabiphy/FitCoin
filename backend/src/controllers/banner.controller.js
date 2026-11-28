import * as banners from '../services/banner.service.js';

/** GET /banners — public: the live banners for the app's home screen. */
export async function list(req, res) {
  res.json({ success: true, data: await banners.listLive() });
}

/** GET /banners/media/:id — public: the picture. Every upload gets a new id, so it is cached for good. */
export async function media(req, res) {
  const img = await banners.getImage(req.params.id);
  if (!img) {
    return res.status(404).json({ success: false, message: 'Not found' });
  }
  res.set({
    'Content-Type': img.contentType,
    'Content-Length': String(img.size),
    'Cache-Control': 'public, max-age=31536000, immutable',
    // The admin panel (another origin) shows these images too
    'Cross-Origin-Resource-Policy': 'cross-origin',
  });
  return res.end(Buffer.from(img.data.buffer ?? img.data));
}

// ---------- admin (requireAuth + admin role, see admin.routes.js) ----------

export async function adminList(req, res) {
  res.json({ success: true, data: await banners.listAll() });
}

export async function adminCreate(req, res) {
  res.status(201).json({ success: true, data: { banner: await banners.create(req.body) } });
}

export async function adminUpdate(req, res) {
  res.json({ success: true, data: { banner: await banners.update(req.params.id, req.body) } });
}

export async function adminSetActive(req, res) {
  res.json({ success: true, data: { banner: await banners.setActive(req.params.id, req.body?.active) } });
}

export async function adminReorder(req, res) {
  res.json({ success: true, data: await banners.reorder(req.body?.placement, req.body?.ids) });
}

export async function adminRemove(req, res) {
  await banners.remove(req.params.id);
  res.json({ success: true, data: { deleted: true } });
}

/** POST /admin/banners/upload-image — the raw image bytes as the body. */
export async function adminUploadImage(req, res) {
  res.status(201).json({ success: true, data: await banners.uploadImage(req.body) });
}
