import {formatTime} from './data.js';

export function publicWeekdayHours(schedule, day) {
  const periods = new Set(schedule
    .filter(row => row.day_of_week === day && row.open_time && row.close_time)
    .sort((left, right) => left.open_time.localeCompare(right.open_time))
    .map(row => formatTime(row.open_time) + ' – ' + formatTime(row.close_time)));
  return periods.size ? [...periods].join(', ') : 'Hours unavailable';
}

export function researchedVenueHours(raw, today) {
  if (raw?.research_version !== 1 || !Array.isArray(raw.weekly) || raw.weekly.length !== 7) return null;
  return {
    weekly: raw.weekly,
    holidays: Object.entries(raw.exceptions ?? {})
      .filter(([date, hours]) => date >= today && typeof hours === 'string')
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, hours]) => ({date, hours})),
  };
}

export function selectedVenueHours(date, business, raw, schedule = []) {
  const closure = business?.closure;
  if (closure && closure.start <= date && date <= closure.end) return 'Temporarily closed';

  const researched = business ? null : researchedVenueHours(raw, date);
  const holidays = business?.holidays ?? researched?.holidays;
  const exception = holidays?.find(row => row.date === date);
  if (exception) return exception.hours || 'Holiday hours unconfirmed';

  // The calendar date is local to the venue. Avoid shifting it to another weekday.
  const weekday = new Date(date + 'T12:00:00Z').getUTCDay();
  const weekly = business?.hours ?? researched?.weekly;
  if (weekly?.some(Boolean)) return weekly[weekday] || 'Hours unavailable';
  return publicWeekdayHours(schedule, weekday);
}
