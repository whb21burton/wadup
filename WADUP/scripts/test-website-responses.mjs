import assert from 'node:assert/strict';
import { openInferenceLedger } from './website-inference-ledger.mjs';
import { createResponsesInterpreter, readProjectKey } from './website-research-responses.mjs';

const cases=[
  {name:'North Stage',link:'Full concert calendar',page:'<h2>Dec 20, 2026</h2><p>Willow Duo plays at 6 PM. $15 admission, ages 18+.</p><p>Willow Duo plays at 9 PM. $20 admission.</p>',
    expected:['Willow Duo|2026-12-20|18:00|1500|ages 18+','Willow Duo|2026-12-20|21:00|2000']},
  {name:'Dock Hall',link:'Weekly entertainment and specials',page:'<h2>Weekly calendar</h2><p>Dock Trivia is every Wednesday, 7 to 9 PM.</p><p>Early Glass happy hour is Thursdays 4 to 6 PM. $2 off draft beer. Dine-in only.</p>',
    expected:['Dock Trivia|wed|19:00|21:00','Early Glass|thu|16:00|18:00|200|Dine-in only.']},
  {name:'Lantern Hall',link:'Show calendar and changes',page:'<h2>Performance news</h2><p>The Marrow Band show on December 21, 2026 at 8 PM is canceled.</p><p>Open Mic karaoke runs every Saturday at 8 PM.</p>',
    expected:['Marrow Band|2026-12-21|20:00|canceled','Open Mic|sat|20:00']},
];
const [path,projectId]=process.argv.slice(2);
const ledger=openInferenceLedger({path,projectId});
try{
  const interpret=createResponsesInterpreter({apiKey:await readProjectKey(),projectId,ledger,checkActive:async()=>true});
  let passed=0;
  for(const [index,fixture] of cases.entries()){
    const origin=`https://offline-fixture-${index+1}.example`;
    const url=origin+'/';
    const target=origin+'/whats-on';
    const scope={id:`offline-${index+1}`,label:fixture.name,origin,url,time_zone:'America/New_York'};
    const transport={async visitor(_job,requested){
      if(requested===url)return {status:'permitted',html:`<h1>${fixture.name}</h1><nav><a href="/visit">Visitor information</a><a href="/whats-on">${fixture.link}</a></nav>`,
        links:[{href:origin+'/visit',label:'Visitor information'},{href:target,label:fixture.link}]};
      return {status:'permitted',html:requested===target?fixture.page:'<p>Guest information only.</p>',links:[]};
    }};
    const run=await interpret({job:{role:'website_research'},scope,transport,checkedOn:'2026-12-12'});
    const findings=run.result?.findings;
    const items=fields=>fields.filter(value=>value!=null).join('|').replace(/\.$/,'');
    const actual=findings?[
      ...findings.events.map(row=>items([row.title,row.date,row.time,row.price?.lowCents,row.restrictions])),
      ...findings.series.map(row=>items([row.title,row.days.join(','),row.start,row.end,row.discounts[0]?.cents,row.restrictions])),
      ...findings.cancellations.map(row=>items([row.title,row.date,row.time,'canceled'])),
    ]:[];
    const ok=JSON.stringify(actual.sort())===JSON.stringify(fixture.expected.map(row=>row.replace(/\.$/,'')).sort())&&
      !findings.suppressedDuplicates&&!run.result.rejected.length&&run.path[1]?.url===target;
    if(ok)passed++;
    console.log(JSON.stringify({fixture:fixture.name,passed:ok,actual,reason:run.reason,path:run.path,elapsedMs:run.elapsedMs,usage:run.usage}));
    if(ledger.check())break;
  }
  assert.equal(passed,cases.length,'Offline model acceptance failed');
}finally{ledger.close();}
