import {visibleEvent} from './event-visibility.mjs';
import { EVENT_VENUES } from './event-venues.js';
import { localIsoDate } from './data.js';
import { protectedTicketPreview, ticketStatus, ticketDestination } from './ticket-quality.js';

export const signalVenue = EVENT_VENUES.find(v => v.id === 'chattanooga-the-signal');
export function previewEnabled() {
  if (typeof window === 'undefined') return false;
  const {hostname,search} = window.location;
  return process.env.NEXT_PUBLIC_SUPABASE_URL === 'https://abershsbvasnmexgaeje.supabase.co' &&
    (hostname === 'localhost' || hostname === 'dev.wadup.app' || hostname.endsWith('.vercel.app')) &&
    new URLSearchParams(search).get('tmPreview') === 'signal';
}

export async function readCatalog(from,to,bounds,request=fetch){
  const [south,north,west,east]=bounds;
  const seen=new Map();
  let page=0;
  do {
    const params=new URLSearchParams({from,to,page:String(page)});
    if(north-south<10)params.set('near',[south,north,west,east].join(','));
    const response=await request('/api/dev-ticket-events?'+params);
    if(!response.ok)throw Error('Ticket catalog unavailable');
    const data=await response.json();
    if(!Array.isArray(data.rows)||data.next!==null&&data.next!==page+1)throw Error('Invalid catalog page');
    for(const row of data.rows){
      if(row.tm_id&&row.name?.trim()&&row.lat!=null&&row.lng!=null&&
         row.lat>=south&&row.lat<=north&&row.lng>=west&&row.lng<=east)
        seen.set(row.tm_id,{...row,devCatalog:true,url:ticketStatus(row)==='dead'?'':ticketDestination(row.url)||''});
    }
    page=data.next;
  }while(page!==null);
  return [...seen.values()].filter(visibleEvent);
}

// These cache-shaped records never enter Supabase or a provider API.
export function signalFixtures(day) {
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) return [];
  const v = signalVenue;
  return [
    ['early','Juniper Sound','18:30:00','$25'],
    ['late','Juniper Sound','21:00:00','$35'],
    ['sold','Blue Ridge Echoes','20:00:00',''],
    ['tbd',Number(day.slice(-2))%2?'Riverlight Sessions':'Riverlight Acoustic','',''],
  ].map(([slot,title,time,price]) => ({
    tm_id: 'sample-' + day + '-' + slot, name:'[TEST] ' + title,
    date_str: day, time_str: time, price, venue_name:v.name, city:v.city, state:v.state,
    address:v.location.address, lat:v.location.lat, lng:v.location.lng,
    cat:'events',segment:'Music',genre:'Rock', url:'', image_url:'',
    sampleSlot:slot
  }));
}
export function sampleDestination(id) {
  if (!/^sample-\d{4}-\d\d-\d\d-(early|late)$/.test(id)) return null;
  return '/ticket-preview?show=' + id;
}
export function sampleLabel(slot) {
  return slot === 'sold' ? 'Sold out' : slot === 'tbd' ? 'Tickets pending' : '';
}

export function regionalBounds(lat,lng) {
  const dx=75/(69*Math.max(.01,Math.abs(Math.cos(lat*Math.PI/180))));
  return [lat-1.1,lat+1.1,lng-dx,lng+dx];
}
export function inRadius(row,lat,lng) {
  const rad=Math.PI/180;
  const h=Math.sin((row.lat-lat)*rad/2)**2 +
    Math.cos(lat*rad)*Math.cos(row.lat*rad)*Math.sin((row.lng-lng)*rad/2)**2;
  return h<=Math.sin(75/(2*3958.8))**2;
}

// RLS remains in force. Never query the provider from a visitor's browser.
export async function cachedEvents(client,fromDay,toDay,bounds,preview=false) {
  const [south,north,west,east]=bounds;
  if (preview) {
    const sample=[];
    const date=new Date(fromDay+'T12:00:00');
    for (let i=0;i<3 && localIsoDate(date)<=toDay;i++,date.setDate(date.getDate()+1))
      sample.push(...signalFixtures(localIsoDate(date)));
    return sample.filter(visibleEvent);
  }
  if(protectedTicketPreview()){
    if(typeof window==='undefined'||window.location.hostname!=='dev.wadup.app')return [];
    return readCatalog(fromDay,toDay,bounds);
  }
  const seen=new Map();
  const page=400;
  for (let start=0;;start+=page) {
    const {data,error}=await client.from('tm_events_cache')
      .select('tm_id,name,segment,genre,sub_genre,cat,sport_emoji,date_str,time_str,lat,lng,venue_name,city,state,address,price,url,image_url,ticket_verification')
      .gte('date_str',fromDay).lte('date_str',toDay)
      .gte('lat',south).lte('lat',north).gte('lng',west).lte('lng',east)
      .order('date_str').order('tm_id').range(start,start+page-1);
    if (error || !Array.isArray(data)) throw new Error('Ticket cache unavailable');
    const before=seen.size;
    for(const row of data) {
      if (!row.tm_id || !row.name?.trim() || row.lat==null || row.lng==null ||
          !Number.isFinite(+row.lat) || !Number.isFinite(+row.lng)) continue;
      seen.set(row.tm_id,{...row,url:ticketStatus(row)==='dead'?'':ticketDestination(row.url)||''});
    }
    if(data.length<page) break;
    if(seen.size===before) throw new Error('Ticket cache pagination stalled');
  }
  return [...seen.values()].filter(visibleEvent);
}
