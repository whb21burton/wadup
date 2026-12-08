import {ticketDestination,ticketQuality} from './ticket-quality.js';

export const IMPORT_EVENT_TYPES = ['live_music','trivia','dj','comedy','karaoke','other'];
export const importedCorrectionsEnabled =
  process.env.NEXT_PUBLIC_SUPABASE_URL === 'https://abershsbvasnmexgaeje.supabase.co' &&
  process.env.NEXT_PUBLIC_WADUP_CALENDAR_CORRECTIONS === '1';

export function calendarEvents(client, includeCanceled = false) {
  const query = client.from(importedCorrectionsEnabled ? 'wadup_effective_venue_events' : 'venue_events');
  return {
    select(fields) {
      const rows = query.select(fields);
      return importedCorrectionsEnabled && !includeCanceled ? rows.eq('canceled',false) : rows;
    },
  };
}

export function correctedTicketDestination(input) {
  if (input === null || input === '') return null;
  if (typeof input !== 'string' || input.length > 2048 || !ticketQuality(input)) return undefined;
  return ticketDestination(input) ?? undefined;
}
