// lib/rankings.js — Phase 2 trending/rating/popularity rankings, scoped by city.
//
// Trending score = weighted sum of recent activity, each event scaled by how
// recent it is:
//   Check-ins last 24h:  +10 points each
//   Check-ins last 7d:   +3 points each
//   Reviews last 7d:     +5 points each
//   Saves last 7d:       +2 points each
//   Views last 24h:      +1 point each
//   Recency multiplier:  last 2h = 3x, last 6h = 2x, last 24h (and beyond) = 1x
//
// checkins/saved_venues restrict SELECT to the acting user's own rows (RLS),
// so this reads the anonymized `*_activity` views instead (venue_id + When
// only — see the phase2_rankings_activity_tracking migration) to see
// everyone's activity without exposing who did what.

import { supabase } from './supabase';
import { venueMatchesChip, venueRatingScore, venueRatingTier } from './data';
import { socialDevelopmentEnabled } from './social-development';

const HOUR = 60 * 60 * 1000;
const DAY  = 24 * HOUR;
const WEEK = 7 * DAY;

// Must include every column venueRatingTier reads (weighted_rating,
// weighted_rating_count, admin_rating, google_rating, google_review_count) —
// a card selected without them silently renders as unrated.
const VENUE_CARD_FIELDS = 'id, name, category, subcategory, subcategories, city, state, address, lat, lng, average_rating, total_ratings, weighted_rating, weighted_rating_count, admin_rating, google_rating, google_review_count, cover_photo_url, view_count, save_count';

function recencyMultiplier(ageMs) {
  if (ageMs <= 2 * HOUR) return 3;
  if (ageMs <= 6 * HOUR) return 2;
  return 1;
}

// Tallies `points(ageMs) * recencyMultiplier(ageMs)` per venue_id into `scores`.
function addActivityScores(scores, rows, timestampField, pointsForAge) {
  const now = Date.now();
  (rows || []).forEach(row => {
    const venueId = row.venue_id;
    const ts = row[timestampField];
    if (!venueId || !ts) return;
    const ageMs = now - new Date(ts).getTime();
    if (ageMs < 0) return;
    const base = pointsForAge(ageMs);
    if (base <= 0) return;
    scores[venueId] = (scores[venueId] || 0) + base * recencyMultiplier(ageMs);
  });
}

// ── 🔥 Trending — recent-activity score, highest first ──
export async function getTrendingVenues(city, limit = 20) {
  if (!city) return [];

  const { data: venues, error } = await supabase
    .from('venues')
    .select(VENUE_CARD_FIELDS)
    .eq('city', city)
    .eq('is_hidden', false);
  if (error || !venues?.length) return [];

  const ids = venues.map(v => v.id);
  const weekAgoIso = new Date(Date.now() - WEEK).toISOString();
  const dayAgoIso  = new Date(Date.now() - DAY).toISOString();

  const [{ data: checkins }, { data: reviews }, { data: saves }, { data: views }] = await Promise.all([
    supabase.from('checkins_activity').select('venue_id, created_at').in('venue_id', ids).gte('created_at', weekAgoIso),
    supabase.from('reviews').select('venue_id, created_at').in('venue_id', ids).gte('created_at', weekAgoIso),
    supabase.from('saved_venues_activity').select('venue_id, created_at').in('venue_id', ids).gte('created_at', weekAgoIso),
    supabase.from('venue_views_activity').select('venue_id, viewed_at').in('venue_id', ids).gte('viewed_at', dayAgoIso),
  ]);

  const scores = {};
  addActivityScores(scores, checkins, 'created_at', ageMs => (ageMs <= DAY ? 10 : ageMs <= WEEK ? 3 : 0));
  addActivityScores(scores, reviews,  'created_at', ageMs => (ageMs <= WEEK ? 5 : 0));
  addActivityScores(scores, saves,    'created_at', ageMs => (ageMs <= WEEK ? 2 : 0));
  addActivityScores(scores, views,    'viewed_at',  ageMs => (ageMs <= DAY ? 1 : 0));

  return venues
    .map(v => ({ ...v, trending_score: scores[v.id] || 0 }))
    .filter(v => v.trending_score > 0)
    .sort((a, b) => b.trending_score - a.trending_score)
    .slice(0, limit);
}

