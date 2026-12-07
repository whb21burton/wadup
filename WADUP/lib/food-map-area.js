export function foodMapArea(map,venues) {
  if (!map || map.getZoom()<=5) return {state:null,city:null};
  const center = map.getCenter();
  const bounds = map.getBounds();
  if (!center || !bounds) return {state:null,city:null};
  let nearest, distance=Infinity;
  const lat = center.lat();
  const lng = center.lng();
  const longitudeScale = Math.cos(lat*Math.PI/180);
  for (const venue of venues) {
    if (!venue.state || !venue.city || venue.lat == null || venue.lng == null ||
      !bounds.contains({lat:Number(venue.lat),lng:Number(venue.lng)})) continue;
    const proximity = (lat-venue.lat)**2 + ((lng-venue.lng)*longitudeScale)**2;
    if (proximity<distance) { nearest=venue;distance=proximity; }
  }
  return {state:nearest?.state || null,city:map.getZoom()>=10 ? nearest?.city || null : null};
}
