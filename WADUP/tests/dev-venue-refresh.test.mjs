import assert from 'node:assert/strict';
import test from 'node:test';
import { EVENT_VENUES } from '../lib/event-venues.js';
import { syncOfficialVenueSchedules } from '../lib/official-venue-sync.js';

test('dev schedule runner writes each status, preserves partial snapshots and deduplicates exact showtimes', async () => {
  const writes = [];
  const [first, second] = EVENT_VENUES;
  const show = { name: 'Fixture show', dateStr: '2099-12-04', timeStr: '19:00:00',
    officialUrl: 'https://www.livenation.com/event/example' };
  const results = await syncOfficialVenueSchedules({
    fetchSchedule: async id => ({ venueId: id, status: id === first.id ? 'partial' : 'unknown',
      rows: id === first.id ? [show, { ...show }, { ...show, timeStr: '21:00:00' }] : [], complete: false }),
    writeSnapshot: async snapshot => {
      writes.push(snapshot);
      return snapshot.p_venue === second.id ? 'test failure' : undefined;
    },
  });
  assert.deepEqual(writes.map(row => row.p_venue), EVENT_VENUES.map(row => row.id));
  assert.deepEqual(writes[0].p_rows.map(row => row.local_time), ['19:00:00', '21:00:00']);
  assert.equal(writes[0].p_complete, false);
  assert.equal(writes[1].p_complete, false);
  assert.equal(writes[1].p_rows.length, 0);
  assert.equal(results[1].storageError, 'test failure');
});

test('dev Edge refresh rejects other projects and unsigned or consumed requests before any venue fetch', async t => {
  let handler;
  let keys = { SUPABASE_URL: 'https://example.supabase.co', DENO_DEPLOYMENT_ID: 'example_fixture' };
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, token: JSON.parse(options.body).request_token });
    return Response.json(false);
  });
  globalThis.Deno = { env: { get: key => keys[key] }, serve: callback => { handler = callback; } };
  try {
    await import('../supabase/functions/wadup-dev-venue-refresh/index.ts');
    const request = (method, headers) => new Request('https://example.test', { method, headers });
    assert.equal((await handler(request('GET'))).status, 405);
    assert.equal((await handler(request('POST'))).status, 404);
    keys = {
      SUPABASE_URL: 'https://abershsbvasnmexgaeje.supabase.co',
      DENO_DEPLOYMENT_ID: 'abershsbvasnmexgaeje_fixture',
      SUPABASE_SECRET_KEYS: '{"default":"sb_secret_fixture_only"}',
    };
    assert.equal((await handler(request('POST'))).status, 401);
    assert.deepEqual(calls, []);
    const token = '20000000-0000-4000-a000-000000000001';
    assert.equal((await handler(request('POST', { 'x-wadup-refresh-token': token }))).status, 401);
    assert.deepEqual(calls, [{
      url: keys.SUPABASE_URL + '/rest/v1/rpc/wadup_claim_dev_venue_refresh', token,
    }]);
  } finally {
    delete globalThis.Deno;
  }
});
