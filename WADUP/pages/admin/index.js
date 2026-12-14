import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import { supabase } from '../../lib/supabase';
import { getAdminRole, isSuperAdmin } from '../../lib/admin';
import { discoveryReviewDevUrl } from '../../lib/discovery-review';
import AdminSidebar from '../../components/AdminSidebar';

export default function AdminOverview() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [adminRole, setAdminRole] = useState(null);
  const [stats, setStats] = useState(null);
  const [review, setReview] = useState(null);
  const canReview = isSuperAdmin(adminRole) && discoveryReviewDevUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);

  const bootstrap = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      router.replace('/');
      return;
    }

    const role = await getAdminRole(supabase, session.user.id);
    if (!role) {
      router.replace('/');
      return;
    }

    setAdminRole(role);
    setChecking(false);
    if (isSuperAdmin(role) && discoveryReviewDevUrl(process.env.NEXT_PUBLIC_SUPABASE_URL)) {
      fetch('/api/admin/discovery-review?summary=1', {
        headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store',
      }).then(async response => {
        if (!response.ok) throw new Error('Review unavailable');
        setReview(await response.json());
      }).catch(() => setReview({ unavailable: true }));
    }

    let venueQuery = supabase.from('venues').select('id, is_hidden', { count: 'exact' });
    if (!isSuperAdmin(role) && role.cities?.length) venueQuery = venueQuery.in('city', role.cities);
    const { data: venues } = await venueQuery;

    setStats({
      totalVenues: venues?.length || 0,
      hiddenVenues: (venues || []).filter(v => v.is_hidden).length,
    });
  }, [router]);

  useEffect(() => { bootstrap(); }, [bootstrap]);

  if (checking) return <div className="venue-page-status admin-loading"><div className="cover-spin" /></div>;

  return (
    <>
      <Head>
        <title>Admin — WadUp</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <div className="admin-shell">
        <AdminSidebar adminRole={adminRole} />
        <main className="admin-main">
          <h1 className="admin-page-title">Overview</h1>
          <p className="admin-page-sub">
            Signed in as {isSuperAdmin(adminRole) ? 'a super admin' : 'an ambassador'}
            {!isSuperAdmin(adminRole) && adminRole.cities?.length > 0 && <> for {adminRole.cities.join(', ')}</>}.
          </p>

          {stats && (
            <div className="admin-stat-cards">
              <div className="admin-stat-card">
                <div className="admin-stat-num">{stats.totalVenues}</div>
                <div className="admin-stat-label">Venues in scope</div>
              </div>
              <div className="admin-stat-card">
                <div className="admin-stat-num">{stats.hiddenVenues}</div>
                <div className="admin-stat-label">Hidden</div>
              </div>
            </div>
          )}

          {canReview && (
            <div className="admin-stat-cards">
              <div className="admin-stat-card" aria-live="polite">
                {review?.count != null && <div className="admin-stat-num">{review.count}</div>}
                <div className="admin-stat-label">Protected map review</div>
                <div>{review?.unavailable ? 'Review status is unavailable.' :
                  review == null ? 'Loading review status…' :
                  review.count === 0 ? 'No active review venues.' :
                  `${review.propertyCount} verified properties · ${review.accessCount} verified entrances`}</div>
              </div>
            </div>
          )}

          <div className="admin-quick-links">
            <a href="/admin/venues" className="admin-quick-link">📍 Manage Venues</a>
            {canReview && (
              <a href="/?discoveryReview=1" className="admin-quick-link">📍 Review staged venues on map</a>
            )}
            {isSuperAdmin(adminRole) && (
              <a href="/admin/ambassadors" className="admin-quick-link">🧑‍🤝‍🧑 Manage Ambassadors</a>
            )}
            <a href="/admin/reports" className="admin-quick-link">🚩 Moderation Queue</a>
          </div>
        </main>
      </div>
    </>
  );
}
