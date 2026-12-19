import { loadCronDatabase } from './cron-auth.js';
import {buildLookup, buildDailyRules} from './rank-config.js';
import rivalries from './rank-rivals.json';

export async function getRankDb(){
  if(process.env.VERCEL_ENV!=='preview' ||
     process.env.VERCEL_GIT_COMMIT_REF!=='integration/profile-business' ||
     process.env.NEXT_PUBLIC_SUPABASE_URL!=='https://abershsbvasnmexgaeje.supabase.co')return null;
  return loadCronDatabase();
}
let snapshot,validUntil=0;
function data(r){
  if(r.error||!Array.isArray(r.data))throw Error('Rank storage unavailable');
  return r.data;
}
export async function catalog(db){
  if(snapshot&&Date.now()<validUntil)return snapshot;
  const rows=data(await db.rpc('wu_catalog_snapshot'));
  if(!rows.length)throw Error('Missing catalog');
  const current=buildLookup(rows,rivalries);
  snapshot=current;validUntil=Date.now()+300000;
  return current;
}
export async function rulesForDay(db,day){
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date());
  const [base,fixtures,edits,polls]=await Promise.all([
    catalog(db),
    db.from('wu_rank_fixtures').select('name,venue,day,city,category,score,details').eq('day',day)
      .order('score',{ascending:false}).order('id').limit(1000),
    db.from('happening_rank_overrides').select('target_type,name,day,venue,adjustment,priority,expires_at')
      .is('revoked_at',null).gt('expires_at',new Date().toISOString()).or('day.is.null,day.eq.'+day)
      .order('created_at',{ascending:false}).limit(1000),
    db.from('wu_rank_signals').select('catalog_id,value,observed').eq('kind','poll').gte('valid_until',today)
      .lte('observed',today).order('observed',{ascending:false}).limit(1000)
  ]);
  return {...base.config,...buildDailyRules(day,data(fixtures),data(edits),data(polls),base.teamKeys,base.config.scores)};
}
