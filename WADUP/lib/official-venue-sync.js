import { EVENT_VENUES } from './event-venues.js';
import { fetchOfficialSchedule } from './venue-schedule-fetch.js';

export async function syncOfficialVenueSchedules({ writeSnapshot, fetchSchedule = fetchOfficialSchedule }) {
  const results = [];
  for (let index = 0; index < EVENT_VENUES.length; index += 2) {
    const checkedAt = new Date().toISOString();
    const venues = EVENT_VENUES.slice(index, index + 2);
    const snapshots = await Promise.all(venues.map(venue => fetchSchedule(venue.id)));
    for (const [offset, snapshot] of snapshots.entries()) {
      const { venueId, status, reason, rows, complete } = snapshot;
      const unique = new Map();
      for (const row of rows) {
        const key = JSON.stringify([row.name.normalize('NFKC').toLowerCase().trim(), row.dateStr, row.timeStr]);
        if (!unique.has(key)) {
          unique.set(key, {
            performance_key: key, name: row.name, local_date: row.dateStr,
            local_time: row.timeStr, official_url: row.officialUrl,
          });
        }
      }
      const result = { venue: venueId, status, reason, count: unique.size };
      if (writeSnapshot) {
        result.storageError = await writeSnapshot({
          p_venue: venueId, p_checked_at: checkedAt, p_status: status, p_reason: reason ?? null,
          p_rows: [...unique.values()], p_complete: complete === true,
        });
      } else {
        const { location } = venues[offset];
        result.complete = complete === true;
        result.hasCanonicalLocation = Number.isFinite(location?.lat) && Number.isFinite(location?.lng);
      }
      results.push(result);
    }
  }
  return results;
}
