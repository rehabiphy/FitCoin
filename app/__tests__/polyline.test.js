import { encodePolyline, encodeRoute, simplify } from '../src/utils/polyline';

const pt = (latitude, longitude) => ({ latitude, longitude });

test('matches Google’s documented example', () => {
  expect(encodePolyline([pt(38.5, -120.2), pt(40.7, -120.95), pt(43.252, -126.453)])).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
});

test('simplify drops points on a straight line and keeps corners', () => {
  const line = [pt(23, 72), pt(23.001, 72), pt(23.002, 72), pt(23.002, 72.001)];
  expect(simplify(line, 2)).toEqual([line[0], line[2], line[3]]);
});

test('a long winding ride fits the request limit', () => {
  const ride = Array.from({ length: 10000 }, (_, i) => pt(23 + i * 5e-5, 72 + Math.sin(i / 40) * 0.002));
  expect(JSON.stringify(encodeRoute(ride)).length).toBeLessThanOrEqual(8000);
  expect(encodeRoute([])).toBe('');
});
