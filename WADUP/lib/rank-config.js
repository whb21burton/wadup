import {rankKey, rankText, eventKey, categoryDefaults} from './happening-rank.js';
const entityKey=(group,title)=>rankKey(group+'|'+rankText(title));
// Verified alternate spellings from the ticket feed. Keep every alias local
// to the venue and market. The original venue is retained for audit and edits.
const ticketMarkets = new Map([
  ['hard rock stadium|miami gardens|fl', [['Hard Rock Stadium','Miami']]],
  ['dkr texas memorial stadium|austin|tx', [
    ['Darrell K Royal - Memorial Stadium','Austin'],
    ['Darrell K Royal - Texas Memorial Stadium','Austin']
  ]]
]);
export function buildLookup(rows, pairs){
  const scores={},rivals={},teamKeys={},football={},schools={};
  for(const [id,name,category,series,score] of rows){
    const group=series==='Event type'?'Type':category;
    const k=entityKey(group,name);
    if(series==='College football'){
      teamKeys[id]=k;
      football[k]=Number(score);
    }
    if(rankText(name).length<2 || name==='Super Bowl')continue;
    scores[k]=Math.max(scores[k]??0,Number(score));
  }
  for(const pair of pairs){
    rivals[rankKey([pair.a,pair.b].map(rankText).sort().join('|'))]=pair.bonus;
    for(const side of ['a','b']){
      const school=pair['school'+side.toUpperCase()];
      if(!school)continue;
      const alias=rankText(school),team=rankText(pair[side]);
      if(!Object.hasOwn(schools,alias))schools[alias]=team;
      else if(schools[alias]!==team)schools[alias]=null;
    }
  }
  return {config:{scores,rivals,football,schools},teamKeys};
}
// Pilot estimates reused a guessed draw as both a floor and evidence of
// reach. Keep the dated listing for matching and edits, never that uplift.
// Resolve against the same current catalog as an ordinary map listing.
export function fixtureReference(row,scores={}){
  const {category,name,details}=row;
  if(details?.assumed_reach==null)return {score:Number(row.score),basis:row.basis};
  const group=category==='Special'?'Festival':category;
  const titles=category==='Music'&&details.artist ? [details.artist]
    : [name,details.artist,...(Array.isArray(details.aliases)?details.aliases:[])];
  for(const title of titles){
    if(!title||rankText(title).length<2)continue;
    const k=entityKey(group,title);
    if(!Number.isFinite(scores[k]))continue;
    return {score:scores[k],basis:group+' catalog · '+title,catalogOnly:true,
      artistKey:group==='Music'?k:undefined};
  }
  return {score:categoryDefaults[category]??categoryDefaults.Other,
    basis:category+' baseline · no catalog match',catalogOnly:true};
}

export function buildDailyRules(day,rows,adjustments,polls,teamKeys,scores){
  const fixtures={},edits={},poll={};
  for(const row of rows){
    if(row.day!==day||!row.venue)continue;
    const meta=row.details||{};
    const aliases=Array.isArray(meta.aliases)?meta.aliases:[];
    const teams=[meta.homeAliases,meta.awayAliases].every(Array.isArray)
      ? [meta.homeAliases,meta.awayAliases].map(side=>side.map(rankText).filter(n=>n.length>=2)):null;
    const [city,state]=String(row.city||'').split(',').map(rankText);
    const location=[rankText(row.venue),city,rankText(meta.state||state)].join('|');
    const markets=ticketMarkets.get(location)||[];
    const {score,catalogOnly,artistKey}=fixtureReference(row,scores);
    const rule={
      day,state:rankText(meta.state||state),
      key:eventKey(row.name,row.venue,day),score,catalogOnly,artistKey,teams,
      titles:[...new Set([row.name,meta.artist,...aliases].filter(Boolean).map(rankText))],
      cfp:meta.stage==='First round'&&meta.league==='college-football',
      championship:row.name==='Super Bowl'&&meta.confirmedChampionship===true&&row.category==='Sports'
    };
    for(const [name,market] of [[row.venue,city],...markets]){
      const venue=rankKey(rankText(name));
      (fixtures[venue]??=[]).push({...rule,city:rankText(market)});
    }
  }
  for(const a of adjustments){
    if(a.target_type==='event' && a.day!==day)continue;
    const id=a.target_type==='artist'?entityKey('Music',a.name):eventKey(a.name,a.venue,day);
    edits[id]??={points:a.adjustment,until:Date.parse(a.expires_at),priority:a.priority};
  }
  for(const r of polls)if(teamKeys[r.catalog_id])poll[teamKeys[r.catalog_id]]??=r.value;
  return {fixtures,edits,poll};
}
