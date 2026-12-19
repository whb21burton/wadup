// Reviewed NYC ticket-feed fallbacks, Dec 18 2026. Use only for the two
// known shared coordinates. Never override a corrected point or official row.
const midtown='40.7593,-73.990196';
const north='40.765202,-73.985298';
const locations=new Map([
 // Alternate venue-specific coordinates in the same catalog.
 ['Lyceum Theatre',[midtown,'149 w 45',40.7577032,-73.98451117]],
 ['James Earl Jones Theatre',[midtown,'138 w 48',40.75918814,-73.9831301]],
 ['John Golden Theatre',[midtown,'252 w 45',40.758841,-73.98791]],
 ['Imperial Theatre',[midtown,'249 w 45',40.759102,-73.987106]],
 ['Samuel J Friedman Theatre',[midtown,'261 w 47',40.760371,-73.986739]],
 ['Birdland',[midtown,'315 w 44',40.7590167,-73.9896861]],
 ['Ambassador Theatre',[north,'215 w 49',40.76136801,-73.98502357]],
 ['New World Stages - Stage 3',[north,'340 w 50',40.76301415,-73.9876273]],
 ['Circle In The Square Theatre',[north,'235 w 50',40.762173,-73.985349]],
 // Building-level points, not entrance claims. St James and Sondheim:
 // theatre coordinate listings. Studio Seaview: SearchSpot 305 W 43rd.
 // Pacha and City Center: Mapcarta. August Wilson: theatre coordinates.
 ['St James Theatre',[midtown,'246 w 44',40.75806,-73.98806]],
 ['Studio Seaview',[midtown,'305 w 43',40.758,-73.9897]],
 ['Stephen Sondheim Theatre',[midtown,'124 w 43',40.755869,-73.985]],
 ['Pacha New York',[midtown,'618 w 46',40.7636,-73.9976]],
 ['August Wilson Theatre',[north,'245 w 52',40.76333,-73.98417]],
 ['New York City Center',[north,'131 w 55',40.76394,-73.97941]],
].map(([key,value])=>[key.toLowerCase(),value]));

const venueKey=row=>String(row.venue_name||'').trim().replace(/\s*-\s*NY$/i,'').replace(/\./g,'').toLowerCase();
const street=row=>String(row.address||'').toLowerCase().replace(/[.,]/g,'').replace(/\bwest\b/,'w')
  .replace(/(\d+)(?:st|nd|rd|th)\b/,'$1').replace(/\s+(?:street|st)\s*$/,'').trim();

// Limit alternate titles to the reviewed production at that exact stage.
const titles=new Map([
 ['imperial theatre|billy crystal','billy crystal: 860'],
 ['samuel j friedman theatre|awake and sing!',"clifford odets' awake and sing!"],
 ['ambassador theatre|chicago - the musical','chicago'],
]);
function showKey(row){
 const venue=venueKey(row);
 const name=row.name.trim().toLowerCase();
 const stage=venue==='birdland'&&name==='stacey kent'?'birdland jazz club':venue;
 return JSON.stringify([stage,titles.get(venue+'|'+name)||name,row.date_str,row.time_str.slice(0,5)]);
}

export function resolveTicketLocations(rows,usable){
 const candidates=new Map();
 const fixes=new Map();
 const skip=new Set();
 for(const row of rows){
  if(row.city!=='New York'||row.state!=='NY'||row.program||row.is_official||!row.name)continue;
  const location=locations.get(venueKey(row));
  const point=Number(row.lat)+','+Number(row.lng);
  if(location && location[0]===point && street(row)===location[1]){
   fixes.set(row,location);
  }else if(point!==midtown && point!==north && row.date_str && row.time_str){
   candidates.set(showKey(row)+'|'+point,row);
  }
 }
 // Deduplicate only at the reviewed point and same performance time.
 // Preserve a usable ticket if the better-positioned record has no link.
 for(const [row,fix] of fixes){
  if(!row.date_str||!row.time_str)continue;
  const match=candidates.get(showKey(row)+'|'+fix[2]+','+fix[3]);
  if(!match)continue;
  if(usable(match)||!usable(row))skip.add(row);
  else {
   skip.add(match);
   fixes.set(row,[...fix,match]);
  }
 }
 return rows.flatMap(row=>{
  if(skip.has(row))return [];
  const fix=fixes.get(row);
  if(!fix)return [row];
  const match=fix[4];
  return [{...row,lat:fix[2],lng:fix[3],venue_name:match?.venue_name||row.venue_name,
    address:match?.address||row.address}];
 });
}
