import {businessDevelopmentEnabled} from '../../../lib/business-development';
import {supabaseAdmin} from '../supabase-admin';

export default async function handler(req,res) {
  if (!businessDevelopmentEnabled || process.env.VERCEL_ENV==='production') return res.status(404).end();
  if (req.method!=='GET') {
    res.setHeader('Allow','GET');
    return res.status(405).end();
  }
  const {data,error}=await supabaseAdmin.from('food_specialties').select('id,label').order('label');
  if (error) return res.status(503).json({error:'Food categories are unavailable.'});
  return res.status(200).json({categories:data});
}
