import {visibleEvent} from '../../lib/event-visibility.mjs';
// The public catalog's anonymous role is read-only here. Never forward cookies,
// arbitrary filters, authorization headers or upstream error bodies.
const columns='tm_id,name,segment,genre,sub_genre,cat,sport_emoji,date_str,time_str,lat,lng,venue_name,city,state,address,price,url,image_url,cached_at';
const day=value=>typeof value==='string' && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value));
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 const source=process.env.DEV_TM_PUBLIC_SOURCE_URL;
 const key=process.env.DEV_TM_PUBLIC_SOURCE_PUBLISHABLE;
 if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='integration/profile-business'||
    process.env.NEXT_PUBLIC_SUPABASE_URL!=='https://abershsbvasnmexgaeje.supabase.co'||
    !/^https:\/\/[a-z]{20}\.supabase\.co\/?$/.test(source)||!key?.startsWith('sb_publishable_'))return res.status(404).end();
 if(req.method!=='GET')return res.status(405).end();
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date());
 const {from:requested=today,to,q='',page='0',near}=req.query;
 const from=day(requested)&&requested<today?today:requested;
 if(day(to)&&to<today)return res.json({total:0,rows:[],next:null});
 if(!day(from)||from<today||(to!==undefined&&(!day(to)||to<from))||
    typeof q!=='string'||!/^[\p{L}\p{N} '&-]{0,60}$/u.test(q)||typeof page!=='string'||!/^\d{1,5}$/.test(page))return res.status(400).end();
 const url=new URL('/rest/v1/tm_events_cache',source);
 const size=200;
 const params=new URLSearchParams({select:columns,date_str:'gte.'+from,order:'date_str.asc,tm_id.asc',limit:String(size),offset:String(Number(page)*size),
  cached_at:'gte.'+new Date(Date.now()-86400000).toISOString()});
 if(near!==undefined){
  const box=String(near).split(',').map(Number);
  if(box.length!==4||!box.every(Number.isFinite))return res.status(400).end();
  ['lat','lat','lng','lng'].forEach((field,i)=>params.append(field,(i%2?'lte.':'gte.')+box[i]));
 }
 if(to)params.append('date_str','lte.'+to);
 if(q)params.set('or','('+['name','venue_name','city'].map(k=>k+'.ilike.*'+q+'*').join(',')+')');
 url.search=params;
 try {
  const r=await fetch(url,{headers:{apikey:key,Prefer:'count=exact'},redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!r.ok)return res.status(502).json({status:r.status});
  const rows=await r.json();
  const total=Number(r.headers.get('content-range')?.split('/')[1]);
  if(!Array.isArray(rows)||!Number.isFinite(total))throw Error();
  return res.json({total,rows:rows.filter(visibleEvent),next:(Number(page)*size+rows.length<total)?Number(page)+1:null});
 }catch{return res.status(503).json({error:'Catalog unavailable'});}
}
