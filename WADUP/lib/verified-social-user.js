import {socialDevelopmentEnabled} from './social-development';

export async function requireVerifiedSocialUser(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!socialDevelopmentEnabled || process.env.VERCEL_ENV === 'production' || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    res.status(503).json({error: 'An isolated WADUP database is required.'});
    return null;
  }
  const token = /^Bearer (\S+)$/i.exec(req.headers.authorization || '')?.[1];
  if (!token) {
    res.status(401).json({error: 'Sign in to continue.'});
    return null;
  }
  const {supabaseAdmin} = await import('../pages/api/supabase-admin');
  const {data: {user}, error} = await supabaseAdmin.auth.getUser(token);
  if (error || !user) {
    res.status(401).json({error: 'Sign in to continue.'});
    return null;
  }
  if (!user.email_confirmed_at) {
    res.status(403).json({error: 'Confirm your email before making changes.'});
    return null;
  }
  const {data: profile, error: profileError} = await supabaseAdmin.from('profiles').select('is_suspended').eq('id',user.id).single();
  if (profileError || !profile || profile.is_suspended) {
    res.status(403).json({error: 'This account cannot make changes.'});
    return null;
  }
  return {user, supabaseAdmin};
}
