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

// Work from the anchor on each idle, in stable priority order. Only translate
// the label, never the projected point, badge, or the invisible hit area.
export function separateRankLabels(entries) {
  const boxes=[];
  for (const pin of entries) {
    const pill=pin.el.querySelector('.wu-pill');
    if(!pill)continue;
    pill.style.removeProperty('top');
    // Stacked tickets must retain their right-hand placement.
    if(pin.type==='tm' && pill.style.position==='absolute')pill.style.top='50%';
    if(pin.type==='tm' ? !pin.happeningRank : !pin.happeningMode || pin.tier!=='ranked')continue;
    boxes.push({pill,rank:pin.type==='tm'?pin.happeningRank:pin.rank});
  }
  for (const item of boxes) item.rect=item.pill.getBoundingClientRect();
  const occupied=[];
  for(const {pill,rect,rank} of boxes.sort((a,b)=>a.rank-b.rank)) {
    if(!rect.width||!rank)continue;
    let top=rect.top;
    for (const other of occupied) {
      if (rect.right+3>other.left && rect.left-3<other.right &&
          top+rect.height+3>other.top && top-3<other.bottom) top=other.top-4-rect.height;
    }
    if(top!==rect.top) {
      const shift=Math.round(top-rect.top);
      pill.style.top=pill.style.position==='absolute'?'calc(50% + '+shift+'px)':shift+'px';
    }
    occupied.push({left:rect.left,right:rect.right,top,bottom:top+rect.height});
    occupied.sort((a,b)=>b.top-a.top);
  }
}
