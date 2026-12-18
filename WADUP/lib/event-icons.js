const icons = {
  live_music:'🎵', trivia:'🧠', karaoke:'🎤', comedy:'😂', game_night:'🎲',
  dj:'🎧', happy_hour:'🕒', brunch:'🍳', food_special:'🍽️', specials:'🏷️', activities:'🎳',
  sports_game:'🏟️', sports:'🏆', watch_party:'📺', event:'🎫', special_event:'🎉',
  themed_party:'🎉', other:'🎉', farmers_market:'🧑‍🌾', festival:'🎪', art:'🎨',
};
export function getEventIcon(type,fallback='📍') {
  return Object.hasOwn(icons,type) ? icons[type] : fallback;
}
export function ordinaryMapEmoji(value) {
  return typeof value === 'string' && value.includes('🔥') ? null : value;
}
export const markerActivityKinds = new Set([
  'trivia','karaoke','live_music','comedy','game_night','dj','special_event',
  'watch_party','themed_party','sports_game','sports','festival','farmers_market','art','event',
]);

// The tent identifies an outdoor venue, never a badge above a venue.
export function venueIndicator(icon) {
  return icon==='🎪'?'🎟️':icon;
}