// ── ⭐ Best Rated ──
// Ranks by the shared weighted → admin → Google chain (venueRatingTier in
// lib/data.js), the same one the map ranks pins by. It used to require
// total_ratings >= 5 and order by average_rating — both of those columns are
// empty for every venue in the database, so this returned nothing at all and
// discover's "Best Rated" section was permanently blank.
//
// Sorted in JS rather than SQL because the three rungs are on two different
// scales (0-10 vs Google's 0-5), so they have to be normalized before they
// can be compared — see venueRatingScore. Reading the whole (single-city)
// venue list to do that is the same thing getTrendingVenues/getMostPopular
// above already do.
export async function getBestRated(city, limit = 20, category = null) {
  if (!city) return [];

  let query = supabase
    .from('venues')
    .select(VENUE_CARD_FIELDS)
    .eq('city', city)
    .eq('is_hidden', false);
  if (category) query = query.overlaps('categories', [category]);

  const { data, error } = await query;
  if (error || !data?.length) return [];

  return data
    // A venue with no rating on any rung isn't "best rated" — without this,
    // an unrated venue would tie at 0 and fill the list arbitrarily.
    .filter(v => (venueRatingTier(v)?.value || 0) > 0)
    .sort((a, b) => venueRatingScore(b) - venueRatingScore(a))
    .slice(0, limit);
}

// ── 🏆 Most Popular — all-time engagement, no recency weighting ──
export async function getMostPopular(city, limit = 20) {
  if (!city) return [];

  const { data: venues, error } = await supabase
    .from('venues')
    .select(VENUE_CARD_FIELDS)
    .eq('city', city)
    .eq('is_hidden', false);
  if (error || !venues?.length) return [];

  const ids = venues.map(v => v.id);
  const [{ data: checkins }, { data: reviews }, { data: saves }] = await Promise.all([
    supabase.from('checkins_activity').select('venue_id').in('venue_id', ids),
    supabase.from('reviews').select('venue_id').in('venue_id', ids),
    supabase.from('saved_venues_activity').select('venue_id').in('venue_id', ids),
  ]);

  const tally = {};
  const addTally = (rows) => (rows || []).forEach(r => { tally[r.venue_id] = (tally[r.venue_id] || 0) + 1; });
  addTally(checkins);
  addTally(reviews);
  addTally(saves);

  return venues
    .map(v => ({ ...v, popularity_score: (tally[v.id] || 0) + (v.view_count || 0) }))
    .sort((a, b) => b.popularity_score - a.popularity_score)
    .slice(0, limit);
}

// ── 🏆 Local Favorites — best-rated venue(s) per category, capped at `limit` ──
export async function getLocalFavorites(city, limit = 10) {
  if (!city) return [];

  const { data: categoryRows, error } = await supabase
    .from('venues')
    .select('categories')
    .eq('city', city)
    .eq('is_hidden', false)
    .gte('total_ratings', 3);
  if (error || !categoryRows?.length) return [];

  const distinctCats = [...new Set(categoryRows.flatMap(r => r.categories || []).filter(Boolean))];
  if (!distinctCats.length) return [];

  const perCategory = Math.max(1, Math.ceil(limit / distinctCats.length));
  const results = await Promise.all(
    distinctCats.map(cat =>
      supabase
        .from('venues')
        .select(VENUE_CARD_FIELDS)
        .eq('city', city)
        .eq('is_hidden', false)
        .overlaps('categories', [cat])
        .gte('total_ratings', 3)
        .order('average_rating', { ascending: false })
        .limit(perCategory)
    )
  );

  // A multi-category venue can win a "best in category" slot for more than
  // one of its categories — dedupe by id before capping to `limit`, or it
  // could occupy multiple of the final spots under the same identity.
  const seen = new Set();
  const combined = results.flatMap(r => r.data || []).filter(v => {
    if (seen.has(v.id)) return false;
    seen.add(v.id);
    return true;
  });
  return combined
    .sort((a, b) => b.average_rating - a.average_rating)
    .slice(0, limit);
}

