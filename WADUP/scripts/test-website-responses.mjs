import assert from 'node:assert/strict';
import { openInferenceLedger } from './website-inference-ledger.mjs';
import { createResponsesInterpreter, readProjectKey } from './website-research-responses.mjs';

const cases=[
  {name:'North Stage',link:'Full concert calendar',page:'<h2>Dec 20, 2026</h2><p>Willow Duo plays at 6 PM. $15 admission, ages 18+. <a href="https://www.ticketmaster.com/event/FIXTUREONE">Tickets for the 6 PM show</a>.</p><p>Willow Duo plays at 9 PM. $20 admission. <a href="https://www.ticketmaster.com/event/FIXTURETWO">Tickets for the 9 PM show</a>.</p>',
    expected:['Willow Duo|2026-12-20|18:00|1500|USD|ages 18+|https://www.ticketmaster.com/event/FIXTUREONE','Willow Duo|2026-12-20|21:00|2000|USD|https://www.ticketmaster.com/event/FIXTURETWO']},
  {name:'Dock Hall',link:'Weekly entertainment and specials',page:'<h2>Weekly calendar</h2><h3>Dock Trivia</h3><p>Trivia every Wednesday, 7 to 9 PM.</p><h3>Early Glass</h3><p>Happy hour every Thursday, 4 to 6 PM. $2 off draft beer. Dine-in only.</p>',
    expected:['Dock Trivia|trivia|wed|19:00|21:00','Early Glass|happy_hour|thu|16:00|18:00|200|dine-in only']},
  {name:'Lantern Hall',link:'Show calendar and changes',page:'<h2>Performance news</h2><h3>The Marrow Band</h3><p>December 21, 2026 at 8 PM: canceled.</p><h3>Open Mic</h3><p>Karaoke every Saturday at 8 PM.</p>',
    expected:['The Marrow Band|2026-12-21|20:00|canceled','Open Mic|karaoke|sat|20:00']},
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
    const items=fields=>fields.filter(value=>value!=null).join('|');
    const restriction=value=>value?.replace(/[.!]$/,'').toLowerCase();
    const actual=findings?[
      ...findings.events.map(row=>items([row.title,row.date,row.time,row.price?.lowCents,row.price?.currency,restriction(row.restrictions),row.ticketUrl])),
      ...findings.series.map(row=>items([row.title,row.kind,row.days.join(','),row.start,row.end,row.discounts[0]?.cents,restriction(row.restrictions)])),
      ...findings.cancellations.map(row=>items([row.title,row.date,row.time,'canceled'])),
    ]:[];
    const ok=JSON.stringify(actual.sort())===JSON.stringify([...fixture.expected].sort())&&
      run.result.citations.length===fixture.expected.length&&
      !findings.suppressedDuplicates&&!run.result.rejected.length&&run.path[1]?.url===target;
    if(ok)passed++;
    console.log(JSON.stringify({fixture:fixture.name,passed:ok,actual,reason:run.reason,providerRejection:run.providerRejection,acceptedCitations:run.result?.citations.length??0,path:run.path,elapsedMs:run.elapsedMs,usage:run.usage}));
    if(ledger.check())break;
  }
  assert.equal(passed,cases.length,'Offline model acceptance failed');
}finally{ledger.close();}
