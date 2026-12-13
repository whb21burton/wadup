import { useState } from 'react';
import { venueCategories } from '../lib/data';
import { experienceOptions } from '../lib/experience-categories';
import { profileDevelopmentEnabled } from '../lib/social-development';
import { businessMenuEnabled } from '../lib/business-development';
import DishRating from './business/DishRating';

// Rating choices come exclusively from this venue's assigned subcategories.
function subcatOptionsFor(venue) {
  const assigned = Array.isArray(venue.subcategories) && venue.subcategories.length
    ? venue.subcategories : (venue.subcategory ? [venue.subcategory] : []);
  return [...new Set(assigned.map(s => String(s || '').trim()).filter(Boolean))];
}

export default function WriteReviewModal({ open, onClose, venue, session, onSubmitted, onRequireLogin }) {
  const [overallRating, setOverallRating] = useState(8);
  const [subcatRatings, setSubcatRatings] = useState({}); // { [subcat]: number }
  const [content,       setContent]       = useState('');
  const [error,         setError]         = useState('');
  const [saving,        setSaving]        = useState(false);
  const [ratingKind,    setRatingKind]    = useState('');
  const [includeOverall,setIncludeOverall] = useState(true);
  const [dishMode,setDishMode] = useState(false);

  if (!open) return null;

  const categories = venueCategories(venue || {});
  const kindOptions = [
    ...(categories.includes('restaurant') ? [{id:'restaurant',label:'Restaurant'}] : []),
    ...(categories.some(category=>['bars','nightlife'].includes(category)) ? [{id:'bar',label:'Bar'}] : []),
    ...experienceOptions(venue).map(scope=>({id:'experience:'+scope.id,label:scope.label})),
  ];
  const activeKind = ratingKind || kindOptions[0]?.id;
  const experienceScope = activeKind?.startsWith('experience:') ? activeKind.slice(11) : null;
  const subcatOptions = profileDevelopmentEnabled
    ? (activeKind==='restaurant' ? venue?.foodSpecialties || [] : [])
    : subcatOptionsFor(venue || {}).map(label=>({id:label,label}));

  const reset = () => {
    setOverallRating(8); setSubcatRatings({}); setContent(''); setError('');
    setRatingKind(''); setIncludeOverall(true); setDishMode(false);
  };
  const close = () => { reset(); onClose(); };

  const setSubcatRating = (subcat, rawValue) => {
    setSubcatRatings(prev => {
      const next = { ...prev };
      if (rawValue === '') { delete next[subcat]; return next; }
      next[subcat] = Number(rawValue);
      return next;
    });
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!session) { onRequireLogin(); return; }

    setError('');
    setSaving(true);
    try {
      const res = await fetch('/api/reviews/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({
          venue_id: venue.id,
          ...(profileDevelopmentEnabled ? {kind:experienceScope?'experience':activeKind} : {}),
          ...(profileDevelopmentEnabled && experienceScope ? {experience_scope:experienceScope} : {}),
          overall_rating: includeOverall ? overallRating : null,
          subcategory_ratings: profileDevelopmentEnabled && (activeKind==='bar'||experienceScope) ? {} : subcatRatings,
          content: experienceScope ? null : content.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to save review');
        setSaving(false);
        return;
      }
      setSaving(false);
      reset();
      onSubmitted(data.venue);
    } catch (err) {
      setError(err.message || 'Something went wrong saving your review.');
      setSaving(false);
    }
  };

  return (
    <div className="review-modal-backdrop" onClick={close}>
      <div className="review-modal" onClick={(e) => e.stopPropagation()}>
        <div className="review-modal-header">
          <span>Write a Review</span>
          <button className="review-modal-close" onClick={close} aria-label="Close">✕</button>
        </div>

        {!session ? (
          <div className="review-modal-body">
            <div className="review-login-prompt">
              <p>You need to be logged in to write a review.</p>
              <button className="auth-submit" onClick={onRequireLogin}>Log In / Sign Up</button>
            </div>
          </div>
        ) : dishMode ? (
          <DishRating venue={venue} session={session} onBack={()=>setDishMode(false)}
            onSubmitted={updated=>{reset();onSubmitted(updated);}}/>
        ) : (
          <form className="review-modal-body" onSubmit={submit}>
            {profileDevelopmentEnabled && kindOptions.length>1 && <>
              <label htmlFor="rating-kind">Rating type</label>
              <select id="rating-kind" value={activeKind} onChange={event=>{setRatingKind(event.target.value);setSubcatRatings({});setIncludeOverall(true);}}>
                {kindOptions.map(kind=><option key={kind.id} value={kind.id}>{kind.label}</option>)}
              </select>
            </>}
            {profileDevelopmentEnabled && subcatOptions.length>0
              ? <label><input type="checkbox" checked={includeOverall} onChange={event=>setIncludeOverall(event.target.checked)}/> Rate overall</label>
              : <label>Rate Overall</label>}
            {includeOverall && (
            <div className="rating-slider-row">
              <input
                type="range" min="1" max="10" step="0.5"
                value={overallRating}
                onChange={(e) => setOverallRating(Number(e.target.value))}
              />
              <span className="rating-slider-value">{overallRating.toFixed(1)} /10</span>
            </div>
            )}

            {subcatOptions.length > 0 && (
              <>
                <label>Subcategories (optional)</label>
                <div className="subcat-rating-grid">
                  {subcatOptions.map(({id,label}) => (
                    <div key={id} className="subcat-rating-row">
                      <span className="subcat-rating-label">{label}</span>
                      <input
                        type="number" min="1" max="10" step="0.5"
                        placeholder="–"
                        aria-label={label+' rating'}
                        value={subcatRatings[id] ?? ''}
                        onChange={(e) => setSubcatRating(id, e.target.value)}
                      />
                      <span className="subcat-rating-suffix">/10</span>
                    </div>
                  ))}
                </div>
              </>
            )}

            {!experienceScope&&<>
              <label>Leave a review (optional)</label>
              <textarea rows={4} placeholder="What was it like?" value={content} onChange={(e)=>setContent(e.target.value)}/>
            </>}

            {error && <div className="auth-error">{error}</div>}

            {businessMenuEnabled && activeKind==='restaurant' &&
              <button type="button" className="auth-link" onClick={()=>setDishMode(true)}>Rate a specific dish</button>}
            <button type="submit" className="auth-submit" disabled={saving}>
              {saving ? 'Posting…' : 'Submit Rating'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
