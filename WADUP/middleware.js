import {NextResponse} from 'next/server';

// Preview branches may inherit a different Supabase project. In that case
// expose only the self-contained test page and the assets needed to render it.
export function middleware(req) {
  const path = req.nextUrl.pathname;
  if (process.env.VERCEL_ENV !== 'preview') return NextResponse.next();
  if (path === '/ticket-preview' || path.startsWith('/_next/static/') ||
      path === '/icon-192.png' || path === '/manifest.json') return NextResponse.next();
  if (process.env.VERCEL_GIT_COMMIT_REF === 'dev/ticketmaster-signal-preview-dec17' &&
      path.startsWith('/api/')) return new NextResponse(null,{status:404});
  if (process.env.NEXT_PUBLIC_SUPABASE_URL !== 'https://abershsbvasnmexgaeje.supabase.co' ||
      path.startsWith('/api/cron/')) return new NextResponse(null,{status:404});
  return NextResponse.next();
}
