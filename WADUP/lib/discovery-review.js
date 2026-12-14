import { venueMatchesChip } from './data.js';
import { escapeHtml } from './event-popup.js';

export function discoveryReviewDevUrl(value) {
  try {
    return new URL(value).origin === 'https://abershsbvasnmexgaeje.supabase.co';
  } catch {
    return false;
  }
}

export function matchesDiscoveryReviewVenue(venue, chip, subcategories, musicOnly) {
  return !musicOnly && (
    chip === 'wadup' || ['restaurant', 'bars', 'activities'].includes(chip) &&
    venueMatchesChip(chip, venue, subcategories)
  );
}

export function discoveryReviewPopup(venue, emoji) {
  return `<div class="gm-iw">
    <div class="popup-name">${escapeHtml(venue.name)}</div>
    <div class="popup-type">${escapeHtml(emoji)} ${escapeHtml(venue.subcategory)}</div>
    <div class="popup-address">${escapeHtml([venue.address, venue.city, venue.state].filter(Boolean).join(', '))}</div>
    <div class="popup-event-time">DEV review · ${escapeHtml(venue.location_accuracy)}</div>
  </div>`;
}
