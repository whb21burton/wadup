export function scheduleOccursOn(row, date) {
  if (row.starts_on && row.starts_on > date || row.ends_on && row.ends_on < date) return false;
  return row.recurrence === 'weekly'
    ? Boolean(row.weekdays?.includes(new Date(date + 'T12:00:00Z').getUTCDay()))
    : row.event_date === date;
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
      title: override?.title ?? row.title, kind: override?.kind ?? row.kind,
      start: (override?.start_time ?? row.start_time)?.slice(0,5),
      end: (override?.end_time ?? row.end_time)?.slice(0,5),
      description: override?.description ?? row.description,
      source: override && typeof override === 'object' ? 'owner_correction' : (row.calendar_origin || 'schedule'),
    }];
  });
}
