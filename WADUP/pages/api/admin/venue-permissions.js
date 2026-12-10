import {importedCorrectionsEnabled} from '../../../lib/imported-calendar';
import {isIsolatedSocialDatabase} from '../../../lib/social-development';
import {canManageVerifiedSchedule,hasLegacyScheduleAccess} from '../../../lib/business-schedule-access';
import {schedulePolicyDate} from '../../../lib/schedule-publication';
import {supabaseAdmin} from '../supabase-admin';
import {canEditVenueFromProfile,requireAdmin} from './_authAdmin';
import {canAccessCity} from '../../../lib/admin';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 const token=(req.headers.authorization||'').split(' ').pop();
 if(!token)return res.status(401).json({canManage:false});
 const {data:{user},error}=await supabaseAdmin.auth.getUser(token);
 if(error||!user)return res.status(401).json({canManage:false});
 const {data:venue}=await supabaseAdmin.from('venues').select('owner_id,city').eq('id',req.query.venueId).maybeSingle();
 if(!venue)return res.status(404).json({canManage:false});
 const admin=await requireAdmin(req);
 const adminAccess=!!(admin&&canAccessCity(admin.adminRole,venue.city));
 const publicationPolicy=isIsolatedSocialDatabase(process.env.NEXT_PUBLIC_SUPABASE_URL)
   ? schedulePolicyDate(process.env.WADUP_SCHEDULE_POLICY_START) : null;
 const canManage=venue.owner_id===user.id||adminAccess;
 const canManageSchedule=adminAccess||hasLegacyScheduleAccess(user,venue,publicationPolicy)||
   await canManageVerifiedSchedule(supabaseAdmin,user,req.query.venueId);
 const canCorrectImportedEvent=importedCorrectionsEnabled && !!publicationPolicy &&
   await canManageVerifiedSchedule(supabaseAdmin,user,req.query.venueId,['owner']);
 return res.json({canManage,canManageSchedule,canCorrectImportedEvent,canEditVenue:await canEditVenueFromProfile(admin)});
}