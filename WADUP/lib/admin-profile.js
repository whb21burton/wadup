// Presence and evidence are different dimensions. No network, writes or scheduling.
export const labels={name:'Business name',classification:'Classification',address:'Street address',coordinates:'Coordinates',phone:'Phone',website:'Official website',hours:'Operating hours',kitchen:'Kitchen hours',bar:'Bar hours',happy:'Happy hours',specials:'Food and drink specials',recurring:'Recurring entertainment',events:'Upcoming events',tickets:'Ticket destinations'};
export const states=['missing','partial','recorded','verified','stale','conflicting','unavailable','not applicable','unknown applicability'];
export const day=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const values=a=>a.filter(x=>typeof x==='string'&&x.trim());
const date=x=>x?.slice(0,10);
const age=(today,then)=>(Date.parse(today)-Date.parse(then))/86400000;
const durations={address:90,coordinates:90,phone:30,website:30,hours:30,kitchen:30,bar:30,events:7,tickets:7};
const entertainment=['live_music','game_night','trivia','karaoke','themed_party','special_event','watch_party','comedy'];
const brief=s=>s?.slice(0,5);
function describe(item){
  const when=item.date||[(item.ordinals||[]).length?'Week '+item.ordinals.join('/'):(item.interval>1?'Every '+item.interval+' weeks':'Weekly'),
    (item.weekdays||[]).map(d=>day[d]).join('/'),item.from&&'from '+item.from,item.through&&'until '+item.through].filter(Boolean).join(' ');
  const price=item.cents!=null?'$'+(item.cents/100).toFixed(2):item.pct!=null?item.pct+'% off':null;
  return [item.title,when,[brief(item.start),brief(item.end)].filter(Boolean).join('–'),price,item.details,
    Object.keys(item.overrides||{}).length?'Exceptions on file. Check individual dates.':null].filter(Boolean).join(' · ');
}
const normalize=s=>String(s??'').trim().toLowerCase();
export function profileAudit(base,d,local,county='Unassigned'){
  const today=local.slice(0,10),categories=new Set([base.category,...(base.categories||[])]),night=categories.has('nightlife'),
    dining=categories.has('restaurant')||categories.has('coffee'),host=categories.has('events')||categories.has('sports');
  const fields={};
  function field(key,weight,lines,options={}){
    const list=values(lines),proof=d.proofs?.[key];
    const scoped=proof?.venueId===base.id&&proof?.citation&&proof?.explicit&&proof.checked<=today;
    let checked=date(options.checked||d.confirmed?.[key]);
    if(!(age(today,checked)>=0))checked=null;
    let status=list.length?'recorded':weight?'missing':options.irrelevant?'not applicable':'unknown applicability';
    if(list.length&&checked&&options.covered!==false)status=age(today,checked)>=(durations[key]||90)?'stale':'verified';
    if(options.partial&&list.length&&status!=='stale')status='partial';
    if(scoped&&proof.state==='unavailable'&&!list.length&&proof.until>today){status='unavailable';checked=proof.checked}
    if(options.conflict||(scoped&&proof.state==='conflicting')||(scoped&&list.length&&proof.state==='unavailable'&&proof.until>today))status='conflicting';
    fields[key]={status,lines:list,checked,weight:status==='unavailable'?0:weight};
  }
  field('name',3,[base.name]);
  field('classification',3,[[base.category,d.subcategory].filter(Boolean).join(' / ')],{partial:!d.subcategory&&!categories.has('must-see')&&!host});
  field('address',6,[d.address]);
  field('coordinates',5,[Number.isFinite(base.lat)&&Number.isFinite(base.lng)&&Math.abs(base.lat)<=90&&Math.abs(base.lng)<=180&&(base.lat||base.lng)?base.lat+', '+base.lng:null]);
  field('phone',4,[d.phone]);
  field('website',6,[d.website]);
  const owner=Array.isArray(d.ownerHours)?d.ownerHours:[],regular=Array.isArray(d.hours?.weekly)?d.hours.weekly:[],
    periods=d.periods||[],weekly=[],kitchen=[],bar=[];
  let conflict=false,days=0;
  day.forEach((label,i)=>{
    const fromRows=periods.filter(p=>p[0]===i&&p[1]&&p[2]).map(p=>brief(p[1])+'–'+brief(p[2])).join(', ');
    const v=[owner[i],regular[i],fromRows].find(x=>typeof x==='string'&&x.trim()&&!/^(unknown|hours unavailable|not provided|unconfirmed)$/i.test(x.trim()));
    if(!v)return;
    if(owner[i]&&regular[i]&&normalize(owner[i])!==normalize(regular[i]))conflict=true;
    if(fromRows&&/closed/i.test(v))conflict=true;
    days++;
    const parts=v.split(/\s*[·;]\s*/);
    for(const part of parts){
      const isKitchen=/\bkitchen\b/i.test(part),isBar=/\bbar\b/i.test(part);
      if(isKitchen)kitchen.push(label+' '+part);
      if(isBar)bar.push(label+' '+part);
      if(!isKitchen&&!isBar)weekly.push(label+' '+part);
    }
  });
  const dated=Object.entries(d.hours?.exceptions||{}).filter(([k,v])=>k>=today&&typeof v==='string'&&v.trim()).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+' '+v);
  field('hours',host?5:10,[...weekly,...dated],{partial:days<7||new Set(weekly.map(s=>s.slice(0,3))).size<7,conflict});
  field('kitchen',0,kitchen,{irrelevant:!dining&&!night});
  field('bar',0,bar,{irrelevant:!dining&&!night});
  const items=(d.schedule||[]).filter(i=>(!i.through||i.through>=today)&&(!i.date||i.date>today||(i.date===today&&(!i.end||i.end>local.slice(11)))));
  function schedule(key,weight,items,extras=[],irrelevant=false){
    const dates=values(items.map(i=>date(i.checked))).sort();
    field(key,weight,[...items.map(describe),...extras],{checked:dates.at(-1),covered:!extras.length&&dates.length===items.length&&!dates.some(d=>age(today,d)<0),irrelevant});
    if(dates.length&&age(today,dates[0])>=90&&fields[key].status==='verified')fields[key].status='stale';
  }
  schedule('happy',night?5:0,items.filter(i=>i.kind==='happy_hour'),periods.filter(p=>p[5]&&p[3]&&p[4]).map(p=>day[p[0]]+' '+brief(p[3])+'–'+brief(p[4])),!night&&!dining);
  schedule('specials',0,items.filter(i=>i.kind==='food_special'),[],!night&&!dining);
  schedule('recurring',night||host?7:0,items.filter(i=>i.repeat==='weekly'&&entertainment.includes(i.kind)),(d.weekly||[]).filter(r=>entertainment.includes(r[0])).map(r=>[r[0],day[r[1]],brief(r[2]),brief(r[3])].filter(Boolean).join(' ')));
  const events=(d.events||[]).filter(e=>e.start?.length===10?e.start>=today:(e.end||e.start)?.slice(0,16)>=local);
  const slots=new Set(),unique=events.filter(e=>{
    const k=normalize(e.title)+'|'+e.start.slice(0,16)+'|'+(e.ticket||'');
    if(slots.has(k))return false;
    slots.add(k);return true;
  });
  const ticketed=unique.filter(e=>e.ticket),requires=unique.filter(e=>e.requiresTicket===true&&!e.free);
  const oneOff=items.filter(i=>i.date&&entertainment.includes(i.kind));
  const bad=unique.filter(e=>e.linkConflict||ticketed.some(x=>x.start.slice(0,16)===e.start.slice(0,16)&&normalize(x.title)===normalize(e.title)&&e.ticket&&x.ticket!==e.ticket));
  const eventText=e=>e.start.replace('T',' ').slice(0,16)+' · '+e.title;
  field('events',host?9:0,[...unique.map(eventText),...oneOff.map(describe)],{checked:unique.map(e=>date(e.checked)).filter(Boolean).sort().at(-1),covered:!oneOff.length&&unique.every(e=>e.checked)});
  field('tickets',requires.length?5:0,ticketed.filter(e=>!bad.includes(e)).map(e=>eventText(e)+' · '+e.ticket),{partial:requires.some(e=>!e.ticket),irrelevant:!host&&!requires.length,conflict:!!bad.length});
  const entries=Object.entries(fields);
  const missing=entries.filter(([,f])=>['missing','partial'].includes(f.status)).map(([k])=>k);
  const gap=entries.filter(([,f])=>f.weight&&['missing','partial','stale','conflicting'].includes(f.status)).sort((a,b)=>b[1].weight-a[1].weight)[0]?.[0];
  const score=Math.round(100*entries.reduce((n,[,f])=>n+f.weight*(['verified','recorded'].includes(f.status)?1:['partial','stale'].includes(f.status)?0.5:0),0)/entries.reduce((n,[,f])=>n+f.weight,0));
  const flags=base.research?.evidence_flags||[];
  const blocked=flags.includes('restricted');
  const contested=flags.includes('conflicting')||entries.some(([,f])=>f.status==='conflicting');
  const eligibility=blocked?'Restricted evidence · check permitted alternatives':d.bindings?'Source bound · verify scope, policy and budget before use':'Manual review · no research binding';
  const action=contested?'Resolve conflicting evidence':d.protected?'Review protected business information':gap?'Check '+labels[gap].toLowerCase():base.research?.recheck_on<=today?'Reverify due evidence':entries.some(([,f])=>f.status==='recorded')?'Confirm undated information':'Maintain current evidence';
  const last=entries.map(([,f])=>f.checked).filter(Boolean).sort().at(-1)||null;
  return {fields,score,missing,last,eligibility,action,county,subcategory:d.subcategory,contested,bound:!!d.bindings};
}

export function matchAudit(a,{county,band,field,status,q},name){
  if(county&&a.county!==county||band&&Math.min(3,Math.floor(a.score/25))!==Number(band)||q&&!normalize(name).includes(normalize(q)))return false;
  if(field&&!a.missing.includes(field))return false;
  return !status||(status==='conflicting'&&a.contested)||Object.values(a.fields).some(f=>f.status===status);
}
