import {getEventIcon,markerActivityKinds} from './event-icons.js';

const wallTime = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/;

// Inputs are the public calendar projections and the server's active, approved offers.
export function selectedDayHappening(event, date, local) {
  if (event.canceled || event.cancelled || event.status === 'canceled' || event.status === 'cancelled') return false;
  const start = event.start_time?.replace(' ', 'T').slice(0, 16);
  if (!wallTime.test(start || '') || start.slice(0, 10) !== date) return false;
  const end = event.end_time?.replace(' ', 'T').slice(0, 16);
  return !local || local.date !== date || !wallTime.test(end || '') || end > local.date + 'T' + local.time;
}

export function activeOffersOnDay(activeOffers, date, local) {
  if (!local || local.date !== date) return [];
  return activeOffers.filter(offer => offer.local_date === date &&
    local.time >= offer.start_time.slice(0, 5) && local.time < offer.end_time.slice(0, 5));
}

export function matchesHappyHourDate(verifiedHours, date) {
  return verifiedHours.some(event => event.event_type === 'happy_hour' && selectedDayHappening(event, date));
}

export function homeHappenings(events, activeOffers, date, local) {
  const rows = events.filter(event => event.event_type !== 'happy_hour' && selectedDayHappening(event, date, local));
  for (const offer of activeOffersOnDay(activeOffers, date, local)) {
    rows.push({
      id: offer.id, title: offer.title, start_time: date + 'T' + offer.start_time,
      end_time: date + 'T' + offer.end_time, active_offer: true,
      event_type: offer.kind === 'happy_hour' ? 'happy_hour' : 'specials',
    });
  }
  const unique = new Map();
  for (const event of rows) {
    const key = JSON.stringify([event.event_type, event.title?.trim().toLowerCase(),
      event.start_time.replace(' ', 'T').slice(0, 16)]);
    const previous = unique.get(key);
    if (!previous || event.active_offer || (!previous.ticket_url && event.ticket_url)) unique.set(key, event);
  }
  return [...unique.values()].sort((a, b) => {
    const isLive = row => happeningIsLive(row, local);
    return Number(isLive(b)) - Number(isLive(a)) ||
      a.start_time.replace(' ', 'T').localeCompare(b.start_time.replace(' ', 'T'));
  });
}

export function happeningIsLive(row, local) {
  if (!local || !row.end_time) return false;
  const now = local.date + 'T' + local.time;
  const start = row.start_time.replace(' ', 'T').slice(0, 16);
  const end = row.end_time.replace(' ', 'T').slice(0, 16);
  return wallTime.test(end) && start <= now && now < end;
}

export function homeHappeningEmoji(event, venueEmoji, indicator) {
  if (indicator === 'exceptional_happy_hour') return getEventIcon('happy_hour');
  // At established venues the scheduled glyph stays on the approved marker anchor.
  return indicator === 'deal' || markerActivityKinds.has(indicator)
    ? venueEmoji : getEventIcon(event?.event_type, '🎉');
}
