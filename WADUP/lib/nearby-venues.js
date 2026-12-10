import {venueRatingScore} from './data.js';

const radians=Math.PI/180;
const bandSize=0.001;
const earthMetres=6371000;
const degreeRadius=80/(earthMetres*radians);

const normalize=value=>String(value||'').toLowerCase()
  .replace(/&/g,' and ').replace(/[^a-z0-9 ]/g,' ')
  .replace(/\b(restaurant|restaurants|the|at|location)\b/g,' ')
  .replace(/\s+/g,' ').trim();
const normalizeAddress=value=>normalize(value)
  .replace(/\b(place|pl|boulevard|blvd|street|st|road|rd|drive|dr|avenue|ave)\b/g,' ')
  .replace(/\s+/g,' ').trim();

export function dedupeNearbyVenues(rows) {
  const preferred=[...rows].sort((a,b)=>
    Number(Boolean(b.google_place_id))-Number(Boolean(a.google_place_id))||
    venueRatingScore(b)-venueRatingScore(a)||
    Number(b.total_ratings||0)-Number(a.total_ratings||0));
  const buckets=new Map();
  return preferred.filter(venue=>{
    const lat=Number(venue.lat),lng=Number(venue.lng);
    if(!Number.isFinite(lat)||!Number.isFinite(lng))return true;
    const name=normalize(venue.name),address=normalizeAddress(venue.address);
    const farthestLatitude=Math.min(90,Math.abs(lat)+degreeRadius);
    const longitudeRadius=degreeRadius/Math.cos(farthestLatitude*radians);
    const latBand=Math.floor(lat/bandSize);
    const fromLng=Math.floor((lng-longitudeRadius)/bandSize);
    const toLng=Math.floor((lng+longitudeRadius)/bandSize);
    for(let band=latBand-1;band<=latBand+1;band++){
      const nearby=buckets.get(band);
      if(!nearby)continue;
      const group=toLng-fromLng<nearby.size
        ? Array.from({length:toLng-fromLng+1},(_,i)=>nearby.get(fromLng+i)||[])
        : nearby.values();
      for(const bucket of group){
        for(const existing of bucket){
          const distance=earthMetres*radians*Math.hypot(lat-existing.lat,
            (lng-existing.lng)*Math.cos((lat+existing.lat)*radians/2));
          if(distance>80)continue;
          if(venue.google_place_id&&venue.google_place_id===existing.placeId)return false;
          if(!name||!existing.name)continue;
          const [shorter,longer]=name.length<=existing.name.length?[name,existing.name]:[existing.name,name];
          const similar=name===existing.name||(shorter.length>=9&&shorter.includes(' ')&&longer.startsWith(shorter+' '));
          if(similar&&((address&&address===existing.address)||distance<=35))return false;
        }
      }
    }
    const longitudeBand=Math.floor(lng/bandSize);
    const band=buckets.get(latBand)??new Map();
    const bucket=band.get(longitudeBand)??[];
    bucket.push({lat,lng,name,address,placeId:venue.google_place_id});
    band.set(longitudeBand,bucket);
    buckets.set(latBand,band);
    return true;
  });
}
