// Reviewed NYC ticket-feed fallbacks, Dec 18 2026. Use only for the two
// known shared coordinates. Never override a corrected point or official row.
const midtown='40.7593,-73.990196';
const north='40.765202,-73.985298';
const locations=new Map([
 // Alternate venue-specific coordinates in the same catalog.
 ['Richard Rodgers Theatre',[midtown,'226 w 46',40.75920382,-73.98676323]],
 ['Music Box Theatre',[midtown,'239 w 45',40.758886,-73.987141]],
 ['Gerald Schoenfeld Theatre',[midtown,'236 w 45',40.758506,-73.987426]],
 ['Shubert Theatre',[midtown,'225 w 44',40.75804,-73.987351]],
 ['Jacobs Theatre',[midtown,'242 w 45',40.75866664,-73.98775745,'Bernard B. Jacobs Theatre']],
 ['Belasco Theatre',[midtown,'111 w 44',40.75662668,-73.9839612]],
 ['Marquis Theatre',[midtown,'211 w 45',40.75852584,-73.98577449]],
 ['Palace Theatre',[midtown,'1564 broadway',40.7591003,-73.9846789,'Palace Theatre New York']],
 ['Minskoff Theatre',[midtown,'1515 broadway',40.757986,-73.98577175]],
 ['Broadhurst Theatre',[midtown,'235 w 44',40.75809299,-73.98760791]],
 ['Barrymore Theatre',[midtown,'243 w 47',40.76005896,-73.98628321,'Ethel Barrymore Theatre']],
 ['Nederlander Theatre',[midtown,'208 w 41',40.75554795,-73.9882368]],
 ['Booth Theatre',[midtown,'222 w 45',40.758343,-73.987032]],
 ['Lena Horne Theatre',[midtown,'256 w 47',40.7600563,-73.9868161]],
 // Building centers from Mapcarta / OpenStreetMap, not entrance locations.
 ['Hudson Theatre',[midtown,'145 w 44',40.75711,-73.98444]], // W266170751
 ['Lyric Theatre',[midtown,'213 w 42',40.75685,-73.98762]], // W266034050
 ['Walter Kerr Theatre',[midtown,'219 w 48',40.76068,-73.98559]], // 27414780
 ['Al Hirschfeld Theatre',[midtown,'302 w 45',40.75925,-73.9892]], // 26926484
 ['Helen Hayes Theatre',[midtown,'240 w 44',40.75785,-73.98784]], // W266149304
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
 ['richard rodgers theatre|hamilton (ny)','hamilton'],
 ['minskoff theatre|the lion king (new york, ny)','the lion king'],
 ['booth theatre|downstate - play','downstate'],
 ['palace theatre new york|the lost boys (ny)','the lost boys'],
 ['lena horne theatre|six: the musical','six (new york, ny)'],
 ["broadhurst theatre|it's a wonderful life - a live radio play","it's a wonderful life: a live radio play"],
 ['imperial theatre|billy crystal','billy crystal: 860'],
 ['samuel j friedman theatre|awake and sing!',"clifford odets' awake and sing!"],
 ['ambassador theatre|chicago - the musical','chicago'],
]);
function showKey(row){
 const venue=locations.get(venueKey(row))?.[4]?.toLowerCase()||venueKey(row);
 const name=row.name.trim().toLowerCase();
 const stage=venue==='birdland'&&name==='stacey kent'?'birdland jazz club':venue;
 return JSON.stringify([stage,titles.get(venue+'|'+name)||name,row.date_str,row.time_str.slice(0,5)]);
}

// New Orleans building centers (OpenStreetMap via Mapcarta). Match only
// the reviewed feed point, venue and address. Preserve newer coordinates.
const newOrleans=new Map([
 ['mahalia jackson theater',['29.957399,-90.076897','801 north rampart',29.96319,-90.06946]],
 ['saenger theatre-new orleans',['29.957399,-90.076897','1111 canal',29.95641,-90.07257]],
 ['orpheum theater',['29.9581394,-90.0758361','129 roosevelt way',29.95449,-90.07282]],
]);
function reviewedLocation(row){
 if(row.city!=='New Orleans'||row.state!=='LA'||row.is_official||row.program)return row;
 const fix=newOrleans.get(venueKey(row));
 if(!fix||fix[0]!==Number(row.lat)+','+Number(row.lng)||fix[1]!==street(row))return row;
 return {...row,lat:fix[2],lng:fix[3]};
}

export function resolveTicketLocations(rows,usable){
 rows=rows.map(reviewedLocation);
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
   fixes.set(row,fix.slice());
   fixes.get(row)[5]=match;
  }
 }
 return rows.flatMap(row=>{
  if(skip.has(row))return [];
  const fix=fixes.get(row);
  if(!fix)return [row];
  const match=fix[5];
  return [{...row,lat:fix[2],lng:fix[3],venue_name:match?.venue_name||fix[4]||row.venue_name.trim().replace(/\s*-\s*NY$/i,''),
    address:match?.address||row.address}];
 });
}
