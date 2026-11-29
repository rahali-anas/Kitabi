/**
 * DeepSeek V4 peak / off-peak pricing calendar.
 *
 * Official rule (DeepSeek API pricing page, footnote 2): off-peak prices are
 * half of peak prices. Peak hours are Beijing time (Asia/Shanghai, UTC+8)
 * Monday through Friday, excluding Chinese statutory public holidays,
 * 09:00-12:00 and 14:00-18:00. Every other moment — including all of Saturday,
 * Sunday, and Chinese public holidays — is off-peak.
 *
 * This module is shared by both halves of the plugin: it has no imports and no
 * Node or DOM dependencies, so the Host half imports it directly and the Client
 * bundle loads the same file through the plugin's own module request.
 *
 * Source of truth: https://api-docs.deepseek.com/quick_start/pricing/
 */

/** Peak windows as minutes after Beijing midnight, half-open `[start, end)`. */
export const PEAK_WINDOWS = Object.freeze([
  Object.freeze({ start: 9 * 60, end: 12 * 60 }),
  Object.freeze({ start: 14 * 60, end: 18 * 60 }),
])

/** Length of one Beijing day in minutes. */
const DAY_MINUTES = 24 * 60

/** UTC offset of the billing calendar (Asia/Shanghai, no DST). */
const BEIJING_OFFSET_MINUTES = 8 * 60

/**
 * All-day off-peak dates from the State Council holiday arrangements, as
 * declared in the official pricing page's "中国法定节假日" clause.
 *
 * `2026-11-01` and `2027-01-01` brackets a range whose rows below have NOT been
 * cross-checked against the State Council notice; `2027` lists the days most
 * announcements include, so a wrong row can only shift one day's phase.
 * Replace these rows with the exact official list, or import it with
 * `setHolidayCalendar()` from a patch layer.
 */
export const DEFAULT_HOLIDAYS = Object.freeze([
  // 2025 (verified: official Spring Festival / National Day arrangements).
  '2025-01-01',
  '2025-01-28', '2025-01-29', '2025-01-30', '2025-01-31', '2025-02-01', '2025-02-02', '2025-02-03', '2025-02-04',
  '2025-04-04', '2025-04-05', '2025-04-06',
  '2025-05-01', '2025-05-02', '2025-05-03', '2025-05-04', '2025-05-05',
  '2025-05-31', '2025-06-01', '2025-06-02',
  '2025-10-01', '2025-10-02', '2025-10-03', '2025-10-04', '2025-10-05', '2025-10-06', '2025-10-07', '2025-10-08',
  // 2026 (unverified rows).
  '2026-01-01', '2026-01-02', '2026-01-03',
  '2026-02-15', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-02-21', '2026-02-22', '2026-02-23',
  '2026-04-04', '2026-04-05', '2026-04-06',
  '2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04', '2026-05-05',
  '2026-06-19', '2026-06-20', '2026-06-21',
  '2026-09-25', '2026-09-26', '2026-09-27',
  '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07',
  // 2027 (unverified rows).
  '2027-01-01', '2027-01-02', '2027-01-03',
  '2027-02-05', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09', '2027-02-10', '2027-02-11',
  '2027-04-03', '2027-04-04', '2027-04-05',
  '2027-05-01', '2027-05-02', '2027-05-03', '2027-05-04', '2027-05-05',
  '2027-06-09', '2027-06-10', '2027-06-11',
  '2027-09-15', '2027-09-16', '2027-09-17',
  '2027-10-01', '2027-10-02', '2027-10-03', '2027-10-04', '2027-10-05', '2027-10-06', '2027-10-07',
])

/** The extra all-day holiday dates added by the most recent calendar import. */
let imported = []

/**
 * Replace the built-in holiday rows for a year range.
 * @param dates - `YYYY-MM-DD` Beijing dates that are fully off-peak.
 * @param years - optional year range whose built-in rows are replaced; omit to
 *   add to the built-in calendar without replacing anything.
 * @returns the size of the effective calendar.
 */
export function setHolidayCalendar(dates, years) {
  const next = new Set(DEFAULT_HOLIDAYS)
  if (years !== undefined) {
    for (const year of years) {
      for (const date of next) if (date.startsWith(`${year}-`)) next.delete(date)
    }
  }
  for (const date of dates) {
    if (!DATE_PATTERN.test(date)) throw new TypeError(`not a YYYY-MM-DD date: ${date}`)
    next.add(date)
  }
  imported = [...next]
  return imported.length
}

