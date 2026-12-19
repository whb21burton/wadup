import {fixtureReference} from './rank-config.js';
import {eventKey} from './happening-rank.js';

// Server-side review operations. No author, score or approval is trusted from the browser.
const DAY_MS = 86400000;
const validText = (value, min, max) => typeof value === 'string' &&
  !/[\u0000-\u001f\u007f]/.test(value) &&
  value.trim().length >= min && value.trim().length <= max;
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;

export function overrideFields(body, now) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const {target_type, name, day, venue, catalog_id, adjustment, priority, reason, expires_at} = body;
  if (!Number.isInteger(adjustment) || Math.abs(adjustment) > 20 ||
      typeof priority !== 'boolean' || !validText(reason,5,280) ||
      typeof expires_at !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(expires_at) ||
      !validDate(expires_at.slice(0,10)) || !(Date.parse(expires_at) > now) ||
      Date.parse(expires_at) > now + 90*DAY_MS) return null;
  const common = {p_target_type:target_type, p_adjustment:adjustment, p_priority:priority,
    p_reason:reason.trim(), p_expires_at:expires_at};
  if (target_type === 'artist' && !priority && Number.isSafeInteger(catalog_id) && catalog_id > 0) {
    return {...common,p_catalog_id:catalog_id,p_name:null,p_venue:null,p_day:null};
  }
  if (target_type === 'event' && validText(name,1,240) && validText(venue,1,240) && validDate(day) &&
      (!priority || adjustment === 0)) {
    return {...common,p_catalog_id:null,p_name:name.trim(),p_venue:venue.trim(),p_day:day};
  }
  return null;
}

function requireRows(result) {
  if (result.error || !Array.isArray(result.data)) throw new Error('Review unavailable');
  return result.data;
}

// Recalculate the references before ordering the short admin lists. The
// weekly queue contains historical scores, so join it back to its listings.
async function referenceRows(db,catalog,rows,weekly=false){
  if(!rows.length)return [];
  const id=row=>eventKey(row.name,row.venue,row.day);
  const source=weekly?requireRows(await db.from('wu_rank_fixtures')
    .select('name,venue,day,category,score,basis,details')
    .in('day',[...new Set(rows.map(row=>row.day))]).not('details->>assumed_reach','is',null).limit(1000)):rows;
  const estimates=source.filter(row=>row.details?.assumed_reach!=null);
  const scores=estimates.length?(await catalog(db)).config.scores:{};
  const refs=new Map(estimates.map(row=>[id(row),fixtureReference(row,scores)]));
  return rows.map(({details,...row})=>{
    const ref=refs.get(id(row));
    return ref?{...row,score:ref.score,[weekly?'reason':'basis']:ref.basis}:row;
  }).sort((a,b)=>(b.week||'').localeCompare(a.week||'')||b.score-a.score).slice(0,20);
}

export async function rankAdminRequest(req,res,{getRankDb,catalog,requireAdmin,canEditVenueFromProfile,env,now}) {
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  if (env.VERCEL_ENV !== 'preview' || env.NEXT_PUBLIC_SUPABASE_URL !== 'https://abershsbvasnmexgaeje.supabase.co' ||
      req.headers.host !== 'dev.wadup.app') return res.status(404).end();
  if (!['GET','POST'].includes(req.method)) {
    res.setHeader('Allow','GET, POST');
    return res.status(405).end();
  }
  try {
    if (!/^Bearer \S+$/i.test(req.headers.authorization || '')) return res.status(401).end();
    const auth = await requireAdmin(req);
    if (auth?.adminRole?.role !== 'super_admin' || !auth.user?.id || !await canEditVenueFromProfile(auth))
      return res.status(403).json({error:'A verified super admin account is required.'});
    const db = await getRankDb();
    if (!db) return res.status(503).json({error:'Development rankings are unavailable.'});
    if (req.method === 'POST') {
      if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return res.status(415).end();
      const fields = overrideFields(req.body,now);
      if (!fields) return res.status(400).json({error:'Check the target, whole points (±20), reason and expiration within 90 days.'});
      if (fields.p_target_type === 'artist') {
        const {data,error} = await db.from('wu_rank_catalog').select('name')
          .eq('series','Artist').eq('id',fields.p_catalog_id).maybeSingle();
        if (error) throw new Error('Catalog unavailable');
        if (!data) return res.status(400).json({error:'Choose an artist from the music catalog.'});
        fields.p_name=data.name;
      }
      const {error} = await db.rpc('wu_save_override',{...fields,p_created_by:auth.user.id});
      if (error) throw new Error('Save failed');
      return res.json({saved:true});
    }
    const {mode='review',q=''}=req.query;
    if (mode==='review') {
      const today = new Date(now-DAY_MS).toISOString().slice(0,10);
      const [active,review] = await Promise.all([
        db.from('happening_rank_overrides')
          .select('target_type,catalog_id,name,day,venue,adjustment,priority,reason,expires_at')
          .is('revoked_at',null).gt('expires_at',new Date(now).toISOString())
          .order('created_at',{ascending:false}).limit(100),
        db.from('wu_rank_review').select('week,name,day,venue,score,reason,source_url')
          .gte('day',today).order('week',{ascending:false}).order('score',{ascending:false}).limit(100),
      ]);
      return res.json({active:requireRows(active),review:await referenceRows(db,catalog,requireRows(review),true)});
    }
    if (!['artist','event','venue'].includes(mode) || !validText(q,0,100)) return res.status(400).end();
    const artist=mode==='artist';
    let rows=artist
      ? db.from('wu_rank_catalog').select('id,name,score,basis,as_of').eq('series','Artist')
      : db.from('wu_rank_fixtures').select('id,name,day,venue,city,category,score,basis,source_url,details');
    const term=q.trim().replace(/[\\%_*]/g,c=>'\\'+c);
    if (term) rows=rows.ilike(mode==='venue'?'venue':'name','%'+term+'%');
    const matches=requireRows(await rows.order('score',{ascending:false}).order('id').limit(artist?20:1000));
    return res.json({matches:artist?matches:await referenceRows(db,catalog,matches)});
  } catch {
    return res.status(503).json({error:'Ranking service unavailable. Refresh to verify the current adjustments.'});
  }
}
