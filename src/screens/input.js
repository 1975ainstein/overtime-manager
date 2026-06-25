import { formatDate, formatClock } from '../utils.js'
import { getRecord, saveRecord, getRecordsInRange } from '../db.js'
import { openModal, closeModal } from '../modal.js'
import {
  calcWork, calcPeriodSummary, formatMinutes,
  dateToStr, getPeriodBounds,
} from '../calc.js'

// ── Module state (reset on each mount) ───────────────────────────────────────

const _state = {
  date: '',
  clockIn: null,
  clockOut: null,
  breakMinutes: 60,
  isHolidayWork: false,
  createdAt: null,
  updatedAt: null,
}

let _settings = null

// ── Helpers ───────────────────────────────────────────────────────────────────

function getTodayDate() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
}

function getCurrentHM() {
  const d = new Date()
  return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`
}

async function persist() {
  const now = new Date().toISOString()
  if (!_state.createdAt) _state.createdAt = now
  _state.updatedAt = now
  await saveRecord({ ..._state })
}

// ── DOM update helpers ────────────────────────────────────────────────────────

function setClockInUI(val) {
  const el = document.getElementById('clock-in-value')
  if (el) el.textContent = val || '--:--'
  const item = document.getElementById('clock-in-item')
  if (item) item.classList.toggle('clock-item--recorded', !!val)
}

function setClockOutUI(val) {
  const el = document.getElementById('clock-out-value')
  if (el) el.textContent = val || '--:--'
  const item = document.getElementById('clock-out-item')
  if (item) item.classList.toggle('clock-item--recorded', !!val)
}

function setBreakUI(minutes) {
  const el = document.getElementById('break-value')
  if (el) el.textContent = `${minutes}分`
}

function setHolidayUI(isHoliday) {
  const btn  = document.getElementById('holiday-btn')
  const area = document.getElementById('holiday-area')
  if (!btn || !area) return

  if (isHoliday) {
    btn.className = 'holiday-btn holiday-btn--active'
    btn.innerHTML = '✓ 休日出勤'
    let label = document.getElementById('holiday-label')
    if (!label) {
      label = document.createElement('div')
      label.id = 'holiday-label'
      label.className = 'holiday-active-label'
      label.textContent = '休日出勤として記録中'
      area.appendChild(label)
    }
  } else {
    btn.className = 'holiday-btn'
    btn.innerHTML = '休日出勤'
    document.getElementById('holiday-label')?.remove()
  }
}

function updateSummaryUI() {
  const { workMinutes, overtimeMinutes, holidayWorkMinutes } = calcWork(_state, _settings)

  const workEl     = document.getElementById('summary-work')
  const overtimeEl = document.getElementById('summary-overtime')
  const holidayRow = document.getElementById('summary-holiday-row')
  const holidayEl  = document.getElementById('summary-holiday')

  if (workEl)     workEl.textContent     = workMinutes     != null ? formatMinutes(workMinutes)     : '--:--'
  if (overtimeEl) overtimeEl.textContent = overtimeMinutes != null ? formatMinutes(overtimeMinutes) : '--:--'

  if (holidayRow) holidayRow.style.display = holidayWorkMinutes != null ? '' : 'none'
  if (holidayEl && holidayWorkMinutes != null) holidayEl.textContent = formatMinutes(holidayWorkMinutes)
}

async function updateMonthlyOvertimeUI() {
  if (!_settings) return
  const closingDay = _settings.closingDay ?? 20
  const { startDate, endDate } = getPeriodBounds(closingDay, 0)
  const records = await getRecordsInRange(dateToStr(startDate), dateToStr(endDate))
  const { totalOvertimeMinutes } = calcPeriodSummary(records, _settings)

  const el = document.getElementById('summary-monthly-ot')
  if (el) el.textContent = formatMinutes(totalOvertimeMinutes)
}

// ── Modals ────────────────────────────────────────────────────────────────────

function openTimeModal(title, currentVal, onConfirm) {
  openModal({
    title,
    contentHTML: `<input type="time" class="modal-input" value="${currentVal || getCurrentHM()}">`,
    focusSelector: '.modal-input',
    onSave: overlay => {
      const val = overlay.querySelector('.modal-input').value
      onConfirm(val || null)
    },
  })
}

function openBreakModal(currentBreak) {
  const PRESETS  = [0, 60, 90]
  const isCustom = !PRESETS.includes(currentBreak)

  const optionsHTML = PRESETS.map(v => `
    <button class="break-option${!isCustom && currentBreak === v ? ' selected' : ''}" data-val="${v}">${v}分</button>
  `).join('') + `
    <button class="break-option${isCustom ? ' selected' : ''}" data-val="custom">任意入力</button>`

  const overlay = openModal({
    title: '休憩時間',
    contentHTML: `
      <div class="break-options">${optionsHTML}</div>
      <div id="custom-wrap" style="display:${isCustom ? 'block' : 'none'}; margin-top:12px;">
        <input type="number" inputmode="numeric" class="modal-input" id="custom-break"
          value="${isCustom ? currentBreak : ''}" min="0" max="480" placeholder="分数を入力">
      </div>`,
    onSave: ov => {
      const sel = ov.querySelector('.break-option.selected')
      if (!sel) return
      if (sel.dataset.val === 'custom') {
        const raw = parseInt(ov.querySelector('#custom-break').value)
        _state.breakMinutes = isNaN(raw) ? currentBreak : raw
      } else {
        _state.breakMinutes = parseInt(sel.dataset.val)
      }
      setBreakUI(_state.breakMinutes)
      updateSummaryUI()
      persist().then(updateMonthlyOvertimeUI)
    },
  })

  overlay.querySelectorAll('.break-option').forEach(btn => {
    btn.addEventListener('click', () => {
      overlay.querySelectorAll('.break-option').forEach(b => b.classList.remove('selected'))
      btn.classList.add('selected')
      const wrap = overlay.querySelector('#custom-wrap')
      const isC  = btn.dataset.val === 'custom'
      wrap.style.display = isC ? 'block' : 'none'
      if (isC) setTimeout(() => overlay.querySelector('#custom-break')?.focus(), 50)
    })
  })
}

// ── Render (synchronous shell) ────────────────────────────────────────────────

export function renderInput() {
  const now = new Date()
  return `
    <div class="screen-inner" id="input-inner">

      <div class="date-display">
        <div class="current-date">${formatDate(now)}</div>
        <div class="current-time" id="live-clock">${formatClock(now)}</div>
      </div>

      <div class="card">
        <div class="card-title">出退勤</div>
        <div class="clock-row">
          <div class="clock-item" id="clock-in-item" role="button" tabindex="0" aria-label="出勤時刻を編集">
            <div class="clock-label">出勤時刻</div>
            <div class="clock-value" id="clock-in-value">--:--</div>
          </div>
          <div class="clock-item" id="clock-out-item" role="button" tabindex="0" aria-label="退勤時刻を編集">
            <div class="clock-label">退勤時刻</div>
            <div class="clock-value" id="clock-out-value">--:--</div>
          </div>
        </div>
        <div class="btn-row">
          <button class="btn btn-checkin" id="btn-checkin">出勤</button>
          <button class="btn btn-checkout" id="btn-checkout">退勤</button>
        </div>
      </div>

      <div class="card">
        <div class="card-title">勤務情報</div>
        <div class="row-item" id="break-row" role="button" tabindex="0">
          <span class="row-label">休憩時間</span>
          <span class="row-value" id="break-value">読込中…</span>
        </div>
        <div class="row-item row-item--holiday">
          <span class="row-label">休日出勤</span>
          <div class="holiday-area" id="holiday-area">
            <button class="holiday-btn" id="holiday-btn">休日出勤</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">本日・今月の集計</div>
        <div class="mini-item">
          <span class="mini-label">今日の勤務時間</span>
          <span class="mini-value" id="summary-work">--:--</span>
        </div>
        <div class="mini-item">
          <span class="mini-label">今日の残業時間</span>
          <span class="mini-value" id="summary-overtime">--:--</span>
        </div>
        <div class="mini-item" id="summary-holiday-row" style="display:none">
          <span class="mini-label">今日の休日出勤時間</span>
          <span class="mini-value" id="summary-holiday">--:--</span>
        </div>
        <div class="mini-item">
          <span class="mini-label">今月の残業累計</span>
          <span class="mini-value" id="summary-monthly-ot">--:--</span>
        </div>
      </div>

    </div>`
}

// ── Mount ─────────────────────────────────────────────────────────────────────

export function onInputMounted(settings) {
  _settings = settings

  const clockInterval = setInterval(() => {
    const el = document.getElementById('live-clock')
    if (el) el.textContent = formatClock(new Date())
  }, 60000)

  const today = getTodayDate()
  Object.assign(_state, {
    date:         today,
    clockIn:      null,
    clockOut:     null,
    breakMinutes: settings.breakMinutes,
    isHolidayWork: false,
    createdAt:    null,
    updatedAt:    null,
  })

  document.getElementById('btn-checkin')?.addEventListener('click', async () => {
    _state.clockIn = getCurrentHM()
    setClockInUI(_state.clockIn)
    updateSummaryUI()
    await persist()
    updateMonthlyOvertimeUI()
  })

  document.getElementById('btn-checkout')?.addEventListener('click', async () => {
    _state.clockOut = getCurrentHM()
    setClockOutUI(_state.clockOut)
    updateSummaryUI()
    await persist()
    updateMonthlyOvertimeUI()
  })

  document.getElementById('clock-in-item')?.addEventListener('click', () => {
    openTimeModal('出勤時刻', _state.clockIn, async val => {
      _state.clockIn = val
      setClockInUI(val)
      updateSummaryUI()
      await persist()
      updateMonthlyOvertimeUI()
    })
  })

  document.getElementById('clock-out-item')?.addEventListener('click', () => {
    openTimeModal('退勤時刻', _state.clockOut, async val => {
      _state.clockOut = val
      setClockOutUI(val)
      updateSummaryUI()
      await persist()
      updateMonthlyOvertimeUI()
    })
  })

  document.getElementById('break-row')?.addEventListener('click', () => {
    openBreakModal(_state.breakMinutes)
  })

  document.getElementById('holiday-btn')?.addEventListener('click', async () => {
    _state.isHolidayWork = !_state.isHolidayWork
    setHolidayUI(_state.isHolidayWork)
    updateSummaryUI()
    if (navigator.vibrate) navigator.vibrate(50)
    await persist()
    updateMonthlyOvertimeUI()
  })

  getRecord(today).then(record => {
    if (record) Object.assign(_state, record)
    setClockInUI(_state.clockIn)
    setClockOutUI(_state.clockOut)
    setBreakUI(_state.breakMinutes)
    setHolidayUI(_state.isHolidayWork)
    updateSummaryUI()
    updateMonthlyOvertimeUI()
  })

  return () => {
    clearInterval(clockInterval)
    closeModal()
  }
}