/** The effective all-day holiday calendar. */
export function holidayCalendar() {
  return imported.length > 0 ? imported : DEFAULT_HOLIDAYS
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/** Lookup set for the effective calendar, rebuilt when the import changes. */
let holidayIndex = { source: DEFAULT_HOLIDAYS, set: new Set(DEFAULT_HOLIDAYS) }

function holidays() {
  const source = holidayCalendar()
  if (holidayIndex.source !== source) holidayIndex = { source, set: new Set(source) }
  return holidayIndex.set
}

/**
 * Split an instant into Beijing calendar fields.
 * @param instant - epoch milliseconds of the wall clock reading to describe.
 * @returns the Beijing date key and minute of the day.
 */
export function beijingFields(instant) {
  const shifted = new Date(instant + BEIJING_OFFSET_MINUTES * 60_000)
  const year = shifted.getUTCFullYear()
  const month = shifted.getUTCMonth() + 1
  const day = shifted.getUTCDate()
  return {
    date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    /** 0 = Sunday … 6 = Saturday. */
    weekday: shifted.getUTCDay(),
    minute: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  }
}

/**
 * Whether one Beijing calendar moment is inside a peak window.
 * @param fields - result of {@link beijingFields}.
 * @returns true during a weekday peak window of a working day.
 */
export function isPeakFields(fields) {
  if (fields.weekday === 0 || fields.weekday === 6) return false
  if (holidays().has(fields.date)) return false
  return PEAK_WINDOWS.some(window => fields.minute >= window.start && fields.minute < window.end)
}

/**
 * Whether an instant is billed at peak prices.
 * @param instant - epoch milliseconds.
 * @returns true during peak hours.
 */
export function isPeakAt(instant) {
  return isPeakFields(beijingFields(instant))
}

/**
 * Find the next moment the phase changes, at minute resolution, and describe
 * the segment the instant falls in.
 * @param instant - epoch milliseconds.
 * @returns the phase now, when it started, and when it ends.
 */
export function phaseWindow(instant) {
  const fields = beijingFields(instant)
  const peak = isPeakFields(fields)
  const minuteStart = instant - (instant % 60_000)
  // Minutes from the instant's Beijing day start to any minute of a later day.
  const step = (dayOffset, minute) => minuteStart + (dayOffset * DAY_MINUTES + minute - fields.minute) * 60_000
  const peakWindowAt = (instantFields) => PEAK_WINDOWS
    .find(window => instantFields.minute >= window.start && instantFields.minute < window.end)
  const isPeakMinute = (candidate) => isPeakFields(beijingFields(candidate))

  if (peak) {
    const window = peakWindowAt(fields)
    return { peak, start: step(0, window.start), end: step(0, window.end) }
  }

  // Off-peak: the first peak minute is the start of the next peak window on a
  // working day, searched over the current day and then the next seven (a week
  // always contains a working weekday for any holiday calendar).
  let end
  for (let dayOffset = 0; dayOffset <= 7 && end === undefined; dayOffset += 1) {
    const from = dayOffset === 0 ? fields.minute : 0
    for (const window of PEAK_WINDOWS) {
      // A window already finished today cannot start the next peak stretch.
      if (window.end <= from) continue
      const candidate = step(dayOffset, window.start)
      if (isPeakMinute(candidate)) {
        end = candidate
        break
      }
    }
  }
  end ??= step(7, 0)

  // Off-peak began when the previous peak ended; when no peak is behind it in
  // the last week, the stretch started with the day.
  let start = minuteStart
  for (let back = minuteStart - 60_000, steps = 0; steps < 8 * DAY_MINUTES; steps += 1, back -= 60_000) {
    const previous = beijingFields(back)
    if (!isPeakFields(previous)) continue
    const window = peakWindowAt(previous)
    start = back + 60_000 + (window.end - previous.minute - 1) * 60_000
    break
  }
  return { peak, start, end }
}

/**
 * The pricing snapshot published to Clients, the agent tool, and the queue.
 * @param instant - epoch milliseconds of the wall clock reading to describe.
 * @returns a JSON-safe description of the current price phase.
 */
export function pricingSnapshot(instant) {
  const window = phaseWindow(instant)
  const fields = beijingFields(instant)
  return {
    phase: window.peak ? 'peak' : 'off-peak',
    isPeak: window.peak,
    /** Instants are minute-aligned epoch milliseconds. */
    windowStart: window.start,
    windowEnd: window.end,
    /** Seconds until the phase flips. */
    secondsToSwitch: Math.max(0, Math.round((window.end - instant) / 1000)),
    /** `YYYY-MM-DD` of the Beijing day the instant falls in. */
    beijingDate: fields.date,
    /** 0 = Sunday … 6 = Saturday. */
    weekday: fields.weekday,
    /** `HH:MM` Beijing clock reading. */
    beijingTime: `${String(Math.floor(fields.minute / 60)).padStart(2, '0')}:${String(fields.minute % 60).padStart(2, '0')}`,
    /** Whether today is a statutory-holiday row (hence all-day off-peak). */
    holiday: holidays().has(fields.date),
    /** Peak windows, for display. */
    peakWindows: PEAK_WINDOWS.map(window => ({ start: window.start, end: window.end })),
  }
}

/**
 * Official V4 list prices in CNY per million tokens, peak vs off-peak.
 * Off-peak is exactly half of peak per the pricing-page footnote.
 */
export const PRICE_TABLE = Object.freeze({
  'deepseek-flash': { cacheHit: [0.04, 0.02], cacheMiss: [2, 1], output: [8, 4] },
  'deepseek-v4-pro': { cacheHit: [0.30, 0.15], cacheMiss: [9, 4.5], output: [27, 13.5] },
})

/**
 * Resolve one model's current list price row.
 * @param model - model id as sent to the API.
 * @param peak - whether the peak column applies.
 * @returns coupon prices per million tokens, or undefined for an unknown model.
 */
export function priceOf(model, peak) {
  const row = PRICE_TABLE[model]
  if (row === undefined) return undefined
  const column = peak ? 0 : 1
  return { cacheHit: row.cacheHit[column], cacheMiss: row.cacheMiss[column], output: row.output[column], unit: 'CNY / 1M tokens' }
}
