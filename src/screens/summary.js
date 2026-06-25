import { getRecordsInRange } from '../db.js'
import {
  calcPeriodSummary, calcAnnualTotal, formatMinutes,
  dateToStr, getPeriodBounds, formatPeriodLabel,
} from '../calc.js'

let _settings     = null
let _periodOffset = 0
let _activeView   = 'monthly'

// ── Helpers ───────────────────────────────────────────────────────────────────

function setText(id, text) {
  const el = document.getElementById(id)
  if (el) el.textContent = text
}

function setRowValue(id, text, isDim = false) {
  const el = document.getElementById(id)
  if (!el) return
  el.textContent = text
  el.className   = isDim ? 'row-value dim' : 'row-value'
}

function setMiniValue(id, text, isDim = false) {
  const el = document.getElementById(id)
  if (!el) return
  el.textContent = text
  el.className   = isDim ? 'mini-value dim' : 'mini-value'
}

function fmoney(amount) {
  return amount != null ? `¥${amount.toLocaleString()}` : null
}

// ── Annual period builder ─────────────────────────────────────────────────────

function getAnnualPeriods(closingDay, baseOffset) {
  // Returns 12 periods: [0] = newest (baseOffset), [11] = oldest (baseOffset-11)
  return Array.from({ length: 12 }, (_, i) =>
    getPeriodBounds(closingDay, baseOffset - i)
  )
}

// ── Monthly refresh ───────────────────────────────────────────────────────────

async function refreshSummary() {
  const closingDay = _settings?.closingDay ?? 20
  const { startDate, endDate } = getPeriodBounds(closingDay, _periodOffset)
  const periodLabel = formatPeriodLabel(startDate, endDate)

  setText('sum-period-label', periodLabel)

  const records = await getRecordsInRange(dateToStr(startDate), dateToStr(endDate))
  const s = calcPeriodSummary(records, _settings)

  // Hero card
  const heroCard  = document.getElementById('summary-hero-card')
  const heroValue = document.getElementById('summary-hero-value')
  const warnText  = document.getElementById('summary-warning-text')

  const totalExtraMinutes = s.totalOvertimeMinutes + s.totalHolidayMinutes
  if (heroValue) heroValue.textContent = formatMinutes(totalExtraMinutes)

  if (heroCard && warnText) {
    heroCard.classList.remove('hero-warning', 'hero-danger')
    warnText.textContent = ''

    const threshold = ((_settings?.overtimeWarning) ?? 45) * 60
    if (threshold > 0) {
      if (totalExtraMinutes > threshold) {
        heroCard.classList.add('hero-danger')
        warnText.textContent = '設定した残業時間を超過しています'
      } else if (totalExtraMinutes === threshold) {
        heroCard.classList.add('hero-warning')
        warnText.textContent = '設定した残業時間に到達しました'
      }
    }
  }

  // Grid
  setText('summary-overtime-pay',   fmoney(s.overtimePay) ?? '未設定')
  setText('summary-overtime-hours', formatMinutes(s.totalOvertimeMinutes))
  setText('summary-holiday-hours',  formatMinutes(s.totalHolidayMinutes))
  setText('summary-holiday-pay',    fmoney(s.holidayPay) ?? '未設定')

  // Detail
  setText('detail-period',         periodLabel)
  setText('detail-worked-days',    `${s.workedDays} 日`)
  setText('detail-total-work',     formatMinutes(s.totalWorkMinutes))
  setText('detail-scheduled-work', formatMinutes(s.scheduledWorkMinutes))
  setText('detail-overtime',       formatMinutes(s.totalOvertimeMinutes))
  setText('detail-holiday-hours',  formatMinutes(s.totalHolidayMinutes))
  setText('detail-avg-work',       formatMinutes(s.avgWorkMinutes))
  setText('detail-avg-overtime',   formatMinutes(s.avgOvertimeMinutes))

  setRowValue('detail-salary',
    s.monthlySalary != null ? `¥${s.monthlySalary.toLocaleString()}` : '未設定',
    s.monthlySalary == null)

  setRowValue('detail-estimated',
    s.estimatedPay != null ? `¥${s.estimatedPay.toLocaleString()}` : '未設定',
    s.estimatedPay == null)
}

// ── Annual refresh ────────────────────────────────────────────────────────────

