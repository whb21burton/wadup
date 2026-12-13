import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {businessListingEnabled} from '../../../lib/business-development';
import {businessVenueDate} from '../../../lib/business-dashboard';
import {businessAmenities,businessLinks,businessMediaBucket,businessMediaSlots} from '../../../lib/business-listing';
import {requireVerifiedSocialUser} from '../../../lib/verified-social-user';
import {sanitizePhoto} from '../../../lib/sanitize-photo';
import {supabaseAdmin} from '../supabase-admin';

export const config={api:{bodyParser:{sizeLimit:'3mb'}}};
const target=z.uuid();
const revision=z.number().int().min(0);
const shortText=z.string().trim().max(200);
const note=z.string().trim().min(5).max(500);
const category=z.enum(['restaurant','nightlife','events','sports','activities','must-see']);
const links=z.union([
  z.literal(''),
  z.url({protocol:/^https$/}).max(400).refine(value=>{
    const url=new URL(value);
    return !url.username && !url.password;
  },'Use a public HTTPS link.'),
]);
const mediaSlot=z.enum(Object.keys(businessMediaSlots));
const closure=z.object({start:z.iso.date(),end:z.iso.date(),note:shortText}).strict()
  .refine(value=>value.start<=value.end,'Closure ends before it starts.');
const content=z.object({
  description:z.string().trim().max(2500), phone:z.string().trim().max(35).regex(/^[0-9+(). x-]*$/i),
  ...Object.fromEntries(Object.keys(businessLinks).map(field=>[field,links])),
  hours:z.array(shortText).length(7),
  holidays:z.array(z.object({date:z.iso.date(),hours:shortText.min(1)}).strict()).max(20)
    .refine(rows=>new Set(rows.map(row=>row.date)).size===rows.length,'Use each holiday date once.'),
  closure:closure.nullable(),
  amenities:z.array(z.enum(Object.keys(businessAmenities))).max(Object.keys(businessAmenities).length)
    .refine(values=>new Set(values).size===values.length,'Choose each amenity once.'),
}).strict();
const identity=z.object({
  name:z.string().trim().min(1).max(140),address:z.string().trim().min(1).max(220),
  lat:z.number().min(-90).max(90),lng:z.number().min(-180).max(180),
  categories:z.array(category).min(1).max(4).refine(values=>new Set(values).size===values.length&&values.filter(category=>category!=='must-see').length<=3),
}).strict();
const request=(action,fields={})=>z.object({action:z.literal(action),target,...fields}).strict();
const input=z.discriminatedUnion('action',[
  request('manage'),request('publish',{revision,content}),request('request_identity',{changes:identity}),
  request('approve_identity',{request_id:z.uuid(),reason:note}),
  request('reject_identity',{request_id:z.uuid(),reason:note}),
  request('restore',{revision,change_id:z.uuid()}),
  request('restore_identity',{change_id:z.uuid()}),
  request('respond',{target_kind:z.enum(['legacy','visit']),target_id:z.uuid(),content:z.string().trim().min(1).max(2000)}),
  request('report',{target_kind:z.enum(['legacy','visit','photo']),target_id:z.uuid(),reason:note}),
  request('upload',{revision,slot:mediaSlot,image:z.string().max(2800000)}),
  request('remove_media',{revision,slot:mediaSlot,path:z.string().max(120).optional()}),
]);

function rpc(client, actor, operation, venue, details={}) {
  return client.rpc('wadup_business_listing',{actor,operation,target:venue,details});
}

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if (!businessListingEnabled) return res.status(404).end();
  if (req.method==='GET') {
    const parsed=target.safeParse(req.query.venue);
    if (!parsed.success) return res.status(400).json({error:'Choose a location.'});
    const {data,error}=await rpc(supabaseAdmin,null,'public',parsed.data);
    if (error && error.code!=='P0002') return res.status(503).json({error:'Listing details are unavailable.'});
    if (!data) return res.status(200).json({result:null});
    const {lat,lng,content:details,responses}=data;
    const today=businessVenueDate({lat,lng});
    const publicDetails=details && {...details,
      closure:today && details.closure?.end < today ? null : details.closure,
      holidays:details.holidays?.filter(holiday=>!today||holiday.date>=today),
    };
    return res.status(200).json({result:{content:publicDetails,responses}});
  }
  if (req.method!=='POST') {
    res.setHeader('Allow','GET, POST');
    return res.status(405).end();
  }
  const auth=await requireVerifiedSocialUser(req,res);
  if (!auth) return;
  const parsed=input.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({error:'Check the listing fields and try again.'});
  const {action,target:venue,...details}=parsed.data;
  const actor=auth.user.id;
  if(action==='request_identity'&&details.changes.categories.includes('must-see')){
    const {data}=await auth.supabaseAdmin.from('venues').select('category,categories').eq('id',venue).maybeSingle();
    if(!data||(data.category!=='must-see'&&!data.categories?.includes('must-see'))){
      return res.status(422).json({error:'Must-See inclusion is reviewed separately by a WADUP super administrator.'});
    }
  }
  let result;
  if (action==='upload') {
    const access=await rpc(auth.supabaseAdmin,actor,'manage',venue);
    if (!access.data?.admin_access && !['owner','manager'].includes(access.data?.member_role)) {
      return res.status(403).json({error:'A location owner, manager, or super administrator is required.'});
    }
    if (access.data.revision!==details.revision) return res.status(409).json({error:'Reload the listing before uploading.'});
    let bytes;
    try { bytes=await sanitizePhoto(details.image,details.slot==='logo'?512:1600); }
    catch { return res.status(400).json({error:'Choose a valid JPEG, PNG, or WebP image under 2 MB.'}); }
    const bucket=auth.supabaseAdmin.storage.from(businessMediaBucket);
    const path=`${venue}/${randomUUID()}.webp`;
    const upload=await bucket.upload(path,bytes,{contentType:'image/webp',cacheControl:'300'});
    if (upload.error) return res.status(503).json({error:'The photo could not be uploaded.'});
    result=await rpc(auth.supabaseAdmin,actor,'attach_media',venue,{revision:details.revision,slot:details.slot,path});
    if (result.error) await bucket.remove([path]);
  } else {
    result=await rpc(auth.supabaseAdmin,actor,action,venue,details);
  }
  const {data,error}=result;
  const status={42501:403,P0002:404,22023:422,40001:409,23505:409}[error?.code];
  if (status) return res.status(status).json({error:error.code==='23505'?'A change is already awaiting review.':error.message});
  if (error) return res.status(503).json({error:'Business listing details are unavailable.'});
  return res.status(200).json({result:data});
}
