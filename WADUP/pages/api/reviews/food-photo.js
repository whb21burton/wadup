import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {sanitizePhoto,foodPhotoFingerprints} from '../../../lib/sanitize-photo';
import {requireVerifiedSocialUser} from '../../../lib/verified-social-user';

const id = z.uuid();
export const config = {api:{bodyParser:{sizeLimit:'3mb'}}};

export default async function handler(req,res) {
  if (!['POST','DELETE'].includes(req.method)) {
    res.setHeader('Allow','POST, DELETE');
    return res.status(405).end();
  }
  const auth = await requireVerifiedSocialUser(req,res);
  if (!auth) return;
  const {user,supabaseAdmin} = auth;
  const target = id.safeParse(req.body?.ratingId);
  if (!target.success) return res.status(400).json({error:'Choose a food rating.'});
  const bucket = supabaseAdmin.storage.from('food-rating-photos');
  if (req.method === 'DELETE') {
    const {data:role,error:roleError} = await supabaseAdmin.from('admin_roles').select('role').eq('user_id',user.id).maybeSingle();
    if (roleError || role?.role !== 'super_admin') return res.status(403).json({error:'Moderation access is required.'});
    const {data:targetRating}=await supabaseAdmin.from('rating_visits').select('user_id,specialty').eq('id',target.data).maybeSingle();
    const {data:oldPath,error} = await supabaseAdmin.rpc('wadup_invalidate_food_photo',{target:target.data});
    if (error) return res.status(500).json({error:'Could not invalidate the photo.'});
    if (oldPath) await bucket.remove([oldPath]);
    if (targetRating) await supabaseAdmin.rpc('wadup_refresh_member_ratings',{member:targetRating.user_id,food:targetRating.specialty});
    return res.json({photo_path:null});
  }
  const {data:rating} = await supabaseAdmin.from('rating_visits').select('id,specialty,imported')
    .eq('id',target.data).eq('user_id',user.id).maybeSingle();
  if (!rating?.specialty || rating.imported) return res.status(404).json({error:'Your food rating was not found.'});
  let bytes,hashes;
  try {
    bytes = await sanitizePhoto(req.body?.image);
    hashes = await foodPhotoFingerprints(bytes);
  } catch {
    return res.status(400).json({error:'Choose a valid JPEG, PNG, or WebP image under 2 MB.'});
  }
  const path = `${user.id}/${randomUUID()}.webp`;
  const upload = await bucket.upload(path,bytes,{contentType:'image/webp',cacheControl:'300'});
  if (upload.error) return res.status(500).json({error:'Could not upload the photo.'});
  const {data:previous,error} = await supabaseAdmin.rpc('wadup_attach_food_photo',{
    member:user.id,target:target.data,photo_fingerprint:hashes.fingerprint,photo_similarity:hashes.similarity,object_path:path,
  });
  if (error) {
    await bucket.remove([path]);
    return res.status(error.code==='22023' ? 422 : 500).json({
      error:error.code==='22023' ? error.message : 'Could not add the photo to your rating.',
    });
  }
  if (previous?.startsWith(user.id+'/')) await bucket.remove([previous]);
  await supabaseAdmin.rpc('wadup_refresh_member_ratings',{member:user.id,food:rating.specialty});
  return res.json({photo_path:path});
}
