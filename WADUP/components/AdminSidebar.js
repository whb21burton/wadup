import Link from 'next/link';
import { useRouter } from 'next/router';
import { isSuperAdmin } from '../lib/admin';
import { businessDevelopmentEnabled } from '../lib/business-development';

export default function AdminSidebar({ adminRole }) {
  const router = useRouter();
  const superAdmin = isSuperAdmin(adminRole);

  const isActive = (href) => router.pathname === href;

  return (
    <aside className="admin-sidebar">
      <div className="admin-sidebar-logo">
        <Link href="/">WadUp</Link>
        <span className="admin-sidebar-tag">Admin</span>
      </div>

      <nav className="admin-nav">
        <Link href="/admin" className={`admin-nav-link${isActive('/admin') ? ' active' : ''}`}>
          🏠 Overview
        </Link>
        <Link href="/admin/venues" className={`admin-nav-link${isActive('/admin/venues') ? ' active' : ''}`}>
          📍 Venues
        </Link>
        {superAdmin && (
          <Link href="/admin/ambassadors" className={`admin-nav-link${isActive('/admin/ambassadors') ? ' active' : ''}`}>
            🧑‍🤝‍🧑 Ambassadors
          </Link>
        )}
        {superAdmin && businessDevelopmentEnabled && process.env.NEXT_PUBLIC_SUPABASE_URL === 'https://abershsbvasnmexgaeje.supabase.co' &&
          <Link href="/admin/rankings" className={`admin-nav-link${isActive('/admin/rankings') ? ' active' : ''}`}>
            Event Rankings
          </Link>}
        {superAdmin && (
          <span className="admin-nav-link disabled" title="Coming soon">
            📊 Analytics
          </span>
        )}
        {superAdmin && (
          <Link href="/admin/restaurant-coverage" className={`admin-nav-link${isActive('/admin/restaurant-coverage') ? ' active' : ''}`}>
            🗺️ Restaurant Coverage
          </Link>
        )}
        {superAdmin && (
          <Link href="/admin/sync" className={`admin-nav-link${isActive('/admin/sync') ? ' active' : ''}`}>
            🔄 Sync Manager
          </Link>
        )}
        <Link href="/admin/reports" className={`admin-nav-link${isActive('/admin/reports') ? ' active' : ''}`}>
          🚩 Reports
        </Link>
        {superAdmin && businessDevelopmentEnabled &&
          <Link href="/admin/venue-completeness" className={`admin-nav-link${isActive('/admin/venue-completeness') ? ' active' : ''}`}>
            Venue Completeness
          </Link>}
        {superAdmin && businessDevelopmentEnabled &&
          <Link href="/admin/venue-research" className={`admin-nav-link${isActive('/admin/venue-research') ? ' active' : ''}`}>
            Venue Research
          </Link>}
        {superAdmin && businessDevelopmentEnabled && process.env.NEXT_PUBLIC_SUPABASE_URL === 'https://abershsbvasnmexgaeje.supabase.co' &&
          <Link href="/admin/regional-workforce" className={`admin-nav-link${isActive('/admin/regional-workforce') ? ' active' : ''}`}>
            Agent Command Center
          </Link>}
        {superAdmin && businessDevelopmentEnabled && process.env.NEXT_PUBLIC_SUPABASE_URL === 'https://abershsbvasnmexgaeje.supabase.co' &&
          <Link href="/admin/website-training" className={`admin-nav-link${isActive('/admin/website-training') ? ' active' : ''}`}>
            Website Agent Training
          </Link>}
        {superAdmin && businessDevelopmentEnabled &&
          <Link href="/admin/business-claims" className={`admin-nav-link${isActive('/admin/business-claims') ? ' active' : ''}`}>
            Business Claims
          </Link>}
      </nav>

      <div className="admin-sidebar-footer">
        <div className="admin-role-badge">{superAdmin ? 'Super Admin' : 'Ambassador'}</div>
        {!superAdmin && adminRole?.cities?.length > 0 && (
          <div className="admin-role-cities">{adminRole.cities.join(', ')}</div>
        )}
        <Link href="/" className="admin-exit-link">← Back to map</Link>
      </div>
    </aside>
  );
}
