import { describe, it, expect } from 'vitest'
import { fmtDateTime, fromLocalInput, toLocalInput, fmtDuration, fmtRemaining, setAppTimeZone } from './format'

describe('format', () => {
  setAppTimeZone('Asia/Kolkata')
  it('formats as dd-MMM-yy hh:mm a in app time zone', () => {
    expect(fmtDateTime('2026-11-30T04:00:00Z')).toBe('30-Nov-26 09:30 AM')
  })
  it('round-trips datetime-local values through UTC', () => {
    const iso = fromLocalInput('2026-11-30T09:30')!
    expect(iso).toBe('2026-11-30T04:00:00.000Z')
    expect(toLocalInput(iso)).toBe('2026-11-30T09:30')
  })
  it('formats durations', () => {
    expect(fmtDuration(45)).toBe('45m')
    expect(fmtDuration(125)).toBe('2h 5m')
    expect(fmtDuration(3000)).toBe('2d 2h')
    expect(fmtRemaining(-90)).toBe('1h 30m overdue')
  })
})
