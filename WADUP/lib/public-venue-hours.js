import {formatTime} from './data.js';

export function publicWeekdayHours(schedule, day) {
  const periods = new Set(schedule
    .filter(row => row.day_of_week === day && row.open_time && row.close_time)
    .sort((left, right) => left.open_time.localeCompare(right.open_time))
    .map(row => formatTime(row.open_time) + ' – ' + formatTime(row.close_time)));
  return periods.size ? [...periods].join(', ') : 'Hours unavailable';
}
