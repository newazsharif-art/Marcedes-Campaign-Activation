/** All times are shown in Malaysia Time (MYT, UTC+8) and labelled "MYT". */
export const TIME_ZONE = 'Asia/Kuala_Lumpur';

const dateTimeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "3 Dec 2026, 10:05 MYT" */
export function formatMyt(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${dateTimeFmt.format(d)} MYT`;
}

const dateFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

/** Calendar date (YYYY-MM-DD, no time zone) → "24 Dec 2026". */
export function formatDate(ymd: string | null | undefined, empty = 'Not given'): string {
  if (!ymd) return empty;
  const d = new Date(`${ymd}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? ymd : dateFmt.format(d);
}
