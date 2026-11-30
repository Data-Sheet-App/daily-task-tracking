import { format as fnsFormat } from 'date-fns'
import { toZonedTime, fromZonedTime } from 'date-fns-tz'

let currentTz = 'Asia/Kolkata'
export function setAppTimeZone(tz: string) { if (tz) currentTz = tz }
export function getAppTimeZone() { return currentTz }

export const DISPLAY_FORMAT = 'dd-MMM-yy hh:mm a'

/** Formats a UTC ISO timestamp in the configured time zone, e.g. 30-Nov-26 09:30 AM */
export function fmtDateTime(iso?: string | null, pattern = DISPLAY_FORMAT): string {
  if (!iso) return ''
  return fnsFormat(toZonedTime(new Date(iso), currentTz), pattern)
}
export function fmtDate(iso?: string | null) { return fmtDateTime(iso, 'dd-MMM-yy') }

/** Converts a UTC ISO string to the value of a <input type="datetime-local"> in the app time zone */
export function toLocalInput(iso?: string | null): string {
  if (!iso) return ''
  return fnsFormat(toZonedTime(new Date(iso), currentTz), "yyyy-MM-dd'T'HH:mm")
}
/** Converts a datetime-local value (app time zone) into a UTC ISO string */
export function fromLocalInput(v?: string | null): string | null {
  if (!v) return null
  return fromZonedTime(v, currentTz).toISOString()
}

/** Start of the day (app tz) containing `d`, as UTC Date */
export function startOfAppDay(d: Date = new Date()): Date {
  const z = toZonedTime(d, currentTz)
  return fromZonedTime(fnsFormat(z, "yyyy-MM-dd'T'00:00:00"), currentTz)
}
export function addDays(d: Date, n: number) { return new Date(d.getTime() + n * 86400000) }

export function fmtDuration(minutes?: number | null): string {
  if (minutes == null) return ''
  const m = Math.abs(Math.round(minutes))
  const d = Math.floor(m / 1440)
  const h = Math.floor((m % 1440) / 60)
  const mm = m % 60
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${mm}m`
  return `${mm}m`
}

export function fmtRemaining(minutes?: number | null): string {
  if (minutes == null) return ''
  return minutes >= 0 ? `${fmtDuration(minutes)} left` : `${fmtDuration(minutes)} overdue`
}
