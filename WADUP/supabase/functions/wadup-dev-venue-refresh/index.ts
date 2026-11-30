import { syncOfficialVenueSchedules } from '../../../lib/official-venue-sync.js';

const projectUrl = 'https://abershsbvasnmexgaeje.supabase.co';
const projectRef = 'abershsbvasnmexgaeje';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  if (Deno.env.get('SUPABASE_URL') !== projectUrl ||
      !Deno.env.get('DENO_DEPLOYMENT_ID')?.startsWith(projectRef + '_')) {
    return new Response(null, { status: 404 });
  }
  const token = request.headers.get('x-wadup-refresh-token');
  if (!token || !uuid.test(token)) return new Response(null, { status: 401 });

  const apiKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
  const key = apiKeys.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (typeof key !== 'string' || !key) {
    return Response.json({ error: 'Database runtime credentials are missing' }, { status: 503 });
  }
  const rpc = (name: string, args: object) => fetch(`${projectUrl}/rest/v1/rpc/${name}`, {
    method: 'POST',
    redirect: 'error',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(8000),
  });
  try {
    const claim = await rpc('wadup_claim_dev_venue_refresh', { request_token: token });
    if (!claim.ok) return Response.json({ error: 'Database token claim failed', status: claim.status }, { status: 503 });
    if (await claim.json() !== true) return new Response(null, { status: 401 });

    const results = await syncOfficialVenueSchedules({
      writeSnapshot: async snapshot => {
        try {
          const saved = await rpc('write_official_venue_snapshot', snapshot);
          return saved.ok ? undefined : `HTTP ${saved.status}`;
        } catch {
          return 'Snapshot request failed';
        }
      },
    });
    const usable = results.some(row => row.count > 0 && !row.storageError);
    return Response.json({ results }, { status: usable && !results.some(row => row.storageError) ? 200 : 502 });
  } catch {
    return new Response(null, { status: 502 });
  }
});
