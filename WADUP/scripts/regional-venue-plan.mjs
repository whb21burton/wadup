import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';

// Read-only planner. Inputs are a pinned Overture Places NDJSON extract and an
// operator-provided snapshot of public venue identities. This script has no network
// or database client and produces proposals, never writes venues.
const [extractPath,inventoryPath,receiptPath,out,release,asOf]=process.argv.slice(2);
if(!extractPath||!inventoryPath||!receiptPath||!out||
  !/^\d{4}-\d\d-\d\d\.\d+$/.test(release)||!/^\d{4}-\d\d-\d\d$/.test(asOf)||!Number.isFinite(Date.parse(asOf)))
  throw Error('Usage: node regional-venue-plan.mjs places.ndjson inventory.json pilot-manifest.json output-dir release as-of-date');
const start=performance.now();
const {production,development}=JSON.parse(readFileSync(inventoryPath,'utf8'));
const receipts=JSON.parse(readFileSync(receiptPath,'utf8'));
const places=readFileSync(extractPath,'utf8').trim().split(/\r?\n/).map(JSON.parse);
const endDate=Date.parse(asOf+'T23:59:59Z');
const DAY=86_400_000;
const licenses={'CDLA-Permissive-2.0':'https://cdla.dev/permissive-2-0/','CC0-1.0':'https://creativecommons.org/publicdomain/zero/1.0/'};
const clean=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f’']/g,'').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim();
const nameKey=s=>clean(s).replace(/^the /,'').replace(/\bnorth shore\b/g,'northshore');
const abbr={boulevard:'blvd',avenue:'ave',street:'st',road:'rd',drive:'dr',lane:'ln',parkway:'pkwy',place:'pl',highway:'hwy',north:'n',south:'s',east:'e',west:'w',third:'3rd',fourth:'4th'};
function address(s){
  return clean(String(s||'').split(',')[0]).split(' ').map(w=>abbr[w]||w).join(' ')
    .replace(/\b(suite|unit|ste)\b.*/,'').trim();
}
const unit=s=>String(s||'').toLowerCase().match(/(?:#|\b(?:ste|suite|unit)\s+)\s*([a-z0-9-]+)/i)?.[1]??'';
const coords=v=>[Number(v.lat),Number(v.lon??v.lng)];
function distance(a,b){
  const [x,y]=coords(a),[u,v]=coords(b);
  if(a.lat==null||(a.lon??a.lng)==null||b.lat==null||(b.lon??b.lng)==null||![x,y,u,v].every(Number.isFinite))return Infinity;
  const rad=Math.PI/180;
  return 6371008.8*Math.hypot((x-u)*rad,(y-v)*rad*Math.cos((x+u)*rad/2));
}
function index(items,key){
  const map=new Map();
  for(const x of items){
    const k=key(x);
    if(k)map.set(k,[...(map.get(k)||[]),x]);
  }
  return map;
}
function bucket(place){
  const h=place.taxonomy?.hierarchy||[];
  const t=place.taxonomy?.primary||place.basic_category||'';
  if(h.includes('nightlife_venue')||h.includes('alcoholic_beverage_venue')||t==='bar_and_grill_restaurant')return 'nightlife';
  if(/coffee|tea_house|tea_room/.test(t))return 'coffee';
  if(h.includes('restaurant')||h.includes('casual_eatery'))return 'restaurant';
  if(h[0]==='shopping')return 'shopping';
  if(h.includes('park')||h.includes('recreational_trail_or_path')||/preserve|trailhead|campground|viewpoint|nature_reserve|rock_climbing_spot/.test(t))return 'outdoors';
  if(h.includes('stadium_arena')||h.includes('sport_field')||h.includes('sport_league'))return 'sports';
  if(h.includes('performing_arts_venue')||h.includes('event_venue'))return 'events';
  if(h.includes('historic_site')||h.includes('memorial_site')||/museum|aquarium|zoo/.test(t))return 'must-see';
  if(h.includes('amusement_attraction')||h.includes('gaming_venue')||h.includes('sport_or_fitness_facility')||h.includes('movie_theater'))return 'activities';
  return 'other';
}
function classification(place,category){
  const t=place.taxonomy?.primary||'';
  if(category==='outdoors'){
    if(t==='dog_park')return 'Dog Park';
    if(/hiking_trail|trailhead/.test(t))return 'Hiking Trail';
    if(/nature_reserve|preserve/.test(t))return 'Nature Preserve';
    if(t.includes('park'))return 'Park';
  }
  if(category==='activities'){
    if(t==='bowling_alley')return 'Bowling';
    if(t==='golf_course')return 'Golf';
    if(t.includes('disc_golf'))return 'Disc Golf';
    if(t.includes('pickleball'))return 'Pickleball';
    return 'Games & Entertainment';
  }
  if(category==='nightlife'){
    const tabs={sports_bar:'Sports Bar',brewery:'Brewery',dance_club:'Dance Club',karaoke_venue:'Karaoke Bar',speakeasy:'Speakeasy'};
    return tabs[t]||null;
  }
  if(category==='restaurant'){
    const types={mexican_restaurant:'Mexican',thai_restaurant:'Asian',chinese_restaurant:'Asian',japanese_restaurant:'Asian',
      sushi_restaurant:'Asian',asian_restaurant:'Asian',barbecue_restaurant:'BBQ',pizza_restaurant:'Pizza',italian_restaurant:'Italian/Greek',
      breakfast_and_brunch_restaurant:'Breakfast',burger_restaurant:'Burgers',steakhouse:'Steakhouse',seafood_restaurant:'Seafood',
      american_restaurant:'American',southern_american_restaurant:'Southern'};
    return types[t]||null;
  }
  return null;
}
function compatible(previous,place){
  const current=bucket(place),t=place.taxonomy?.primary||'';
  if(previous===current)return true;
  if(previous==='must-see')return ['must-see','outdoors','activities'].includes(current)&&!/gym|training/.test(t);
  if(previous==='activities')return current==='must-see'&&/museum|aquarium|zoo/.test(t);
  if(previous==='events')return current==='sports'&&/stadium|arena/.test(t);
  if(previous==='nightlife')return current==='activities'&&/pool|billiards/.test(t);
  if(previous==='outdoors')return current==='must-see'&&/historic|monument/.test(t);
  return false;
}
function licensed(place){
  const sources=place.sources||[];
  return sources.filter(s=>!s.property).length===1&&sources.every(s=>Object.hasOwn(licenses,s.license));
}
function freshOpen(place){
  const status=place.sources?.find(s=>s.property==='/properties/operating_status');
  const updated=Date.parse(status?.update_time||'');
  return place.operating_status==='open'&&Number.isFinite(updated)&&updated<=endDate&&endDate-updated<=180*DAY;
}
const prodNames=index(production,v=>nameKey(v.name));
const devNames=index(development,v=>nameKey(v.name));
const sourceNames=index(places,v=>nameKey(v.name));
const byAddress=index([...production,...development],v=>address(v.address));
const devIds=new Set(development.map(x=>x.id));
const knownAliases=new Set((receipts.aliasReview||[]).filter(v=>v.status.startsWith('Same location')).map(v=>v.productionUuid));
const distinctBranches=new Set((receipts.aliasReview||[]).filter(v=>v.status.startsWith('Different location')).map(v=>v.productionUuid));
const reviewerExclusions=new Set((receipts.discoveryExclusions||[]).map(x=>nameKey(x.name)));
const receiptsBySource=new Set((receipts.pilot||[]).map(v=>v.overture?.id).filter(Boolean));
const usedSources=new Set(receiptsBySource);
const ranks=new Set(development.filter(v=>Number.isInteger(v.admin_rank_number)&&v.admin_rank_number>0).map(v=>v.category+'/'+v.admin_rank_number));
const eventRanks=new Set(development.map(v=>v.event_rank).filter(n=>Number.isInteger(n)&&n>0&&n<999));
const group=arr=>Object.fromEntries([...arr.reduce((m,v)=>m.set(v,1+(m.get(v)||0)),new Map())].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])));
const street=v=>v.addresses?.find(a=>a.freeform)?.freeform||'';
const closeName=(a,b)=>{
  const s=nameKey(a),t=nameKey(b);
  if(s===t)return true;
  const [short,long]=s.length<t.length?[s,t]:[t,s];
  return short.length>=8&&short.split(' ').length>=2&&long.startsWith(short+' ');
};
const differentUnit=(a,b)=>unit(a)&&unit(b)&&unit(a)!==unit(b);
function restoration(){
  const ready=[],held=[];
  for(const old of production){
    if(devIds.has(old.id))continue;
    const hold=(reason,provider=null)=>held.push({id:old.id,name:old.name,category:old.category,reason,sourceId:provider?.id??null});
    if(knownAliases.has(old.id)){hold('Confirmed alias already represented');continue;}
    const possible=sourceNames.get(nameKey(old.name))||[];
    const sameStreet=possible.filter(p=>address(old.address)&&address(old.address)===address(street(p))&&!differentUnit(old.address,street(p))&&distance(old,p)<=160);
    const nearby=possible.filter(p=>distance(old,p)<=65);
    const branchChoices=sameStreet.length?sameStreet:nearby;
    if(!branchChoices.length){hold('No strong branch match');continue;}
    if(branchChoices.length!==1){hold('Multiple provider records at target branch');continue;}
    const p=branchChoices[0];
    if(usedSources.has(p.id)){hold('Source record already represented',p);continue;}
    if((devNames.get(nameKey(old.name))||[]).some(x=>!distinctBranches.has(old.id)||distance(x,p)<=160)||
       (prodNames.get(nameKey(old.name))||[]).some(x=>x.id!==old.id&&distance(x,p)<=120)||
       development.some(x=>closeName(x.name,p.name)&&distance(x,p)<=100)||
       (byAddress.get(address(street(p)))||[]).some(x=>x.id!==old.id&&closeName(x.name,p.name)&&!differentUnit(x.address,street(p))&&distance(x,p)<=160)){
      hold('Possible duplicate or alias',p);continue;
    }
    const a=p.addresses?.find(v=>v.freeform);
    const state=a?.region?.replace(/^US-/,'');
    if(!a?.freeform||!a.locality||a.country!=='US'||!/^[A-Z]{2}$/.test(state||'')||
       !/^[0-9]/.test(a.freeform)|| (old.state&&clean(old.state)!==clean(state))){
      hold('Address or state is incomplete or conflicting',p);continue;
    }
    const primary=p.taxonomy?.primary||p.basic_category;
    if(!compatible(old.category,p)||/skate_park|skating_rink/.test(primary||'')&&old.category==='outdoors'&&/trailhead|state park/i.test(old.name)){
      hold('Category needs independent review',p);continue;
    }
    if(!licensed(p)){hold('License needs separate review',p);continue;}
    if(!freshOpen(p)){hold('Closure status unknown, stale, or closed',p);continue;}
    if(p.confidence<.85||!Number.isFinite(p.confidence)){hold('Low source confidence',p);continue;}
    const sameAddress=address(old.address)===address(a.freeform);
    if(!sameAddress){hold('Strong point match with a different street address',p);continue;}
    const rankKey=old.category+'/'+old.admin_rank_number;
    const rank=Number.isInteger(old.admin_rank_number)&&old.admin_rank_number>0&&!ranks.has(rankKey)?old.admin_rank_number:null;
    if(rank)ranks.add(rankKey);
    const eventRank=old.category==='events'&&Number.isInteger(old.event_rank)&&old.event_rank>0&&old.event_rank<999&&!eventRanks.has(old.event_rank)?old.event_rank:999;
    if(eventRank<999)eventRanks.add(eventRank);
    const manual=Array.isArray(old.custom_subcategories)?old.custom_subcategories.filter(x=>typeof x==='string'&&x.trim()):[];
    const tags=[...new Set([...manual,classification(p,old.category)].filter(Boolean))];
    const row={id:old.id,name:p.name,category:old.category,categories:Array.isArray(old.categories)&&old.categories.includes(old.category)?old.categories:[old.category],
      subcategory:tags[0]||null,subcategories:tags,custom_subcategories:manual,address:a.freeform,city:a.locality,state,lat:p.lat,lng:p.lon,
      custom_emoji:old.custom_emoji||null,admin_rank_number:rank,event_rank:eventRank,is_hidden:false,is_private:false};
    usedSources.add(p.id);
    ready.push({row,sourceId:p.id,release,confidence:p.confidence,
      licenses:[...new Set(p.sources.map(s=>s.license))].map(s=>licenses[s]),
      evidence:p.sources.map(({property,dataset,record_id,license,update_time})=>({property,dataset,record_id,license,update_time})),
      keptAppFields:['id','category','categories',...(row.custom_emoji?['custom_emoji']:[]),...(rank?['admin_rank_number']:[]),...(manual.length?['custom_subcategories']:[])],
      heldAdminRank:old.admin_rank_number!=null&&!rank?old.admin_rank_number:null,
      heldAdminRating:old.admin_rating??null, distanceMeters:Math.round(distance(old,p))});
  }
  return {ready,held};
}
const priorities=new Set(['restaurant','nightlife','activities','outdoors','events']);
const known=[...production,...development];
const repeatBrands=/laredo taco|speedy cafe|papa john|waffle house|salsarita|subway|mcdonald|taco bell|burger king|chick fil a|sonic drive|dunkin|starbucks|little caesars|pizza hut|domino|arbys|jersey mike|wendys|dairy queen|bojangles|zaxby|popeyes|hardee|cracker barrel|applebee|wingstop|panda express|golden corral|dennys|ihop|krystal|culver|firehouse subs|marcos pizza|penn station|jimmy john|smoothie king|tropical smoothie|dave and buster|texas roadhouse|country inn|hampton inn|holiday inn|best western|comfort inn|radisson|marriott|raise the roost|amc northgate/i;
const relevantActivity=/bowling|skating|climbing|arcade|amusement|escape|cinema|movie_theater|disc_golf|pickleball|miniature_golf|golf_course|pool_billiard|laser_tag|kart|water_park/;
function discovery(){
  const results=[],rejected=[];
  for(const p of places){
    const category=bucket(p),t=p.taxonomy?.primary||'';
    const reject=r=>rejected.push(r);
    if(!priorities.has(category)||!p.name){reject('outside priority categories');continue;}
    if(reviewerExclusions.has(nameKey(p.name))){reject('reviewer excluded private or unsuitable venue');continue;}
    if(repeatBrands.test(clean(p.name))||category==='activities'&&!relevantActivity.test(t)||
      category==='outdoors'&&/private|preschool|campground|playground/i.test(p.name+' '+t)||
      category==='events'&&/hotel|\binn\b|college department|high school|church|worship|wedding chapel/i.test(clean(p.name))){
      reject('chain, private facility, or low relevance');continue;
    }
    if(/^(gym|fitness_trainer|fitness_studio|fast_food_restaurant|ice_cream_shop|preschool|massage|personal_training|private_club|sport_or_fitness_facility|casual_eatery)$/.test(t)){reject('broad or irrelevant category');continue;}
    if(!licensed(p)){reject('license requires review');continue;}
    if(!freshOpen(p)||p.confidence<.93){reject('weak confidence, closed, or stale');continue;}
    const a=p.addresses?.find(x=>x.country==='US'&&x.freeform&&x.locality);
    const reference=p.websites?.find(v=>/^https?:\/\//i.test(v)&&!/(?:rb\.gy|bit\.ly|goo\.gl|linktr\.ee|jany\.io|gotparks\.com)\//i.test(v));
    if(!a||!/^[0-9]/.test(a.freeform)||!reference){reject('needs street and operator site');continue;}
    if(usedSources.has(p.id)||(sourceNames.get(nameKey(p.name))||[]).some(x=>x.id!==p.id&&distance(x,p)<=120)||
      (prodNames.get(nameKey(p.name))||[]).length||(devNames.get(nameKey(p.name))||[]).length||
      (byAddress.get(address(a.freeform))||[]).some(x=>!differentUnit(x.address,a.freeform))||
      known.some(x=>closeName(x.name,p.name)&&distance(x,p)<=(category==='outdoors'?2500:120))){reject('possible existing venue, branch, or address');continue;}
    results.push({id:p.id,name:p.name,category,subcategory:classification(p,category),taxonomy:t,address:a.freeform,city:a.locality,
      lat:p.lat,lng:p.lon,reference,license:[...new Set(p.sources.map(s=>s.license))].map(s=>licenses[s]),confidence:p.confidence});
  }
  return {pool:results,rejected:group(rejected)};
}
const {ready,held}=restoration();
const next=discovery();
const shortlist=[];
for(const [category,count] of [['restaurant',5],['nightlife',4],['activities',4],['outdoors',4],['events',3]]){
  const options=next.pool.filter(v=>v.category===category).sort((a,b)=>b.confidence-a.confidence||a.name.localeCompare(b.name));
  for(const option of options){
    if(shortlist.filter(v=>v.category===category).length>=count)break;
    if(shortlist.some(v=>nameKey(v.name)===nameKey(option.name)||address(v.address)===address(option.address)))continue;
    shortlist.push({...option,status:'review only: verify operator site, local relevance, and current hours'});
  }
}
mkdirSync(out,{recursive:true});
writeFileSync(join(out,'Restoration-proposal.json'),JSON.stringify({release,asOf,ready,held},null,2)+'\n');
writeFileSync(join(out,'Discovery-proposal.json'),JSON.stringify({release,asOf,status:'review only',poolByCategory:group(next.pool.map(v=>v.category)),rejections:next.rejected,shortlist},null,2)+'\n');
const summary={records:places.length,mappedPreviouslyCounted:places.filter(v=>v.name&&bucket(v)!=='other'&&!['closed','permanently_closed','temporarily_closed'].includes(v.operating_status)).length,ready:group(ready.map(v=>v.row.category)),held:group(held.map(v=>v.reason)),
 discovery:group(next.pool.map(v=>v.category)),proposed:group(shortlist.map(v=>v.category)),processingMs:Math.round(performance.now()-start)};
writeFileSync(join(out,'Plan-summary.json'),JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify(summary,null,2));
