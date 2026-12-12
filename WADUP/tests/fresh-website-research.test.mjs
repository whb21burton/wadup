import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collectVenueResearch} from '../lib/fresh-website-research.js';
import {navigateVenueWebsite} from '../lib/website-navigation.js';

const root='https://venue.example';
const schedule='https://calendar.example/venue/live';
const venue={id:'pilot',timeZone:'America/New_York',officialHosts:['venue.example'],aliases:['Pilot']};
const embedded={
  access:'permitted',format:'ical',channel:'embedded',
  body:['BEGIN:VCALENDAR','BEGIN:VEVENT','SUMMARY:Test jazz','DTSTART;TZID=America/New_York:20261211T193000',
    'DTEND;TZID=America/New_York:20261211T210000','END:VEVENT','END:VCALENDAR'].join('\r\n'),
};
const directory={
  [root+'/']:{status:'permitted',links:[{label:'Cleveland',href:'/cleveland'},{label:'Dunlap',href:'/dunlap'}]},
  [root+'/cleveland']:{status:'permitted',branchVerified:true,links:[
    {label:'Reservations',href:'/book'},{label:'Calendar widget',href:schedule,channel:'embedded'},
    {label:'FAQ',href:'/faq'},{label:'External Event',href:'https://external.example/events'}]},
  [root+'/faq']:{status:'permitted',document:{access:'permitted',format:'notes',channel:'site',observations:[]}},
  [schedule]:{status:'permitted',document:embedded},
};
const nav={homepage:root+'/',location:'Cleveland',allowedOrigins:[root,'https://calendar.example'],visit:async url=>directory[url],
  lessons:[{strategy:'check_embeds'},{strategy:'check_faq'}],maxPages:4};

test('baseline identifies a branch within the existing behavior',async()=>{
 const result=await navigateVenueWebsite(nav);
 assert.equal(result.branch,root+'/cleveland');
 assert.equal(result.paths.length,2);
 assert.deepEqual(result.documents,[]);
});
test('fresh supervised acquisition follows an approved calendar after branch verification',async()=>{
 const result=await collectVenueResearch({...nav,venue,checkedOn:'2026-12-09'});
 assert.equal(result.branch,root+'/cleveland');
 assert.ok(result.paths.some(page=>page.url===schedule));
 assert.ok(!result.paths.some(page=>page.url.includes('external')||page.url.endsWith('dunlap')));
 assert.deepEqual(result.findings.events.map(event=>[event.title,event.date,event.time]),[['Test jazz','2026-12-11','19:30']]);
});
test('unapproved documents never enter the normalizer when collected after identity',async()=>{
 const result=await collectVenueResearch({...nav,venue,checkedOn:'2026-12-09',visit:async url=>
  url===schedule?{status:'permitted',document:{...embedded,access:'restricted'}}:directory[url]});
 assert.equal(result.findings.events.length,0);
});


test('a verified branch uses its remaining request for the full calendar before an individual showtime',async()=>{
 const branch=root+'/chattanooga';
 const calendar=branch+'/music';
 const trace=await navigateVenueWebsite({homepage:branch,location:'Chattanooga',allowedOrigins:[root],maxPages:2,
   collectAfterBranch:true,visit:async url=>url===branch?{status:'permitted',branchVerified:true,links:[
     {label:'Jan 2',href:calendar+'/alex-christy-1227'},
     {label:'Dec 11',href:calendar+'/jason-lyles-duo'},
     {label:'View Full Calendar',href:calendar},
   ]}:{status:'held',reason:'daily_cap'}});
 assert.deepEqual(trace.paths.map(({url})=>url),[branch,calendar]);
 assert.equal(trace.paths[1].reason,'daily_cap');
});

test('a verified branch can reach dining hours without promoting a phone or ticket window',async()=>{
 const home=root+'/branch';
 const hours=root+'/visit/location';
 const reported=[];
 const visits={
   [home]:{status:'permitted',branchVerified:true,links:[
     {label:'Hours',href:'/phone-hours'},
     {label:'Box office hours',href:'/visit/tickets'},
     {label:'Hours & Location',href:'/visit/location'},
     {label:'Contact',href:'/contact'},
   ]},
   [hours]:{status:'permitted',document:{access:'permitted',format:'notes',channel:'site',observations:[]}},
 };
 const result=await navigateVenueWebsite({homepage:home,location:'Chattanooga',allowedOrigins:[root],maxPages:2,
   collectAfterBranch:true,visit:async url=>{reported.push(url);return visits[url];}});
 assert.deepEqual(reported,[home,hours]);
 assert.deepEqual(result.documents.map(doc=>doc.url),[hours]);
});

test('bare calendar routes and event-list labels beat dated cards in unfamiliar layouts',async()=>{
  for(const path of ['/live-music','/events/list','/concert-schedule']){
    const current=root+'/chattanooga';
    const trace=await navigateVenueWebsite({homepage:current,location:'Chattanooga',
      allowedOrigins:[root],maxPages:2,collectAfterBranch:true,
      visit:async url=>url===current?{status:'permitted',branchVerified:true,links:[
        {label:'Jan 2',href:'/events/a-show'},
        {label:'View details',href:'/events/a-second-show'},
        {label:'See what is on',href:path},
      ]}:{status:'permitted'}});
    assert.deepEqual(trace.paths.map(item=>item.url),[current,root+path]);
  }
});
