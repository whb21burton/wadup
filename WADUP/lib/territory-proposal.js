export const regionalRoles=Object.freeze([
  {key:'venue_discovery',name:'Venue Discovery'},
  {key:'categorization',name:'Categorization'},
  {key:'website_research',name:'Website Research'},
  {key:'schedule_and_deals',name:'Schedule and Deals'},
  {key:'maintenance',name:'Maintenance',intervalDays:7},
  {key:'local_events',name:'Local Events Discovery',intervalDays:1},
].map(Object.freeze));

// Proposed coverage anchors. IDs and coordinates are review inputs; assigning
// a point here does not confer operational responsibility or enqueue work.
export const tennesseeProposal=Object.freeze([
  ['chattanooga',35.0456,-85.3097],['knoxville',35.9606,-83.9207],['tri-cities',36.478,-82.415],
  ['cookeville',36.1628,-85.5016],['nashville',36.1627,-86.7816],['clarksville',36.5298,-87.3595],
  ['jackson',35.6145,-88.8139],['memphis',35.1495,-90.0490],
].map(([id,lat,lng])=>Object.freeze({id,lat,lng})));

export function draftAssignments(territoryId){
  if(typeof territoryId!=='string'||!/^[a-z][a-z0-9-]{2,60}$/.test(territoryId)){
    throw Error('A stable territory ID is required.');
  }
  return regionalRoles.map(role=>({...role,territoryId,id:territoryId+':'+role.key,state:'disabled'}));
}

const radians=Math.PI/180;
const withinBounds=({lat,lng})=>Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180;
function distanceOrder(a,b){
  const deltaLat=(a.lat-b.lat)*radians, deltaLng=(a.lng-b.lng)*radians;
  return Math.sin(deltaLat/2)**2+Math.cos(a.lat*radians)*Math.cos(b.lat*radians)*Math.sin(deltaLng/2)**2;
}

export function suggestedTerritory(point,anchors){
  if(!point||!withinBounds(point)||!anchors?.length||anchors.some(anchor=>!anchor||!withinBounds(anchor)||!anchor.id)||
    new Set(anchors.map(anchor=>anchor.id)).size!==anchors.length)return null;
  return [...anchors].sort((a,b)=>distanceOrder(point,a)-distanceOrder(point,b)||a.id.localeCompare(b.id))[0].id;
}
