// Count displayed map markers, including just the lead of a collapsed event group.
export function mapDensityScale(pins, bounds) {
  if (!bounds) return 1;
  let count = 0;
  for (const {el, lat, lng} of pins) {
    if (el.style.display === 'none' || !bounds.contains({lat:Number(lat), lng:Number(lng)})) continue;
    if (++count > 20) return 1;
  }
  if (!count) return 1;
  return count <= 5 ? 1.3 : count <= 10 ? 1.2 : 1.1;
}
