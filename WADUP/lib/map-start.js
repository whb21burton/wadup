export const openingZoom = 10;

// Consume a venue return once. Old builds saved the map on every reload.
export function venueReturn(raw, navigationType) {
  if (!raw || navigationType === 'reload') return null;
  try {
    const state = JSON.parse(raw);
    if (state?.fromVenue !== true || ![state.lat,state.lng,state.zoom].every(Number.isFinite) ||
        Math.abs(state.lat)>90 || Math.abs(state.lng)>180 || state.zoom<0 || state.zoom>24) return null;
    return state;
  } catch { return null; }
}

// GPS can finish before or after Maps loads. Never follow subsequent position
// updates or pull the user away from a view they have already chosen.
export function openingLocation() {
  let pending = true;
  return {
    cancel() { pending = false; },
    apply(map,position) {
      if (!pending || !map || !position || !Number.isFinite(position.lat) || !Number.isFinite(position.lng)) return;
      pending = false;
      map.setCenter({lat:position.lat,lng:position.lng});
    }
  };
}
