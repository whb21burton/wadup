const PRODUCTION_SUPABASE = 'lnuzfkcugoyhsfzrvyrv.supabase.co';

export function isIsolatedSocialDatabase(value) {
  try {
    const url = new URL(value);
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/') return false;
    if (url.protocol === 'http:') return ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
    return url.protocol === 'https:' && /^[a-z0-9]+\.supabase\.co$/.test(url.hostname) &&
      url.hostname !== PRODUCTION_SUPABASE;
  } catch {
    return false;
  }
}

const database = process.env.NEXT_PUBLIC_SUPABASE_URL;
const isolated = isIsolatedSocialDatabase(database);
export const profileDevelopmentEnabled = (isolated || database === `https://${PRODUCTION_SUPABASE}`) &&
  (process.env.NEXT_PUBLIC_WADUP_PROFILE === '1' || (isolated &&
    process.env.NEXT_PUBLIC_WADUP_PROFILE === undefined && process.env.NEXT_PUBLIC_WADUP_SOCIAL === '1'));
export const socialDevelopmentEnabled = profileDevelopmentEnabled && process.env.NEXT_PUBLIC_WADUP_SOCIAL === '1';
