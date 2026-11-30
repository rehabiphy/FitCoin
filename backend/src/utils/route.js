/** Decodes Google's encoded polyline into [[lat, lng]], or null if it's malformed. */
export function decodePolyline(str) {
  const points = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    for (;;) {
      const b = str.charCodeAt(i++) - 63;
      // NaN past the end of the string fails this too
      if (!(b >= 0 && b <= 63) || shift > 30) {
        return NaN;
      }
      result += (b % 32) * 2 ** shift;
      shift += 5;
      if (b < 32) {
        break;
      }
    }
    return result % 2 ? -(result + 1) / 2 : result / 2;
  };
  while (i < str.length) {
    lat += next();
    lng += next();
    if (!(Math.abs(lat) <= 90e5 && Math.abs(lng) <= 180e5)) {
      return null;
    }
    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

const rad = d => (d * Math.PI) / 180;

/** Length of a [[lat, lng]] route in km. */
export function routeKm(points) {
  let km = 0;
  for (let i = 1; i < points.length; i++) {
    const [lat1, lng1] = points[i - 1];
    const [lat2, lng2] = points[i];
    const h =
      Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
    km += 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  return km;
}
