import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {businessDevelopmentEnabled} from '../../../lib/business-development';
import {businessMediaBucket} from '../../../lib/business-listing';
import {requireVerifiedSocialUser} from '../../../lib/verified-social-user';
import {sanitizePhoto,foodPhotoFingerprints} from '../../../lib/sanitize-photo';
import {supabaseAdmin} from '../supabase-admin';

export const config={api:{bodyParser:{sizeLimit:'3mb'}}};
const target=z.uuid();
const name=z.string().trim().min(1).max(120).regex(/[\p{L}\p{N}]/u);
const category=z.string().trim().min(1).max(60);
const price=z.number().int().min(0).max(1000000).nullable();
const description=z.string().trim().max(1000);
const image=z.string().max(2800000);
const form={name,description,price_cents:price};
const request=(action,fields={})=>z.object({action:z.literal(action),target,...fields}).strict();
const input=z.discriminatedUnion('action',[
  request('manage'),request('add',{...form,category}),
  request('edit',{...form,dish_id:target}),
  request('archive',{dish_id:target}),request('restore',{dish_id:target}),
  request('accept',{suggestion_id:target}),
  request('match',{suggestion_id:target,dish_id:target}),
  request('dismiss',{suggestion_id:target}),
  request('set_policy',{minimum_unique_raters:z.number().int().min(2).max(10000).nullable()}),
  request('photo',{dish_id:target,image}),
  request('rate',{category,dish_id:target.nullable(),unlisted_name:name.optional(),
    score:z.number().min(1).max(10),comment:z.string().trim().max(4000),image:image.optional()}),
]);

const menu=(admin,actor,operation,venue,details={})=>admin.rpc('wadup_menu_command',{
  actor,operation,target:venue,details,
});

async function uploadImage(admin,bucketName,path,input,maxSize) {
  const bytes=await sanitizePhoto(input,maxSize);
  const fingerprints=await foodPhotoFingerprints(bytes);
  const bucket=admin.storage.from(bucketName);
  const {error}=await bucket.upload(path,bytes,{contentType:'image/webp',cacheControl:'300'});
  if (error) throw new Error('This image could not be uploaded.');
  return {bucket,...fingerprints};
}

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if (!businessDevelopmentEnabled || process.env.VERCEL_ENV==='production') return res.status(404).end();
  if (req.method==='GET') {
    const parsed=target.safeParse(req.query.venue);
    if (!parsed.success) return res.status(400).json({error:'Choose a location.'});
    const {data,error}=await menu(supabaseAdmin,null,'public',parsed.data);
    if (error) return res.status(error.code==='P0002'?404:503).json({error:'The menu is unavailable.'});
    return res.status(200).json({result:data});
  }
  if (req.method!=='POST') {
    res.setHeader('Allow','GET, POST');
    return res.status(405).end();
  }
  const auth=await requireVerifiedSocialUser(req,res);
  if (!auth) return;
  const parsed=input.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({error:'Check the menu or rating fields and try again.'});
  const {action,target:venue,...details}=parsed.data;
  const actor=auth.user.id;
  const admin=auth.supabaseAdmin;
  let result;
  let uploaded;
  let path;
  if (action==='photo'||action==='rate') {
    try {
      if (action==='photo') {
        const access=await menu(admin,actor,'manage',venue);
        if (!access.data?.can_edit || !access.data.dishes.some(dish=>dish.id===details.dish_id)) {
          return res.status(403).json({error:'A location owner or manager is required.'});
        }
        path=`${venue}/${randomUUID()}.webp`;
        uploaded=await uploadImage(admin,businessMediaBucket,path,details.image,1200);
        result=await menu(admin,actor,'attach_photo',venue,{dish_id:details.dish_id,path});
      } else {
        let photo=null;
        if (details.image) {
          path=`${actor}/${randomUUID()}.webp`;
          uploaded=await uploadImage(admin,'food-rating-photos',path,details.image,512);
          photo={path,fingerprint:uploaded.fingerprint,similarity:uploaded.similarity};
        }
        result=await admin.rpc('wadup_rate_menu_dish',{
          member:actor,target:venue,food:details.category,item_id:details.dish_id,
          unlisted_name:details.unlisted_name ?? null,rating:details.score,comment:details.comment || null,photo,
        });
      }
    } catch {
      if (uploaded) await uploaded.bucket.remove([path]);
      return res.status(400).json({error:'Choose a valid JPEG, PNG or WebP under 2 MB.'});
    }
  } else {
    result=await menu(admin,actor,action,venue,details);
  }
  const {data,error}=result;
  if (uploaded && error) await uploaded.bucket.remove([path]);
  if (uploaded && data?.previous_photo?.startsWith(`${action==='photo'?venue:actor}/`)) {
    await uploaded.bucket.remove([data.previous_photo]);
  }
  if (!error && action==='rate' && details.image && details.comment) {
    await admin.rpc('wadup_refresh_member_ratings',{member:actor,food:details.category});
  }
  const status={42501:403,P0002:404,22023:422,23505:409}[error?.code];
  if (status) return res.status(status).json({error:error.code==='23505'?'A menu item with this name already exists in the category.':error.message});
  if (error) return res.status(503).json({error:'The menu could not be updated.'});
  return res.status(200).json({result:data});
}
