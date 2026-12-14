import assert from 'node:assert/strict';
import { test } from 'node:test';
import { discoveryReviewDevUrl, discoveryReviewPopup, matchesDiscoveryReviewVenue } from '../lib/discovery-review.js';

const venue = { name: '<script>Unsafe</script>', category: 'activities', subcategory: 'Games & Experiences',
  address: 'Main & Broad', city: 'Chattanooga', state: 'TN', location_accuracy: 'property verified' };

test('the review endpoint is bound to the exact WADUP-DEV origin', () => {
  assert.equal(discoveryReviewDevUrl('https://abershsbvasnmexgaeje.supabase.co'), true);
  assert.equal(discoveryReviewDevUrl('https://lnuzfkcugoyhsfzrvyrv.supabase.co'), false);
  assert.equal(discoveryReviewDevUrl('https://abershsbvasnmexgaeje.supabase.co.example.com'), false);
  assert.equal(discoveryReviewDevUrl(undefined), false);
});

test('unranked review venues follow existing categories without showing as events', () => {
  assert.equal(matchesDiscoveryReviewVenue(venue, 'wadup'), false);
  assert.equal(matchesDiscoveryReviewVenue(venue, 'activities', ['Games & Experiences']), true);
  assert.equal(matchesDiscoveryReviewVenue(venue, 'activities', ['Museums']), false);
  assert.equal(matchesDiscoveryReviewVenue(venue, 'events'), false);
  assert.equal(matchesDiscoveryReviewVenue(venue, 'activities', [], true), false);
  assert.equal(matchesDiscoveryReviewVenue({ category: 'nightlife', subcategory: 'Brewery' }, 'bars', ['Brewery']), true);
});

test('the staged pin popup escapes source data and has no live venue actions', () => {
  const html = discoveryReviewPopup(venue, '🐈');
  assert.match(html, /🐈/u);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /Main &amp; Broad/);
  assert.doesNotMatch(html, /<script|href=|onclick=/);
});
