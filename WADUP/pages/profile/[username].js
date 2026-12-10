import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import { CATEGORY_LABELS, formatTime } from '../../lib/data';
import {PublicPerformerProfile,PerformerStudio} from '../../components/PerformerProfiles';
import {performersEnabled} from '../../lib/performers';
import { profileDevelopmentEnabled, socialDevelopmentEnabled } from '../../lib/social-development';
import ProfileSettings from '../../components/ProfileSettings';
import HomeSettings from '../../components/HomeSettings';
import FoodRatingPhoto from '../../components/FoodRatingPhoto';
import FoodLeaderboard from '../../components/FoodLeaderboard';
import ProfileConnections from '../../components/ProfileConnections';
import VenuePresence from '../../components/VenuePresence';
import {formatRatingVisits,ratingVisitFields} from '../../lib/rating-visits';

const AVATAR_COLORS = ['#FF4500', '#00E5FF', '#FFD700', '#7cffb0', '#ff6fb0', '#9b8cff'];
function avatarColor(username) {
  const chars = [...(username || '?')];
  const sum = chars.reduce((a, c) => a + c.charCodeAt(0), 0);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}

function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const TABS = [
  { id: 'reviews',  label: 'Reviews' },
  { id: 'checkins', label: 'Check-ins' },
  { id: 'saved',    label: 'Saved Places' },
  { id: 'photos',   label: 'Photos' },
  ...(profileDevelopmentEnabled ? [{ id:'expertise',label:'Food Expertise' },{ id:'top10',label:'Top 10' },
    { id:'events',label:'Saved Events' },{ id:'settings',label:'Settings' }] : []),
];
const PRIVATE_TABS = new Set(['checkins','saved','events','settings']);

