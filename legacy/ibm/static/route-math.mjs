// Distance-based sampling, independent of Three.js so timeline behavior is testable.
const EARTH = 6371000;
const radians = degrees => degrees * Math.PI / 180;
export function distanceBetween(a, b) {
  const dLat = radians(b[1] - a[1]), dLon = radians(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a[1])) * Math.cos(radians(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function prepareRoute(geometry) {
  if (!Array.isArray(geometry) || geometry.length < 2 || geometry.some(p => !Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) throw new Error('The route does not contain enough valid points.');
  const cumulative = [0];
  for (let i = 1; i < geometry.length; i++) cumulative.push(cumulative[i - 1] + distanceBetween(geometry[i - 1], geometry[i]));
  if (cumulative.at(-1) < 0.01) throw new Error('Choose two different route locations.');
  return {geometry, cumulative, total: cumulative.at(-1)};
}
export function sampleRoute(route, progress) {
  const t = Math.max(0, Math.min(1, Number(progress) || 0));
  const target = t * route.total;
  let low = 0, high = route.cumulative.length - 1;
  while (low + 1 < high) {
    const mid = (low + high) >> 1;
    if (route.cumulative[mid] <= target) low = mid; else high = mid;
  }
  const span = route.cumulative[high] - route.cumulative[low];
  const ratio = span > 0 ? (target - route.cumulative[low]) / span : 1;
  const a = route.geometry[low], b = route.geometry[high];
  return {lon: a[0] + (b[0] - a[0]) * ratio, lat: a[1] + (b[1] - a[1]) * ratio,
    elevation: (a[2] ?? 0) + ((b[2] ?? 0) - (a[2] ?? 0)) * ratio, index: low, progress: t, distance: target};
}
export function projectPoint(point, origin, baseline = 0) {
  return {x: radians(point.lon - origin[0]) * EARTH * Math.cos(radians(origin[1])),
    y: point.elevation - baseline + .25, z: -radians(point.lat - origin[1]) * EARTH};
}
export function stepAtPosition(steps, sample) {
  // ORS way_points refer to the original geometry indices.
  if (!steps?.length) return null;
  if (sample.progress >= 1) return steps.at(-1);
  return steps.find(s => s.way_points?.length === 2 && sample.index >= s.way_points[0] && sample.index < s.way_points[1]) ?? null;
}
