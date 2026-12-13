import { useEffect, useMemo, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import {useRouter} from 'next/router';
import { supabase } from '../../lib/supabase';
import {businessDevelopmentEnabled} from '../../lib/business-development';
import { CATEGORY_LABELS, venueRatingLabel, venueSubcategories } from '../../lib/data';

export default function BrowseVenues() {
  const router=useRouter();
  const claimMode=businessDevelopmentEnabled && router.query.claim==='1';
  const [venues,  setVenues]  = useState([]);
  const [loading, setLoading] = useState(true);
  const [query,   setQuery]   = useState('');

  useEffect(() => {
    supabase
      .from('venues')
      .select('*')
      .eq('is_hidden', false)
      .order('name', { ascending: true })
      .then(({ data }) => {
        setVenues(data || []);
        setLoading(false);
      });
  }, []);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? venues.filter(v =>
          v.name?.toLowerCase().includes(q) ||
          v.city?.toLowerCase().includes(q) ||
          venueSubcategories(v).some(s => s.toLowerCase().includes(q)))
      : venues;

    const groups = {};
    filtered.forEach(v => {
      const key = v.category==='outdoors' ? 'other' : (v.category || 'other');
      (groups[key] = groups[key] || []).push(v);
    });
    return groups;
  }, [venues, query]);

  const categoryOrder = Object.keys(grouped).sort((a, b) =>
    (CATEGORY_LABELS[a] || a).localeCompare(CATEGORY_LABELS[b] || b)
  );

  return (
    <>
      <Head>
        <title>Browse Venues — WadUp</title>
        <meta name="description" content="Browse restaurants, bars and nightlife, activities, and Must-See destinations on WadUp." />
      </Head>

      <div className="browse-page">
        <div className="browse-header">
          <Link href="/" className="venue-back-btn" aria-label="Back to map">←</Link>
          <h1>{claimMode?'Find a Business to Claim':'Browse Venues'}</h1>
        </div>

        <input
          className="browse-search"
          type="text"
          placeholder="Search by name, city, or type…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        {loading ? (
          <div className="venue-page-status"><div className="cover-spin" /></div>
        ) : venues.length === 0 ? (
          <p className="venue-empty-note">No venues yet — check back soon.</p>
        ) : categoryOrder.length === 0 ? (
          <p className="venue-empty-note">No venues match &ldquo;{query}&rdquo;.</p>
        ) : (
          categoryOrder.map(cat => (
            <div key={cat} className="browse-group">
              <h2 className="browse-group-title">{CATEGORY_LABELS[cat] || (cat==='other'?'Other venues':cat)}</h2>
              <div className="browse-grid">
                {grouped[cat].map(v => (
                  <Link key={v.id} href={claimMode?`/business?claim=${v.id}`:`/venue/${v.id}`} className="browse-card">
                    <div className="browse-card-name">{v.name}</div>
                    <div className="browse-card-sub">{venueSubcategories(v).join(' · ')}</div>
                    <div className="browse-card-meta">
                      <span>📍 {v.city}{v.state ? `, ${v.state}` : ''}</span>
                      {/* Same weighted → admin → Google chain the map ranks by;
                          average_rating/total_ratings are empty for every row. */}
                      {(() => {
                        const r = venueRatingLabel(v);
                        return r ? <span className="browse-card-rating">⭐ {r.text}</span> : null;
                      })()}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </>
  );
}