// ── Weighted ratings — replaces the old points/vote system ─────────────
//
// A reviewer's rating counts for more the more their word should count:
// admins/ambassadors curating their city count for a lot, verified locals
// count for more than a drive-by tourist, everyone else counts for 1. Used
// both to weight a single review's contribution to a venue's rating, and
// (via getVoteWeight itself) nowhere else now that voting is gone — kept
// under this name since callers already import it that way and the formula
// is identical either way.
export function getVoteWeight(userProfile, adminRole) {
  if (adminRole?.role === 'super_admin' || adminRole?.role === 'ambassador') return 100;
  if (userProfile?.is_local) return 10;
  return 1;
}

// Recalculates a venue's weighted_rating (+ per-subcategory breakdown) from
// scratch off every review currently on it. Called after any review is
// written — see pages/api/reviews/submit.js. `supabaseAdmin` must be the
// service-role client: reading every reviewer's profile/admin_roles row to
// compute weights isn't something the reviewing user's own session is
// allowed to do via RLS (those tables only expose a user's own row to them).
export async function recalculateVenueRating(supabaseAdmin, venueId) {
  const { data: ratingVenue } = await supabaseAdmin.from('venues').select('subcategories, subcategory').eq('id', venueId).single();
  const assigned = Array.isArray(ratingVenue?.subcategories) && ratingVenue.subcategories.length
    ? ratingVenue.subcategories : (ratingVenue?.subcategory ? [ratingVenue.subcategory] : []);
  const active = new Map(assigned.map(s => [String(s).trim().toLowerCase(), String(s).trim()]));
  const { data: reviews } = await supabaseAdmin
    .from('reviews')
    .select('overall_rating, subcategory_ratings, user_id')
    .eq('venue_id', venueId);

  if (!reviews || reviews.length === 0) {
    await supabaseAdmin.from('venues').update({
      weighted_rating: 0,
      weighted_rating_count: 0,
      subcategory_weighted_ratings: {},
    }).eq('id', venueId);
    return;
  }

  const userIds = [...new Set(reviews.map(r => r.user_id).filter(Boolean))];
  let weights;
  if (socialDevelopmentEnabled && process.env.VERCEL_ENV !== 'production') {
    const {data,error} = await supabaseAdmin.rpc('wadup_rating_weights',{venue:venueId,members:userIds});
    if (error) throw new Error('Could not calculate verified rating weights.');
    weights = new Map(data.map(row=>[row.user_id,row.weight]));
  } else {
    const [{data:profiles},{data:adminRoles}] = await Promise.all([
      supabaseAdmin.from('profiles').select('id, is_local').in('id',userIds),
      supabaseAdmin.from('admin_roles').select('user_id, role').in('user_id',userIds),
    ]);
    const profileById = new Map((profiles || []).map(profile=>[profile.id,profile]));
    const roleById = new Map((adminRoles || []).map(role=>[role.user_id,role]));
    weights = new Map(userIds.map(id=>[id,getVoteWeight(profileById.get(id),roleById.get(id))]));
  }

  let totalWeight = 0, weightedSum = 0;
  const subcatSums = {}, subcatWeights = {};

  for (const review of reviews) {
    const weight = weights.get(review.user_id) ?? 1;
    totalWeight += weight;
    weightedSum += (review.overall_rating || 0) * weight;

    if (review.subcategory_ratings) {
      Object.entries(review.subcategory_ratings).forEach(([subcat, rating]) => {
        const name = active.get(subcat.trim().toLowerCase());
        if (!name || !Number.isFinite(Number(rating))) return;
        subcatSums[name] = (subcatSums[name] || 0) + Number(rating) * weight;
        subcatWeights[name] = (subcatWeights[name] || 0) + weight;
      });
    }
  }

  const weightedRating = totalWeight > 0 ? Math.round((weightedSum / totalWeight) * 10) / 10 : 0;

  const subcatRatings = {};
  Object.keys(subcatSums).forEach(subcat => {
    subcatRatings[subcat] = Math.round((subcatSums[subcat] / subcatWeights[subcat]) * 10) / 10;
  });

  await supabaseAdmin.from('venues').update({
    weighted_rating: weightedRating,
    weighted_rating_count: reviews.length,
    subcategory_weighted_ratings: subcatRatings,
  }).eq('id', venueId);
}

