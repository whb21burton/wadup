import {supabaseAdmin} from './supabase-admin';

const devProject='https://abershsbvasnmexgaeje.supabase.co';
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
        const named=events.flatMap((event,index)=>(event?._embedded?.venues??[]).map(venue=>({
          index,name:venue.name,city:venue.city?.name,state:venue.state?.stateCode??venue.state?.name,
        })));
        const hidden=new Set();
        for(let offset=0;offset<named.length;offset+=250){
          const {data,error}=await supabaseAdmin.rpc('wadup_regional_hidden_provider_rows',{p_rows:named.slice(offset,offset+250)});
          if(error||!Array.isArray(data))return res.status(503).json({error:'Event feed unavailable'});
          for(const index of data)hidden.add(index);
        }
        data._embedded.events=events.filter((_,index)=>!hidden.has(index));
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
