/** Google's encoded polyline format, so a whole ride fits in one small request. */
export function encodePolyline(points) {
  let out = '';
  let prevLat = 0;
  let prevLng = 0;
  const add = delta => {
    let v = delta < 0 ? -delta * 2 - 1 : delta * 2;
    while (v >= 32) {
      out += String.fromCharCode((v % 32) + 32 + 63);
      v = Math.floor(v / 32);
    }
    out += String.fromCharCode(v + 63);
  };
  points.forEach(p => {
    const lat = Math.round(p.latitude * 1e5);
    const lng = Math.round(p.longitude * 1e5);
    add(lat - prevLat);
    add(lng - prevLng);
    prevLat = lat;
    prevLng = lng;
  });
  return out;
}

/** Drops points that are within `tolerance` metres of the line without them (Douglas–Peucker). */
export function simplify(points, tolerance) {
  if (points.length < 3) {
    return points;
  }
  const k = Math.cos((points[0].latitude * Math.PI) / 180) * 111320;
  const xy = points.map(p => [p.longitude * k, p.latitude * 111320]);
  const keep = new Array(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = xy[a];
    const dx = xy[b][0] - ax;
    const dy = xy[b][1] - ay;
    const len2 = dx * dx + dy * dy;
    let worst = tolerance;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = xy[i][0] - ax;
      const py = xy[i][1] - ay;
      const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (at > 0) {
      keep[at] = true;
      stack.push([a, at], [at, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** The server accepts requests up to 10 KB, so simplify only as much as needed to fit. */
export function encodeRoute(points, maxLength = 8000) {
  for (let tolerance = 2; ; tolerance *= 1.5) {
    const encoded = encodePolyline(simplify(points, tolerance));
    if (JSON.stringify(encoded).length <= maxLength) {
      return encoded;
    }
  }
}
