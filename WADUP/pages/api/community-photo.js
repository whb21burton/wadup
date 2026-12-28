import {supabaseAdmin} from './supabase-admin';
import {requireAdmin,canEditVenueFromProfile} from './admin/_authAdmin';
import {cleanPhoto} from '../../lib/contribution57.cjs';
export const config={api:{bodyParser:{sizeLimit:'4mb'}}};
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(x);
export default async function handler(req,res){
 res.setHeader('Cache-Control','private,no-store');
 if(process.env.NEXT_PUBLIC_SUPABASE_URL!=='https://abershsbvasnmexgaeje.supabase.co'||req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))return res.status(404).end();
 try{
  const {venue,action,photo,image,consent}=req.body;
  if(!uuid(venue)||!['list','report','submit','remove','approve'].includes(action)||(!['list','submit'].includes(action)&&!uuid(photo)))return res.status(400).end();
  let user=null, moderator=false;
  if(req.headers.authorization){
   const {data,error}=await supabaseAdmin.auth.getUser(req.headers.authorization.replace(/^Bearer /i,''));
   if(error||!data.user?.email_confirmed_at)return res.status(401).end();
   user=data.user.id;
   const {data:profile}=await supabaseAdmin.from('profiles').select('is_suspended').eq('id',user).single();
   if(profile?.is_suspended!==false)return res.status(403).end();
   if(['list','approve','remove'].includes(action))moderator=await canEditVenueFromProfile(await requireAdmin(req));
  }
  if(action!=='list'&&!user)return res.status(401).end();
  if(action==='submit'&&consent!==true)return res.status(400).end();
  // Older clients cannot display attribution. Return only ordinary submissions to them.
  const payload=action==='submit'?await cleanPhoto(image):action==='list'&&req.body.credits===1?(req.body.shareAlike===1?'credits69':'credits62'):null;
  const {data,error}=await supabaseAdmin.rpc('wadup_contribution57',{v:venue,u:user,action,photo:photo||null,moderator,payload});
  if(error)throw Error();
  res.json({items:action==='list'?data:[],moderator});
 }catch{return res.status(422).end();}
}
