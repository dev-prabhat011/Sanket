/** Formatting helpers shared across the dialer screens. */

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** Human duration for call rows: "4m 12s", "48s", or a dash for missed calls. */
export function formatDurationLabel(totalSeconds: number): string {
  if (totalSeconds <= 0) return '—';
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) return `${seconds}s`;
  return `${minutes}m ${seconds}s`;
}

function timeOfDay(date: Date): string {
  let hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const suffix = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  return `${hours}:${minutes} ${suffix}`;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** "Today, 2:14 PM" / "Yesterday, 8:41 PM" / "Tue, 12 Aug, 6:02 PM" */
export function formatTimestamp(epochMs: number): string {
  const date = new Date(epochMs);
  const now = new Date();

  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;

  if (epochMs >= startOfToday) return `Today, ${timeOfDay(date)}`;
  if (epochMs >= startOfYesterday) return `Yesterday, ${timeOfDay(date)}`;

  return `${DAYS[date.getDay()]}, ${date.getDate()} ${MONTHS[date.getMonth()]}, ${timeOfDay(date)}`;
}

/** Compact label used on the right side of a recents row. */
export function formatShortTimestamp(epochMs: number): string {
  const date = new Date(epochMs);
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();

  if (epochMs >= startOfToday) return timeOfDay(date);
  if (epochMs >= startOfToday - 24 * 60 * 60 * 1000) return 'Yesterday';
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}
