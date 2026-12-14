import { supabaseAdmin } from '../supabase-admin';
import { requireAdmin, canEditVenueFromProfile } from './_authAdmin';
import { discoveryReviewDevUrl } from '../../../lib/discovery-review';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  if (req.headers.host !== 'dev.wadup.app' || !discoveryReviewDevUrl(process.env.NEXT_PUBLIC_SUPABASE_URL)) {
    return res.status(404).end();
  }
  try {
    const auth = await requireAdmin(req);
    if (!await canEditVenueFromProfile(auth)) return res.status(403).json({ error: 'Super admin access required' });
    const { data, error } = await supabaseAdmin.rpc('wadup_discovery_map_review', { p_actor: auth.user.id });
    if (error?.code === '42501') return res.status(403).json({ error: 'Super admin access required' });
    if (error) return res.status(503).json({ error: 'The discovery review is temporarily unavailable.' });
    const venues = data ?? [];
    if (req.query.summary === '1') {
      return res.json({ count: venues.length,
        propertyCount: venues.filter(venue => venue.location_accuracy === 'property verified').length,
        accessCount: venues.filter(venue => venue.location_accuracy === 'entrance verified').length });
    }
    return res.json({ venues });
  } catch {
    return res.status(503).json({ error: 'The discovery review is temporarily unavailable.' });
  }
}