async function refreshAnnual() {
  const closingDay = _settings?.closingDay ?? 20
  const periods    = getAnnualPeriods(closingDay, _periodOffset)  // [0]=newest

  // Period nav label: "YYYY年M月〜YYYY年M月 (12期間)"
  const oldestEnd = periods[11].endDate
  const newestEnd = periods[0].endDate
  setText('sum-period-label',
    `${oldestEnd.getFullYear()}年${oldestEnd.getMonth()+1}月〜` +
    `${newestEnd.getFullYear()}年${newestEnd.getMonth()+1}月（12期間）`)

  // Fetch all records for the full range in one DB call
  const rangeStart = dateToStr(periods[11].startDate)
  const rangeEnd   = dateToStr(periods[0].endDate)
  const allRecords = await getRecordsInRange(rangeStart, rangeEnd)

  // Per-period summaries (filter from the bulk fetch)
  const summaries = periods.map(({ startDate, endDate }) => {
    const s = dateToStr(startDate)
    const e = dateToStr(endDate)
    return calcPeriodSummary(
      allRecords.filter(r => r.date >= s && r.date <= e),
      _settings
    )
  })

  // Annual totals
  const annual = calcAnnualTotal(summaries, _settings)

  setText('annual-total-extra',    formatMinutes(annual.totalExtraMinutes))
  setText('annual-total-overtime', formatMinutes(annual.totalOvertimeMinutes))
  setText('annual-total-holiday',  formatMinutes(annual.totalHolidayMinutes))
  setMiniValue('annual-total-ot-pay',
    annual.totalOvertimePay != null ? `¥${annual.totalOvertimePay.toLocaleString()}` : '未設定',
    annual.totalOvertimePay == null)
  setMiniValue('annual-total-hol-pay',
    annual.totalHolidayPay != null ? `¥${annual.totalHolidayPay.toLocaleString()}` : '未設定',
    annual.totalHolidayPay == null)

  // 12-period list
  const listEl = document.getElementById('annual-period-list')
  if (!listEl) return

  listEl.innerHTML = periods.map(({ startDate, endDate }, i) => {
    const s          = summaries[i]
    const totalExtra = s.totalOvertimeMinutes + s.totalHolidayMinutes
    const otPay      = s.overtimePay != null ? `¥${s.overtimePay.toLocaleString()}` : '未設定'
    const holPay     = s.holidayPay  != null ? `¥${s.holidayPay.toLocaleString()}`  : '未設定'
    const closing    = `${endDate.getFullYear()}年${endDate.getMonth()+1}月締め`
    const range      = `${startDate.getMonth()+1}月${startDate.getDate()}日〜` +
                       `${endDate.getMonth()+1}月${endDate.getDate()}日`

    return `<div class="card annual-period-card">
      <div class="annual-period-head">
        <span class="annual-period-month">${closing}</span>
        <span class="annual-period-range">${range}</span>
      </div>
      <div class="mini-item">
        <span class="mini-label">通常残業</span>
        <span class="mini-value">${formatMinutes(s.totalOvertimeMinutes)}</span>
      </div>
      <div class="mini-item">
        <span class="mini-label">休日出勤</span>
        <span class="mini-value">${formatMinutes(s.totalHolidayMinutes)}</span>
      </div>
      <div class="mini-item annual-total-row">
        <span class="mini-label">合計</span>
        <span class="mini-value annual-total-value">${formatMinutes(totalExtra)}</span>
      </div>
      <div class="mini-item">
        <span class="mini-label">残業代</span>
        <span class="mini-value${s.overtimePay == null ? ' dim' : ''}">${otPay}</span>
      </div>
      <div class="mini-item">
        <span class="mini-label">休日手当</span>
        <span class="mini-value${s.holidayPay == null ? ' dim' : ''}">${holPay}</span>
      </div>
    </div>`
  }).join('')
}

// ── Render ────────────────────────────────────────────────────────────────────

