// This module deliberately has no access to likes, views, check-ins, paid
// promotion or business reviews. The caller filters the schedule and viewport.
export function rankText(value) {
  return String(value ?? '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/[’']/g,'').replace(/&/g,' and ').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
// Compact deterministic lookup key, not an authorization mechanism.
export function rankKey(input){
  let a=2166136261,b=5381;
  for(let i=0;i<input.length;i++){
    a=Math.imul(a^input.charCodeAt(i),16777619);
    b=Math.imul(b,33)^input.charCodeAt(i);
  }
  return (a>>>0).toString(36)+(b>>>0).toString(36).padStart(7,'0');
}
export const categoryDefaults={Sports:55,Comedy:52,Theater:53,Music:51,Other:48};
const bounded=n=>Math.max(0,Math.min(99.8,n));
const key=(type,name)=>rankKey(type+'|'+rankText(name));
export const eventKey=(name,venue,day)=>rankKey(JSON.stringify([day,rankText(venue),rankText(name)]));
const otherBilling=/\b(tribute|impersonator|watch party|watchparty|viewing party|listening party|look alike|cover band|karaoke|sing along|dance party|afterparty|after party|pre party|tailgate|screening|tributes|fan party|auditions?|tributes?|themed|parking|shuttle|vip upgrade|tribute to|livestream|trivia)\b/;
function contains(text,name) {return name.length>=2 && (' '+text+' ').includes(' '+name+' ');}
function getFixture(e,config,day){
  const name=rankText(e.name),venue=rankText(e.venueName),city=rankText(e.city),state=rankText(e.state);
  if(!venue)return;
  for(const f of config.fixtures?.[rankKey(venue)]||[]){
    if(f.day!==day || (f.city&&city&&f.city!==city))continue;
    if(f.state?.length===2 && state.length===2 && state!==f.state)continue;
    if(f.teams && f.teams.every(side=>side.some(alias=>contains(name,alias))))return f;
    if(f.titles.some(t=>t===name || (t.length>=7 && name.startsWith(t+' '))))return f;
    if(f.cfp && /^(?:\d{4} )?(?:college football playoff|cfp) (?:first round|round 1)$/.test(name))return f;
  }
}
function scoreHappening(e,day,config,now){
  const name=rankText(e.name),desc=rankText([e.category,e.genre,e.subGenre,e.event_type].join(' '));
  const secondary=otherBilling.test(name),fixture=secondary?null:getFixture(e,config,day);
  const lookup=(type,title)=>config.scores?.[key(type,title)];
  const sport=/\b(sports?|football|basketball|baseball|hockey)\b/.test(desc)||/\b(vs|versus)\b/.test(name);
  const theatre=/\b(theater|theatre|musical|broadway)\b/.test(desc);
  const comedy=/\b(comedy|comedian)\b/.test(desc);
  const isMusic=/\b(music|concert|live music|rock|pop|jazz|country|dj)\b/.test(desc);
  const head=String(e.name).split(/\s*(?:[:|–—]| - | feat\.? | featuring | with | w\/ )\s*/i)[0];
  let score=secondary?45:fixture?.score;
  // A catalog-backed fixture has already resolved its performer. A tour
  // subtitle or an unrelated artist sharing a play's title must not replace it.
  let artistKey=fixture?.artistKey;
  if(!secondary&&!fixture?.catalogOnly){
    if(!sport&&!theatre&&!comedy){
      for(const n of [e.performer,e.name,head]){
        if(!n||rankText(n).length<2)continue;
        const value=lookup('Music',n);
        if(value!==undefined && (isMusic || e.performer || rankText(n).length>=5)){
          artistKey=key('Music',n);score=Math.max(score??0,value);break;
        }
      }
    }
    if(score==null){
      const type=sport?'Sports':comedy?'Comedy':theatre?'Theater':null;
      if(type)score=lookup(type,e.name)??lookup(type,head);
      if(!sport)score??=lookup('Festival',e.name)??lookup('Festival',head);
      if(sport){
        const otherSport=/\b(basketball|baseball|softball|hockey|soccer|volleyball|lacrosse|wrestling)\b/.test(desc+' '+name);
        const football=!otherSport && /\b(football|cfp)\b/.test(desc+' '+name);
        const sides=String(e.name).split(/\s+(?:vs?\.?|versus|at|@)\s+/i).map(side=>{
          const title=rankText(side);
          if(!football)return title;
          const team=title.replace(/ football$/,'');
          return config.schools?.[team]||team;
        });
        if(sides.length===2){
          const keys=sides.map(n=>key('Sports',n));
          const college=!otherSport && keys.every(k=>config.football?.[k]!=null);
          const [a,b]=college?keys.map(k=>config.football[k]):sides.map(n=>lookup('Sports',n));
          if(a!=null&&b!=null){
            const pair=rankKey(sides.map(rankText).sort().join('|'));
            const rival=college?config.rivals?.[pair]||0:0;
            const ranks=keys.map(k=>college?config.poll?.[k]||99:99);
            const tier=Math.max(...ranks);
            const q=.6*Math.max(a,b)+.4*Math.min(a,b);
            const p=ranks.reduce((s,r)=>s+Math.max(0,26-r),0)/50;
            score=Math.max(Math.min(90,q+rival+4*p),tier<=10?(tier<=5?92:86)+2.4*p+.025*q+.08*rival:0);
          }
        }
      }
    }
  }
  score??=lookup('Type',e.name)??categoryDefaults[sport?'Sports':comedy?'Comedy':theatre?'Theater':isMusic?'Music':'Other'];
  const adjust=(base,k)=>{
    const rule=config.edits?.[k];
    return rule && rule.until>now ? (rule.priority?99.9:bounded(base+rule.points)):base;
  };
  if(artistKey)score=adjust(score,artistKey);
  const id=eventKey(e.name,e.venueName,day);
  const exact=fixture?.key;
  if(fixture?.championship)return 100;
  return adjust(score,config.edits?.[id]?id:(exact||id));
}
export function rankHappenings(entries,{day,national=false,config={},now=Date.now()}={}){
  const out=new Map(),used=new Set(),bills=new Set(),rows=[];
  for(const e of entries){
    if(!e.name || e.canceled || e.cancelled || (e.day||e.dateStr)!==day)continue;
    const score=scoreHappening(e,day,config,now);
    const venue=rankText(e.venueName);
    const place=venue?venue+'|'+e.lat+'|'+e.lng:'id|'+(e.venueId||e.id);
    const title=rankText(e.name);
    rows.push({e,score,place,title,stable:JSON.stringify([title,place,e.id])});
  }
  rows.sort((a,b)=>b.score-a.score||a.stable.localeCompare(b.stable));
  for(const {e,score,place,title} of rows){
    const ref=e.venueId?'venue|'+e.venueId:null;
    if(used.has(place)||(ref&&used.has(ref))||(national&&bills.has(title)))continue;
    used.add(place);if(ref)used.add(ref);bills.add(title);
    out.set(e,{rank:out.size+1,score,name:e.name});
    if(out.size===5)break;
  }
  return out;
}
