// Only explicit meal listings qualify. Brunch drinks and cocktail specials
// alone do not establish that a restaurant serves brunch.
export function scheduleKind(kind,title) {
  return kind==='food_special' && /^(?:(?:weekend|saturday|sunday) )?brunch(?: with .+)?$/i.test(title?.trim())
    ? 'brunch' : kind;
}

export function scheduleOccursOn(row, date) {
  if (row.starts_on && row.starts_on > date || row.ends_on && row.ends_on < date) return false;
  if (row.recurrence !== 'weekly') return row.event_date === date;
  const day = new Date(date + 'T12:00:00Z');
  const weekday = day.getUTCDay();
  if (!row.weekdays?.includes(weekday)) return false;
  if (row.month_ordinals?.length) {
    const ordinal = Math.ceil(day.getUTCDate() / 7);
    const nextWeek = new Date(day);
    nextWeek.setUTCDate(day.getUTCDate() + 7);
    return row.month_ordinals.includes(ordinal) ||
      (row.month_ordinals.includes(-1) && nextWeek.getUTCMonth() !== day.getUTCMonth());
  }
  if (row.week_interval === 2) {
    if (!row.starts_on) return false;
    const anchor = new Date(row.starts_on + 'T12:00:00Z');
    const days = (day - anchor) / 86400000;
    return Math.floor((days + anchor.getUTCDay()) / 7) % 2 === 0;
  }
  return true;
}

export function scheduleOccurrencesOn(row, date) {
  if (row.is_active === false || (row.publication_ends_before && date >= row.publication_ends_before)) return [];
  const overrides = row.occurrence_overrides ?? {};
  const originals = Object.keys(overrides).filter(original =>
    original !== date && overrides[original]?.date === date);
  if (scheduleOccursOn(row,date) && (!overrides[date]?.date || overrides[date].date === date)) originals.unshift(date);
  return originals.flatMap(original => {
    const override = overrides[original];
    if (!scheduleOccursOn(row,original) || override === 'deleted' || override === 'canceled' || override?.status === 'canceled') return [];
    return [{
      id: `schedule-${row.id}-${original}`, itemId: row.id, originalDate: original, date,
      title: override?.title ?? row.title, kind: scheduleKind(override?.kind ?? row.kind,override?.title ?? row.title),
      start: (override?.start_time ?? row.start_time)?.slice(0,5),
      end: (override?.end_time ?? row.end_time)?.slice(0,5),
      description: override?.description ?? row.description,
      source: override && typeof override === 'object' ? 'owner_correction' : (row.calendar_origin || 'schedule'),
    }];
  });
}
