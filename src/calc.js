// ── Time utilities ────────────────────────────────────────────────────────────

export function toMinutes(hm) {
  const [h, m] = hm.split(':').map(Number)
  return h * 60 + m
}

export function formatMinutes(totalMinutes) {
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  return `${h}:${String(m).padStart(2, '0')}`
}

// ── Per-day calculation ───────────────────────────────────────────────────────

/**
 * Calculate work / overtime / holiday-work minutes from a single record.
 * Returns all nulls when clockIn or clockOut is missing.
 */
export function calcWork(record, settings) {
  if (!record.clockIn || !record.clockOut) {
    return { workMinutes: null, overtimeMinutes: null, holidayWorkMinutes: null }
  }

  const workMinutes = Math.max(
    0,
    toMinutes(record.clockOut) - toMinutes(record.clockIn) - (record.breakMinutes ?? 0)
  )

  if (record.isHolidayWork) {
    return { workMinutes, overtimeMinutes: 0, holidayWorkMinutes: workMinutes }
  }

  const scheduledMinutes = Math.round((settings?.scheduledHours ?? 8) * 60)
  const overtimeMinutes  = Math.max(0, workMinutes - scheduledMinutes)
  return { workMinutes, overtimeMinutes, holidayWorkMinutes: null }
}

// ── Period aggregation ────────────────────────────────────────────────────────

/**
 * Aggregate a set of records for one pay period.
 */
export function calcPeriodSummary(records, settings) {
  const scheduledMinsPerDay = Math.round((settings?.scheduledHours ?? 8) * 60)
  const overtimeRate        = settings?.overtimeRate  ?? null
  const holidayRate         = settings?.holidayRate   ?? null
  const monthlySalary       = settings?.monthlySalary ?? null

  let workedDays = 0, overtimeDays = 0, holidayDays = 0
  let totalWorkMinutes = 0, scheduledWorkMinutes = 0
  let totalOvertimeMinutes = 0, totalHolidayMinutes = 0

  for (const rec of records) {
    const { workMinutes, overtimeMinutes } = calcWork(rec, settings)
    if (workMinutes == null) continue

    workedDays++
    totalWorkMinutes += workMinutes

    if (rec.isHolidayWork) {
      holidayDays++
      totalHolidayMinutes += workMinutes
    } else {
      scheduledWorkMinutes  += Math.min(workMinutes, scheduledMinsPerDay)
      totalOvertimeMinutes  += overtimeMinutes
      if (overtimeMinutes > 0) overtimeDays++
    }
  }

  const avgWorkMinutes     = workedDays    > 0 ? Math.round(totalWorkMinutes    / workedDays)    : 0
  const avgOvertimeMinutes = overtimeDays  > 0 ? Math.round(totalOvertimeMinutes / overtimeDays) : 0

  const overtimePay = overtimeRate != null
    ? Math.round(totalOvertimeMinutes / 60 * overtimeRate)
    : null

  const holidayPay = holidayRate != null
    ? Math.round(totalHolidayMinutes / 60 * holidayRate)
    : null

  let estimatedPay = null
  if (monthlySalary != null) {
    const canCalcOT      = overtimeRate != null || totalOvertimeMinutes === 0
    const canCalcHoliday = holidayRate  != null || totalHolidayMinutes  === 0
    if (canCalcOT && canCalcHoliday) {
      estimatedPay = monthlySalary + (overtimePay ?? 0) + (holidayPay ?? 0)
    }
  }

  return {
    workedDays,
    overtimeDays,
    holidayDays,
    totalWorkMinutes,
    scheduledWorkMinutes,
    totalOvertimeMinutes,
    totalHolidayMinutes,
    avgWorkMinutes,
    avgOvertimeMinutes,
    overtimePay,
    holidayPay,
    monthlySalary,
    estimatedPay,
  }
}

// ── Period navigation helpers ─────────────────────────────────────────────────

export function dateToStr(date) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`
}

/**
 * Compute the start and end dates of a pay period.
 * offset=0 → current period, -1 → previous, +1 → next.
 */
export function getPeriodBounds(closingDay, offset) {
  const today = new Date()
  let endYear  = today.getFullYear()
  let endMonth = today.getMonth() + 1   // 1-based

  if (today.getDate() > closingDay) {
    endMonth++
    if (endMonth > 12) { endMonth = 1; endYear++ }
  }

  endMonth += offset
  while (endMonth > 12) { endMonth -= 12; endYear++ }
  while (endMonth < 1)  { endMonth += 12; endYear-- }

  const endDate = new Date(endYear, endMonth - 1, closingDay)

  let startMonth = endMonth - 1
  let startYear  = endYear
  if (startMonth < 1) { startMonth = 12; startYear-- }
  const startDate = new Date(startYear, startMonth - 1, closingDay + 1)

  return { startDate, endDate }
}

export function formatPeriodLabel(startDate, endDate) {
  const fmt = d => `${d.getFullYear()}年${d.getMonth()+1}月${d.getDate()}日`
  return `${fmt(startDate)}〜${fmt(endDate)}`
}

export function getDatesInRange(startDate, endDate) {
  const dates = []
  const cur   = new Date(startDate)
  while (cur <= endDate) {
    dates.push(new Date(cur))
    cur.setDate(cur.getDate() + 1)
  }
  return dates
}

/**
 * Sum 12 calcPeriodSummary results into annual totals.
 */
export function calcAnnualTotal(summaries, settings) {
  const overtimeRate = settings?.overtimeRate ?? null
  const holidayRate  = settings?.holidayRate  ?? null

  let totalOvertimeMinutes = 0
  let totalHolidayMinutes  = 0
  let totalOvertimePay     = overtimeRate != null ? 0 : null
  let totalHolidayPay      = holidayRate  != null ? 0 : null

  for (const s of summaries) {
    totalOvertimeMinutes += s.totalOvertimeMinutes
    totalHolidayMinutes  += s.totalHolidayMinutes
    if (totalOvertimePay != null) totalOvertimePay += (s.overtimePay ?? 0)
    if (totalHolidayPay  != null) totalHolidayPay  += (s.holidayPay  ?? 0)
  }

  return {
    totalOvertimeMinutes,
    totalHolidayMinutes,
    totalExtraMinutes: totalOvertimeMinutes + totalHolidayMinutes,
    totalOvertimePay,
    totalHolidayPay,
  }
}
