// pages/api/reviews/submit.js — POST { venue_id, overall_rating, subcategory_ratings, content }
// Replaces the old direct client-side `supabase.from('reviews').insert(...)`
// call (components/WriteReviewModal.js used to do this itself) so the
// category validation and the weighted-rating recalculation can both happen
// server-side, atomically with the write, rather than trusting the client.
import { supabaseAdmin } from '../supabase-admin';
import { recalculateVenueRating } from '../../../lib/rankings';
import { z } from 'zod';
import { EXPERIENCE_SCOPES } from '../../../lib/experience-categories';
import { profileDevelopmentEnabled } from '../../../lib/social-development';
import { requireVerifiedSocialUser } from '../../../lib/verified-social-user';

const score = z.number().min(1).max(10);
const visit = z.object({
  venue_id:z.uuid(),kind:z.enum(['restaurant','bar','experience']),
  experience_scope:z.enum(EXPERIENCE_SCOPES).optional(),
  overall_rating:score.nullable(),
  subcategory_ratings:z.record(z.string().max(40),score),
  content:z.string().trim().max(4000).nullable(),
}).strict();

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (profileDevelopmentEnabled) {
    const auth = await requireVerifiedSocialUser(req,res);
    if (!auth) return;
    const input = visit.safeParse(req.body);
    if (!input.success) return res.status(400).json({error:'Choose a valid venue and rating.'});
    const {venue_id,kind,overall_rating,subcategory_ratings,content,experience_scope} = input.data;
    if(kind==='experience'){
      if(!experience_scope||overall_rating===null||content||Object.keys(subcategory_ratings).length){
        return res.status(400).json({error:'Choose an experience and one overall experience score.'});
      }
      const {error}=await auth.supabaseAdmin.rpc('wadup_rate_experience',{
        actor_id:auth.user.id,target:venue_id,rating_scope:experience_scope,rating:overall_rating,
      });
      if(error?.code==='22023')return res.status(422).json({error:error.message});
      if(error?.code==='42501')return res.status(403).json({error:error.message});
      if(error?.code==='P0002')return res.status(404).json({error:'Venue not found'});
      if(error)return res.status(500).json({error:'Could not save this experience rating.'});
      return res.status(200).json({success:true});
    }
    if(experience_scope)return res.status(400).json({error:'Invalid experience scope.'});
    const {data,error} = await auth.supabaseAdmin.rpc('wadup_submit_visit_rating',{
      member:auth.user.id,target:venue_id,visit_kind:kind,
      overall:overall_rating,foods:subcategory_ratings,review_content:content,
    });
    if (error?.code === '22023') return res.status(422).json({error:error.message});
    if (error?.code === 'P0002') return res.status(404).json({error:'Venue not found'});
    if (error || !data) return res.status(500).json({error:'Could not save this rating.'});
    return res.status(200).json({success:true,venue:data});
  }

  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Not signed in' });

  const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
  if (authError || !user) return res.status(401).json({ error: 'Not signed in' });

  const { venue_id: venueId, overall_rating, subcategory_ratings, content } = req.body || {};
  if (!venueId) return res.status(400).json({ error: 'Missing venue_id' });

  const rating = Number(overall_rating);
  if (!Number.isFinite(rating) || rating < 1 || rating > 10) {
    return res.status(400).json({ error: 'overall_rating must be a number between 1 and 10' });
  }

  const { data: reviewVenue, error: reviewVenueError } = await supabaseAdmin.from('venues')
    .select('subcategories, subcategory, is_hidden').eq('id', venueId).single();
  if (reviewVenueError || !reviewVenue || reviewVenue.is_hidden) return res.status(404).json({ error: 'Venue not found' });
  const assigned = Array.isArray(reviewVenue.subcategories) && reviewVenue.subcategories.length
    ? reviewVenue.subcategories : (reviewVenue.subcategory ? [reviewVenue.subcategory] : []);
  const allowed = new Map(assigned.map(s => [String(s).trim().toLowerCase(), String(s).trim()]));
  let cleanSubcatRatings = {};
  if (subcategory_ratings && (typeof subcategory_ratings !== 'object' || Array.isArray(subcategory_ratings))) return res.status(400).json({ error: 'Invalid subcategory ratings' });
  if (subcategory_ratings && typeof subcategory_ratings === 'object') {
    for (const [subcat, val] of Object.entries(subcategory_ratings)) {
      const n = Number(val);
      const canonical = allowed.get(subcat.trim().toLowerCase());
      if (!canonical) return res.status(400).json({ error: 'This subcategory is not assigned to the venue: ' + subcat });
      if (!Number.isFinite(n) || n < 1 || n > 10) return res.status(400).json({ error: 'Invalid rating for ' + subcat });
      cleanSubcatRatings[canonical] = n;
    }
  }

  // One review per user per venue (reviews_user_id_venue_id_key) — upsert so
  // resubmitting edits the existing review instead of erroring.
  const { error: upsertError } = await supabaseAdmin.from('reviews').upsert(
    {
      user_id: user.id,
      venue_id: venueId,
      overall_rating: rating,
      subcategory_ratings: cleanSubcatRatings,
      content: content?.trim() || null,
    },
    { onConflict: 'user_id,venue_id' }
  );
  if (upsertError) return res.status(500).json({ error: 'Failed to save review', detail: upsertError.message });

  await recalculateVenueRating(supabaseAdmin, venueId);

  const { data: venue, error: venueError } = await supabaseAdmin
    .from('venues')
    .select('weighted_rating, weighted_rating_count, subcategory_weighted_ratings')
    .eq('id', venueId)
    .single();
  if (venueError) {
    return res.status(500).json({ error: 'Review saved, but failed to load the updated rating', detail: venueError.message });
  }

  return res.status(200).json({ success: true, venue });
}