// A venue is "trending now" if it has a venue_event_schedule entry starting
// within its event type's window today — distinct from getTrendingVenues
// above (which measures recent checkins/reviews/saves/views) — this measures
// upcoming scheduled events instead. Named separately to avoid colliding
// with that existing export, since the two are genuinely different signals.
const TRENDING_WINDOWS = {
  sports_game: 120, // 2 hours before
  live_music: 120,  // 2 hours before
  event: 120,       // 2 hours before
  trivia: 60,       // 1 hour before
  happy_hour: 30,   // 30 mins before
  specials: 30,     // 30 mins before
  activities: 60,   // 1 hour before
};

function timeToMins(t) {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

// Ticketmaster events aren't in this calculation — they're a separate,
// client-fetched data source (pages/index.js's tmEventsRef), not something a
// Supabase query here can see; a caller that wants both merges them itself.
export async function getScheduleTrendingVenues(supabase, category, city, subcategory) {
  const now = new Date();
  const dayOfWeek = now.getDay();
  const nowMins = timeToMins(now.toTimeString().slice(0, 5));

  const { data: schedules, error } = await supabase
    .from('venue_event_schedule')
    .select('*, venues(*)')
    .eq('day_of_week', dayOfWeek)
    .eq('is_active', true);
  if (error || !schedules) return [];

  return schedules
    .filter(s => {
      const window = TRENDING_WINDOWS[s.event_type] || 60;
      const startMins = timeToMins(s.start_time);
      return nowMins >= startMins - window && nowMins < startMins + 30;
    })
    .filter(s => s.venues && !s.venues.is_hidden && (!city || s.venues.city === city) && venueMatchesChip(category, s.venues, subcategory))
    .map(s => ({ ...s.venues, _scheduleEntry: s }));
}

// ── 🔥 Live Trending — the ONLY thing that may put a fire badge on a venue's
// pin/popup (see getVenueBadges in lib/data.js, fed by pages/index.js). A
// venue qualifies if, and only if:
//   1. It has a venue_event_schedule entry for today, is_active, whose
//      trending window (see TRENDING_WINDOWS above) covers right now — i.e.
//      it's one of the venues getScheduleTrendingVenues would return, or
//   2. It has a venue_events row starting within the next 2 hours.
// Deliberately independent of rating (a 0.0-rated venue with no real activity
// must never qualify) and independent of getTrendingVenues' recent-activity
// score above (that composite is a different, past-tense signal — "popular
// lately" — still used as-is by pages/discover.js's own Trending section).
export async function getLiveTrendingVenueIds(supabase, city) {
  const scheduleVenues = await getScheduleTrendingVenues(supabase, null, city);
  const ids = new Set(scheduleVenues.map(v => v.id));

  const now = new Date();
  const twoHoursOut = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const { data: upcoming } = await supabase
    .from('venue_events')
    .select('venue_id')
    .gte('start_time', now.toISOString())
    .lte('start_time', twoHoursOut.toISOString());
  (upcoming || []).forEach(e => { if (e.venue_id) ids.add(e.venue_id); });

  return ids;
}

// ── Bars & Nightlife admin ranking — a venue's displayed 1-10 rank badge.
// An admin-set venues.admin_rank_number always wins outright; otherwise the
// rank is the weighted average of that venue's user ratings (falling back to
// google_rating with no user ratings at all), rounded to the nearest whole
// number. `userVotes` is an array of { rating, weight } for this one venue.
export function calculateDisplayRank(venue, userVotes) {
  if (venue.admin_rank_number) return venue.admin_rank_number;

  const weightedSum = (userVotes || []).reduce((sum, v) => sum + v.rating * v.weight, 0);
  const totalWeight = (userVotes || []).reduce((sum, v) => sum + v.weight, 0);
  const userRating = totalWeight > 0 ? weightedSum / totalWeight : venue.google_rating || 0;

  return Math.round(userRating);
}

