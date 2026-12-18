import {MAP_RANK_LIMIT} from './map-category-refinement.js';

// Keep map identifiers (a production or venue) separate from a dated showing's ID.
export function mapRankCandidates(venues, showsByVenue, productions, day, isShowing) {
  const candidates = [];
  for (const venue of venues) {
    for (const show of showsByVenue.get(venue.id) || []) {
      candidates.push({
        pin: venue.id, show,
        entry: { ...show, day, dateStr:day, timeStr:show.start_time?.slice(11,16),
          id:show.id, venueId:venue.id, venueName:venue.name,
          name:show.title || show.name || show.performer || venue.name,
          category:show.event_type || 'event', city:venue.city, state:venue.state,
          lat:venue.lat, lng:venue.lng },
      });
    }
  }
  for (const production of productions) {
    const show = (production.showings || [production]).find(item=>isShowing(item,day));
    if (show) candidates.push({pin:production.id, show,
      entry:{...show, day, category:show.segment || 'events'}});
  }
  return candidates;
}

export function nationalHappeningView(bounds) {
  if (!bounds) return false;
  const {west,east,south,north}=bounds;
  const span=east>=west ? east-west : 360-west+east;
  return span*69.17*Math.cos((south+north)*Math.PI/360)>=500;
}

// Venues and ticketed shows share a layer order, regardless of insertion order.
export function rankLayer(rank) {
  return 1000 + MAP_RANK_LIMIT - rank;
}