export function renderSummary() {
  return `
    <div class="screen-inner">

      <div class="card sum-period-card">
        <div class="period-nav">
          <button class="period-btn" id="sum-prev">＜ 前月</button>
          <span class="period-label" id="sum-period-label">読込中…</span>
          <button class="period-btn" id="sum-next">翌月 ＞</button>
        </div>
      </div>

      <div class="view-toggle">
        <button class="toggle-btn active" id="sum-toggle-monthly">月間</button>
        <button class="toggle-btn"        id="sum-toggle-annual">年間</button>
      </div>

      <!-- ── Monthly view ── -->
      <div id="sum-monthly-view">

        <div class="card summary-hero-card" id="summary-hero-card">
          <div class="summary-hero">
            <div class="summary-hero-label">今月の時間外労働 合計</div>
            <div class="summary-hero-value" id="summary-hero-value">0:00</div>
            <div class="summary-warning-text" id="summary-warning-text"></div>
          </div>
        </div>

        <div class="summary-grid">
          <div class="summary-cell">
            <div class="summary-cell-label">通常残業時間</div>
            <div class="summary-cell-value" id="summary-overtime-hours">--</div>
          </div>
          <div class="summary-cell">
            <div class="summary-cell-label">休日出勤時間</div>
            <div class="summary-cell-value" id="summary-holiday-hours">--</div>
          </div>
          <div class="summary-cell">
            <div class="summary-cell-label">残業代概算</div>
            <div class="summary-cell-value" id="summary-overtime-pay">--</div>
          </div>
          <div class="summary-cell">
            <div class="summary-cell-label">休日出勤手当</div>
            <div class="summary-cell-value" id="summary-holiday-pay">--</div>
          </div>
        </div>

        <div class="card">
          <div class="card-title">詳細</div>
          <div class="row-item">
            <span class="row-label">集計期間</span>
            <span class="row-value" id="detail-period" style="font-size:12px">--</span>
          </div>
          <div class="row-item">
            <span class="row-label">就業日数</span>
            <span class="row-value" id="detail-worked-days">-- 日</span>
          </div>
          <div class="row-item">
            <span class="row-label">総勤務時間</span>
            <span class="row-value" id="detail-total-work">--:--</span>
          </div>
          <div class="row-item">
            <span class="row-label">所定内労働時間</span>
            <span class="row-value" id="detail-scheduled-work">--:--</span>
          </div>
          <div class="row-item">
            <span class="row-label">通常残業時間</span>
            <span class="row-value" id="detail-overtime">--:--</span>
          </div>
          <div class="row-item">
            <span class="row-label">休日出勤時間</span>
            <span class="row-value" id="detail-holiday-hours">--:--</span>
          </div>
          <div class="row-item">
            <span class="row-label">平均勤務時間</span>
            <span class="row-value" id="detail-avg-work">--:--</span>
          </div>
          <div class="row-item">
            <span class="row-label">平均残業時間</span>
            <span class="row-value" id="detail-avg-overtime">--:--</span>
          </div>
          <div class="row-item">
            <span class="row-label">基本給</span>
            <span class="row-value" id="detail-salary">--</span>
          </div>
          <div class="row-item">
            <span class="row-label">給与概算</span>
            <span class="row-value" id="detail-estimated">--</span>
          </div>
        </div>

      </div><!-- /#sum-monthly-view -->

      <!-- ── Annual view ── -->
      <div id="sum-annual-view" style="display:none">

        <div class="card">
          <div class="card-title">12期間 合計</div>
          <div class="mini-item">
            <span class="mini-label">時間外労働合計</span>
            <span class="mini-value" id="annual-total-extra">0:00</span>
          </div>
          <div class="mini-item">
            <span class="mini-label">通常残業時間</span>
            <span class="mini-value" id="annual-total-overtime">0:00</span>
          </div>
          <div class="mini-item">
            <span class="mini-label">休日出勤時間</span>
            <span class="mini-value" id="annual-total-holiday">0:00</span>
          </div>
          <div class="mini-item">
            <span class="mini-label">通常残業代合計</span>
            <span class="mini-value" id="annual-total-ot-pay">--</span>
          </div>
          <div class="mini-item">
            <span class="mini-label">休日出勤手当合計</span>
            <span class="mini-value" id="annual-total-hol-pay">--</span>
          </div>
        </div>

        <div id="annual-period-list"></div>

      </div><!-- /#sum-annual-view -->

    </div>`
}

// ── Mount ─────────────────────────────────────────────────────────────────────

export function onSummaryMounted(settings) {
  _settings     = settings
  _periodOffset = 0
  _activeView   = 'monthly'

  // Period navigation — step size depends on active view
  document.getElementById('sum-prev')?.addEventListener('click', async () => {
    if (_activeView === 'annual') {
      _periodOffset -= 12
      await refreshAnnual()
    } else {
      _periodOffset--
      await refreshSummary()
    }
  })
  document.getElementById('sum-next')?.addEventListener('click', async () => {
    if (_activeView === 'annual') {
      _periodOffset += 12
      await refreshAnnual()
    } else {
      _periodOffset++
      await refreshSummary()
    }
  })

  // View toggle
  const monthlyView = document.getElementById('sum-monthly-view')
  const annualView  = document.getElementById('sum-annual-view')
  const btnMonthly  = document.getElementById('sum-toggle-monthly')
  const btnAnnual   = document.getElementById('sum-toggle-annual')
  const prevBtn     = document.getElementById('sum-prev')
  const nextBtn     = document.getElementById('sum-next')

  btnMonthly?.addEventListener('click', async () => {
    if (_activeView === 'monthly') return
    _activeView = 'monthly'
    btnMonthly.classList.add('active')
    btnAnnual.classList.remove('active')
    if (monthlyView) monthlyView.style.display = ''
    if (annualView)  annualView.style.display  = 'none'
    if (prevBtn) prevBtn.textContent = '＜ 前月'
    if (nextBtn) nextBtn.textContent = '翌月 ＞'
    await refreshSummary()
  })

  btnAnnual?.addEventListener('click', async () => {
    if (_activeView === 'annual') return
    _activeView = 'annual'
    btnAnnual.classList.add('active')
    btnMonthly.classList.remove('active')
    if (annualView)  annualView.style.display  = ''
    if (monthlyView) monthlyView.style.display = 'none'
    if (prevBtn) prevBtn.textContent = '＜ 前年'
    if (nextBtn) nextBtn.textContent = '翌年 ＞'
    await refreshAnnual()
  })

  refreshSummary()

  return () => {}
}