export default function UserProfile() {
  const router = useRouter();
  const { username, tab: tabParam } = router.query;

  const [session,       setSession]       = useState(null);
  const [profile,       setProfile]       = useState(null);
  const [loading,       setLoading]       = useState(true);
  const [notFound,      setNotFound]      = useState(false);

  const [stats,  setStats]  = useState({ reviews: 0, checkins: 0, saved: 0, photos: 0 });

  const [activeTab,    setActiveTab]    = useState('reviews');
  const tabStrip = useRef(null);
  const [reviews,      setReviews]      = useState(null);
  const [checkins,     setCheckins]     = useState(null);
  const [savedVenues,  setSavedVenues]  = useState(null);
  const [photos,       setPhotos]       = useState(null);
  const [savedEvents,  setSavedEvents]  = useState(null);
  const [privateStats, setPrivateStats] = useState(null);
  const [expertise,setExpertise] = useState(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (typeof tabParam === 'string' && TABS.some(t => t.id === tabParam)) setActiveTab(tabParam);
  }, [tabParam]);

  const isOwner = Boolean(profile && session?.user.id === profile.id);
  useEffect(() => {
    if (!profileDevelopmentEnabled) return;
    const strip = tabStrip.current;
    const tab = strip?.querySelector('.active');
    if (!tab) return;
    if (tab.offsetLeft < strip.scrollLeft) strip.scrollLeft = tab.offsetLeft;
    if (tab.offsetLeft+tab.offsetWidth > strip.scrollLeft+strip.clientWidth) {
      strip.scrollLeft = tab.offsetLeft+tab.offsetWidth-strip.clientWidth;
    }
  },[activeTab,profile?.id,isOwner]);

  useEffect(() => {
    if (typeof username !== 'string') return;
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    setProfile(null);
    setReviews(null);
    setPhotos(null);
    setExpertise(null);
    const fields = 'id, username, city, is_local' + (profileDevelopmentEnabled ? ', display_name, biography, public_hometown, avatar_path' : '');
    (async () => {
      const {data:profileData,error} = await supabase.from('profiles').select(fields).eq('username',username).single();
      if (cancelled) return;
      if (error || !profileData) { setNotFound(true); setLoading(false); return; }
      const [{count:reviews},{count:photos},{data:verifiedLocal},{data:visitCount},{count:foodPhotos}] = await Promise.all([
        supabase.from('reviews').select('id',{count:'exact',head:true}).eq('user_id',profileData.id),
        supabase.from('venue_photos').select('id',{count:'exact',head:true}).eq('user_id',profileData.id),
        profileDevelopmentEnabled ? supabase.rpc('wadup_public_local',{member:profileData.id}) : {},
        profileDevelopmentEnabled ? supabase.rpc('wadup_profile_visit_count',{member:profileData.id}) : {},
        profileDevelopmentEnabled ? supabase.from('rating_visits').select('id',{count:'exact',head:true})
          .eq('user_id',profileData.id).not('photo_path','is',null) : {},
      ]);
      if (cancelled) return;
      setProfile({...profileData,is_local:profileDevelopmentEnabled ? Boolean(verifiedLocal) : profileData.is_local});
      setStats({reviews:(reviews || 0)+(visitCount || 0),photos:(photos || 0)+(foodPhotos || 0)});
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [username]);

  const profileId = profile?.id;
  useEffect(() => {
    setPrivateStats(null);
    setCheckins(null);
    setSavedVenues(null);
    setSavedEvents(null);
    if (!isOwner) return;
    let cancelled = false;
    Promise.all(['checkins','saved_venues'].map(table => supabase.from(table).select('user_id',{count:'exact',head:true}).eq('user_id',profileId)))
      .then(([checkins,saved]) => { if (!cancelled) setPrivateStats({checkins:checkins.count || 0,saved:saved.count || 0}); });
    return () => { cancelled = true; };
  }, [isOwner,profileId]);

  // Reviews and photos are publicly readable; check-ins and saved places are
  // RLS-restricted to their own owner (private by design — nobody else can
  // see exactly which venues/when you checked into or bookmarked), so those
  // two tabs only actually fetch detail when the viewer is the profile owner.
  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    const save = setter => ({data}) => { if (!cancelled) setter(data || []); };
    if (activeTab === 'reviews' && reviews === null) {
      const legacy = supabase.from('reviews').select('id, overall_rating, subcategory_ratings, tags, content, created_at, venues(id, name, category, subcategory)')
        .eq('user_id', profile.id).order('created_at', { ascending: false })
      if (profileDevelopmentEnabled) {
        const visits = supabase.from('rating_visits').select(ratingVisitFields+',venues(id,name,category,subcategory)')
          .eq('user_id',profile.id).eq('imported',false).order('created_at',{ascending:false}).limit(200);
        Promise.all([visits,legacy]).then(([a,b])=>save(setReviews)({data:formatRatingVisits(a.data,b.data)}));
      } else legacy.then(save(setReviews));
    } else if (activeTab === 'checkins' && isOwner && checkins === null) {
      supabase.from('checkins').select('id, created_at, venues(id, name, city, state)')
        .eq('user_id', profile.id).order('created_at', { ascending: false })
        .then(save(setCheckins));
    } else if (activeTab === 'saved' && isOwner && savedVenues === null) {
      supabase.from('saved_venues').select('created_at, venues(id,name,subcategory,category,city,state,total_ratings,average_rating)')
        .eq('user_id', profile.id).order('created_at', { ascending: false })
        .then(save(setSavedVenues));
    } else if (activeTab === 'photos' && photos === null) {
      const venuePhotos = supabase.from('venue_photos').select('id, url, caption, created_at, venues(id, name)')
        .eq('user_id', profile.id).order('created_at', { ascending: false })
      if (profileDevelopmentEnabled) {
        const foodPhotos = supabase.from('rating_visits').select('id,photo_path,specialty,created_at,venues(id,name)')
          .eq('user_id',profile.id).not('photo_path','is',null).order('created_at',{ascending:false}).limit(100);
        Promise.all([venuePhotos,foodPhotos]).then(([a,b])=>save(setPhotos)({data:[
          ...(a.data || []),...(b.data || []).map(photo=>({...photo,caption:photo.specialty,
            url:supabase.storage.from('food-rating-photos').getPublicUrl(photo.photo_path).data.publicUrl})),
        ].sort((x,y)=>Date.parse(y.created_at)-Date.parse(x.created_at))}));
      } else venuePhotos.then(save(setPhotos));
    } else if (activeTab === 'events' && profileDevelopmentEnabled && isOwner && savedEvents === null) {
      supabase.from('saved_events').select('event_key,event_name,event_date,event_time,lat,lng,attendance,share_with_friends,venue_id')
        .eq('user_id',profile.id).order('event_date').order('event_time').then(save(setSavedEvents));
    } else if (activeTab === 'expertise' && profileDevelopmentEnabled && expertise === null) {
      supabase.rpc('wadup_food_progress',{member:profile.id}).then(save(setExpertise));
    }
    return () => { cancelled = true; };
  }, [activeTab, profile, isOwner, reviews, checkins, savedVenues, photos, savedEvents, expertise]);

  const goToTab = (tabId) => {
    setActiveTab(tabId);
    router.replace({ pathname: router.pathname, query: { ...router.query, tab: tabId } }, undefined, { shallow: true });
  };

  const changeAttendance = async (event,fields) => {
    const {error} = await supabase.from('saved_events').update(fields).eq('user_id',profile.id).eq('event_key',event.event_key);
    if (!error) setSavedEvents(current=>current?.map(item=>item.event_key===event.event_key ? {...item,...fields} : item));
    return error;
  };

  if (loading) {
    return <div className="venue-page-status"><div className="cover-spin" /></div>;
  }
  if (notFound) {
    return (
      <div className="venue-page-status">
        <p>User not found.</p>
        <Link href="/" className="venue-back-link">← Back to map</Link>
      </div>
    );
  }

  const hometown = profileDevelopmentEnabled ? profile.public_hometown : profile.city;
  const avatar = profile.avatar_path && supabase.storage.from('profile-avatars').getPublicUrl(profile.avatar_path).data.publicUrl;

  return (
    <>
      <Head>
        <title>@{profile.username} — WadUp</title>
        <meta name="description" content={`@${profile.username}'s profile on WadUp`} />
      </Head>

      <div className="profile-page">
        <div className="profile-page-header">
          <Link href="/" className="venue-back-btn" aria-label="Back to map">←</Link>
          <div className="profile-hero-avatar" style={{ background: avatarColor(profile.username) }}>
            {avatar ? <img src={avatar} alt="" width="72" height="72" style={{width:'100%',height:'100%',borderRadius:'50%',objectFit:'cover'}} /> : (profile.username || '?').slice(0, 1).toUpperCase()}
          </div>
          {profile.display_name && <div className="profile-hero-name">{profile.display_name}</div>}
          <div className="profile-hero-name">@{profile.username}</div>
          {(hometown || profile.is_local || !profileDevelopmentEnabled) && <div className="profile-hero-location">
            {(hometown || !profileDevelopmentEnabled) && <>📍 {hometown || 'Unknown city'}</>}
            {profile.is_local && <span className="local-badge">📍 Local</span>}
          </div>}
          {profile.biography && <p className="profile-hero-location" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{profile.biography}</p>}
          {socialDevelopmentEnabled && <ProfileConnections key={profile.id} profile={profile} session={session}/>}
        </div>

        <div className="profile-stats-row">
          <div className="pstat-block"><div className="pstat-num">{stats.reviews}</div><div className="pstat-label">Reviews</div></div>
          {isOwner && <div className="pstat-block"><div className="pstat-num">{privateStats?.checkins ?? '–'}</div><div className="pstat-label">Check-ins</div></div>}
          {isOwner && <div className="pstat-block"><div className="pstat-num">{privateStats?.saved ?? '–'}</div><div className="pstat-label">Places Saved</div></div>}
          <div className="pstat-block"><div className="pstat-num">{stats.photos}</div><div className="pstat-label">Photos</div></div>
        </div>

        {performersEnabled&&<PublicPerformerProfile key={profile.id} member={profile.id} session={session}/>}
        <div ref={tabStrip} className={`profile-tabs${profileDevelopmentEnabled?' profile-tabs-scroll':''}`}>
          {TABS.filter(t => isOwner || !PRIVATE_TABS.has(t.id)).map(t => (
            <button
              key={t.id}
              className={`profile-tab${activeTab === t.id ? ' active' : ''}`}
              onClick={() => goToTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="profile-tab-content">
          {activeTab === 'reviews' && (
            reviews === null ? (
              <div className="venue-page-status" style={{ minHeight: 120 }}><div className="cover-spin" /></div>
            ) : reviews.length === 0 ? (
              <p className="venue-empty-note">No reviews yet.</p>
            ) : (
              <div className="reviews-list">
                {reviews.map(r => (
                  <div key={r.id} className="review-card">
                    <div className="review-card-header">
                      {r.venues ? (
                        <Link href={`/venue/${r.venues.id}`} className="review-username">{r.venues.name}</Link>
                      ) : (
                        <span className="review-username">Venue removed</span>
                      )}
                      <span className="review-date">{formatDate(r.created_at)}</span>
                    </div>
                    <div className="review-rating-line">
                      {r.overall_rating != null && <span className="review-overall-rating">
                        {r.visitRating && (r.kind==='bar'?'Bar ':'Restaurant ')}{Number(r.overall_rating).toFixed(1)}/10
                      </span>}
                    </div>
                    {profileDevelopmentEnabled && Object.entries(r.subcategory_ratings || {}).map(([category,rating]) =>
                      <div key={category} className="review-tag">{category} · {Number(rating).toFixed(1)}/10</div>)}
                    {r.tags?.length > 0 && (
                      <div className="review-tags">
                        {r.tags.map(t => <span key={t} className="review-tag">{t}</span>)}
                      </div>
                    )}
                    {r.content && <p className="review-content">{r.content}</p>}
                    {r.foodVisits?.map(food=><FoodRatingPhoto key={food.id} rating={food}
                      token={isOwner ? session.access_token : null} onUploaded={photo_path=>{
                        setReviews(current=>current?.map(entry=>entry.id===r.id
                          ? {...entry,foodVisits:entry.foodVisits.map(item=>item.id===food.id ? {...item,photo_path} : item)}
                          : entry));
                        setExpertise(null);
                      }}/>)}
                  </div>
                ))}
              </div>
            )
          )}

          {activeTab === 'checkins' && (
            !isOwner ? (
              <p className="venue-empty-note">🔒 Check-in history is private.</p>
            ) : checkins === null ? (
              <div className="venue-page-status" style={{ minHeight: 120 }}><div className="cover-spin" /></div>
            ) : checkins.length === 0 ? (
              <p className="venue-empty-note">No check-ins yet.</p>
            ) : (
              <div className="checkin-list">
                {checkins.map(c => (
                  <Link key={c.id} href={c.venues ? `/venue/${c.venues.id}` : '#'} className="checkin-item">
                    <span className="checkin-icon">📍</span>
                    <div className="checkin-item-text">
                      <div className="checkin-venue-name">{c.venues?.name || 'Venue removed'}</div>
                      <div className="checkin-venue-city">{c.venues?.city}{c.venues?.state ? `, ${c.venues.state}` : ''}</div>
                    </div>
                    <div className="checkin-date">{formatDate(c.created_at)}</div>
                  </Link>
                ))}
              </div>
            )
          )}

          {activeTab === 'saved' && (
            !isOwner ? (
              <p className="venue-empty-note">🔒 Saved places are private.</p>
            ) : savedVenues === null ? (
              <div className="venue-page-status" style={{ minHeight: 120 }}><div className="cover-spin" /></div>
            ) : savedVenues.length === 0 ? (
              <p className="venue-empty-note">No saved places yet.</p>
            ) : (
              <div className="browse-grid">
                {savedVenues.map(s => s.venues && (
                  <Link key={s.venues.id} href={`/venue/${s.venues.id}`} className="browse-card">
                    <div className="browse-card-name">{s.venues.name}</div>
                    <div className="browse-card-sub">{s.venues.subcategory || CATEGORY_LABELS[s.venues.category] || ''}</div>
                    <div className="browse-card-meta">
                      <span>📍 {s.venues.city}{s.venues.state ? `, ${s.venues.state}` : ''}</span>
                      {(s.venues.total_ratings || 0) >= 5 && (
                        <span className="browse-card-rating">⭐ {(s.venues.average_rating || 0).toFixed(1)}</span>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            )
          )}

          {activeTab === 'photos' && (
            photos === null ? (
              <div className="venue-page-status" style={{ minHeight: 120 }}><div className="cover-spin" /></div>
            ) : photos.length === 0 ? (
              <p className="venue-empty-note">No photos yet.</p>
            ) : (
              <div className="profile-photo-grid">
                {photos.map(p => (
                  <Link key={p.id} href={p.venues ? `/venue/${p.venues.id}` : '#'} className="profile-photo-tile">
                    <img src={p.url} alt={p.caption || p.venues?.name || ''} />
                  </Link>
                ))}
              </div>
            )
          )}
          {activeTab === 'expertise' && profileDevelopmentEnabled && (
            expertise === null ? <div className="cover-spin"/> :
              <div className="reviews-list">{expertise.filter(food=>isOwner || food.earned || food.rating_count).map(food=>
                <div key={food.specialty} className="review-card">
                  <strong>{food.earned ? 'Pro '+food.label+' Rater' : food.label}</strong>
                  <p>{food.rating_count} of {food.required_ratings} qualifying food ratings</p>
                  <p>{food.restaurant_count} of {food.required_restaurants} restaurant locations</p>
                </div>
              )}{!isOwner && !expertise.some(food=>food.earned || food.rating_count) && <p>No qualifying food ratings yet.</p>}</div>
          )}
          {activeTab === 'top10' && profileDevelopmentEnabled && <FoodLeaderboard profile={profile}/>}
          {activeTab === 'settings' && profileDevelopmentEnabled && isOwner && (
            <>
              <ProfileSettings key={profile.id} profile={profile} token={session.access_token}
                onUpdate={fields => setProfile(current => current?.id === profile.id ? {...current,...fields} : current)} />
              <HomeSettings key={profile.id} token={session.access_token}
                onStatusChange={is_local => setProfile(current => current?.id === profile.id ? {...current,is_local} : current)} />
              <VenuePresence session={session}/>
              {performersEnabled&&<PerformerStudio session={session}/>}
            </>
          )}
          {activeTab === 'events' && profileDevelopmentEnabled && isOwner && (
            savedEvents === null ? <div className="cover-spin" /> : savedEvents.length ? <div className="browse-grid">
              {savedEvents.map(event => <div key={event.event_key} className="browse-card">
              <Link href="/" onClick={() => {
                sessionStorage.setItem('wadup_map_state',JSON.stringify({lat:event.lat,lng:event.lng,zoom:16,chip:'events',date:event.event_date}));
              }}>
                <div className="browse-card-name">{event.event_name}</div>
                <div className="browse-card-meta">{formatDate(event.event_date+'T12:00:00')} {event.event_time && `· ${formatTime(event.event_time)}`}</div>
              </Link>
              {socialDevelopmentEnabled && <><label>Attendance{' '}
                <select value={event.attendance} onChange={e=>changeAttendance(event,{attendance:e.target.value})}>
                  <option value="saved">Interested</option>
                  <option value="going">Going</option>
                </select>
              </label>
              <label><input type="checkbox" checked={event.share_with_friends}
                onChange={e=>changeAttendance(event,{share_with_friends:e.target.checked})}/> Share with mutual friends</label>
              {event.venue_id && <Link href={{pathname:'/venue/'+event.venue_id,query:{performance:event.event_key}}}>
                Verify venue check-in for this showtime
              </Link>}</>}
              <button className="auth-link" type="button" onClick={async () => {
                const {error} = await supabase.from('saved_events').delete().eq('user_id',profile.id).eq('event_key',event.event_key);
                if (!error) setSavedEvents(current=>current?.filter(saved=>saved.event_key!==event.event_key));
              }}>Remove saved showtime</button>
              </div>)}
            </div> : <p className="venue-empty-note">No saved events yet.</p>
          )}
        </div>
      </div>
    </>
  );
}
