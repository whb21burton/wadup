import {randomUUID} from 'node:crypto';
import {sanitizePhoto} from '../../../lib/sanitize-photo';
import {requireVerifiedSocialUser} from '../../../lib/verified-social-user';

export const config = {api:{bodyParser:{sizeLimit:'3mb'}}};

export default async function handler(req,res) {
  if (!['POST','DELETE'].includes(req.method)) {
    res.setHeader('Allow','POST, DELETE');
    return res.status(405).end();
  }
  const auth = await requireVerifiedSocialUser(req,res);
  if (!auth) return;
  const {user,supabaseAdmin} = auth;
  const {data:current,error:readError} = await supabaseAdmin.from('profiles').select('avatar_path').eq('id',user.id).single();
  if (readError) return res.status(500).json({error:'Could not open your profile.'});
  const bucket = supabaseAdmin.storage.from('profile-avatars');
  let avatar_path = null;
  if (req.method === 'POST') {
    let bytes;
    try { bytes = await sanitizePhoto(req.body?.image); }
    catch { return res.status(400).json({error:'Choose a valid JPEG, PNG, or WebP image under 2 MB.'}); }
    avatar_path = `${user.id}/${randomUUID()}.webp`;
    const {error} = await bucket.upload(avatar_path,bytes,{contentType:'image/webp',cacheControl:'300'});
    if (error) return res.status(500).json({error:'Could not store your profile picture.'});
  }
  const update = supabaseAdmin.from('profiles').update({avatar_path}).eq('id',user.id);
  const matched = current.avatar_path ? update.eq('avatar_path',current.avatar_path) : update.is('avatar_path',null);
  const {data,error} = await matched.select('avatar_path').maybeSingle();
  if (error || !data) {
    if (avatar_path) await bucket.remove([avatar_path]);
    return res.status(error ? 500 : 409).json({error:'Could not save your profile picture. Refresh and try again.'});
  }
  if (current.avatar_path?.startsWith(`${user.id}/`)) await bucket.remove([current.avatar_path]);
  return res.json({avatar_path});
}
