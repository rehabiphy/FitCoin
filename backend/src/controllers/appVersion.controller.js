import { checkAppVersion } from '../services/appVersion.service.js';

/** GET /app-version?platform=android&versionCode=4&versionName=1.0.3 */
export async function check(req, res) {
  res.json({ success: true, data: await checkAppVersion(req.validatedQuery) });
}
