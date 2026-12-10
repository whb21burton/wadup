import {supabaseAdmin} from './supabase-admin';

const devProject='https://abershsbvasnmexgaeje.supabase.co';
const stateCodes={tennessee:'tn',georgia:'ga',alabama:'al','north carolina':'nc'};
const normalize=value=>String(value??'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const venueKey=(name,city,state)=>[normalize(name),normalize(city),stateCodes[normalize(state)]??normalize(state)].join('|');

// pages/api/tm.js — Ticketmaster proxy (server-side, no CORS issues)
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const params = new URLSearchParams(req.query);
  params.set('apikey', process.env.TM_KEY || 'Ahrx6q7enx8cRnx2Vm12Z1Gj1UaDsTeH');

  try {
    const tmRes = await fetch(
      `https://app.ticketmaster.com/discovery/v2/events.json?${params}`
    );
    const data = await tmRes.json();
    if(process.env.NEXT_PUBLIC_SUPABASE_URL===devProject){
      res.setHeader('Cache-Control','no-store');
      const events=data?._embedded?.events;
      if(Array.isArray(events)&&events.length){
        const {data:excluded,error}=await supabaseAdmin.from('venues')
          .select('name,city,state').eq('regional_excluded',true).limit(1000);
        if(error||!Array.isArray(excluded)||excluded.length===1000)
          return res.status(503).json({error:'Event feed unavailable'});
        const keys=new Set(excluded.map(v=>venueKey(v.name,v.city,v.state)));
        data._embedded.events=events.filter(event=>!(event?._embedded?.venues??[]).some(venue=>
          keys.has(venueKey(venue.name,venue.city?.name,venue.state?.stateCode??venue.state?.name))));
        // Preserve provider pagination metadata so clients can still reach
        // subsequent pages containing visible events.
      }
      return res.status(200).json(data);
    }
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=120');
    res.status(200).json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}
