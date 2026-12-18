import {rankKey, rankText, eventKey} from './happening-rank.js';
const entityKey=(group,title)=>rankKey(group+'|'+rankText(title));
export function buildLookup(rows, pairs){
  const scores={},rivals={},teamKeys={};
  for(const [id,name,category,series,score] of rows){
    const group=series==='Event type'?'Type':category;
    const k=entityKey(group,name);
    if(series==='College football')teamKeys[id]=k;
    if(rankText(name).length<2 || name==='Super Bowl')continue;
    scores[k]=Math.max(scores[k]??0,Number(score));
  }
  for(const pair of pairs){
    rivals[rankKey([pair.a,pair.b].map(rankText).sort().join('|'))]=pair.bonus;
  }
  return {config:{scores,rivals},teamKeys};
}
export function buildDailyRules(day,rows,adjustments,polls,teamKeys){
  const fixtures={},edits={},poll={};
  for(const row of rows){
    if(row.day!==day||!row.venue)continue;
    const meta=row.details||{};
    const aliases=Array.isArray(meta.aliases)?meta.aliases:[];
    const teams=[meta.homeAliases,meta.awayAliases].every(Array.isArray)
      ? [meta.homeAliases,meta.awayAliases].map(side=>side.map(rankText).filter(n=>n.length>=2)):null;
    const venue=rankKey(rankText(row.venue));
    (fixtures[venue]??=[]).push({
      day,city:rankText(row.city?.split(',')[0]),
      key:eventKey(row.name,row.venue,day),score:Number(row.score),teams,
      titles:[...new Set([row.name,meta.artist,...aliases].filter(Boolean).map(rankText))],
      cfp:meta.stage==='First round'&&meta.league==='college-football',
      championship:row.name==='Super Bowl'&&meta.confirmedChampionship===true&&row.category==='Sports'
    });
  }
  for(const a of adjustments){
    if(a.target_type==='event' && a.day!==day)continue;
    const id=a.target_type==='artist'?entityKey('Music',a.name):eventKey(a.name,a.venue,day);
    edits[id]??={points:a.adjustment,until:Date.parse(a.expires_at),priority:a.priority};
  }
  for(const r of polls)if(teamKeys[r.catalog_id])poll[teamKeys[r.catalog_id]]??=r.value;
  return {fixtures,edits,poll};
}
