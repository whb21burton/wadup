export function scheduleTimeLabel(entry,formatTime) {
  if (entry.start) return [formatTime(entry.start),formatTime(entry.end)].filter(Boolean).join(' – ');
  if (entry.kind==='brunch' && entry.end) return 'Until '+formatTime(entry.end);
  if (!entry.end && entry.kind==='happy_hour' &&
      /^all[- ]day happy hour$/i.test(entry.title?.trim()) &&
      /^Every day during operating hours\.(?:\s|$)/i.test(entry.description?.trim())) {
    return 'During operating hours';
  }
  return 'Time not listed';
}
