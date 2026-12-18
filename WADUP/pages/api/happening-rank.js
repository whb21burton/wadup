import {getRankDb,rulesForDay} from '../../lib/rank-server';
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  if(req.method!=='GET')return res.status(405).end();
  const {day}=req.query;
  if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||
    new Date(day).toISOString().slice(0,10)!==day||Math.abs(Date.parse(day)-Date.now())>10*86400000)return res.status(400).end();
  try{
    const db=await getRankDb();
    if(!db)return res.status(404).end();
    const config=await rulesForDay(db,day);
    return res.json({enabled:true,day,config});
  }catch{
    return res.status(503).json({enabled:false,error:'Rankings are temporarily unavailable.'});
  }
}
