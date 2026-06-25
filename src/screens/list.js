import { getRecordsInRange, saveRecord, deleteRecord } from '../db.js'
import { openModal, closeModal } from '../modal.js'
import {
  calcWork, formatMinutes,
  dateToStr, getPeriodBounds, formatPeriodLabel, getDatesInRange,
} from '../calc.js'

const WEEK_DAYS = ['日', '月', '火', '水', '木', '金', '土']

let _settings     = null
let _periodOffset = 0
let _recordMap    = {}
let _dates        = []

// ── Table rendering ───────────────────────────────────────────────────────────

function renderTbody(dates, recordMap) {
  return dates.map(date => {
    const str = dateToStr(date)
    const rec = recordMap[str] ?? null
    const dow = date.getDay()
    const dayClass = dow === 0 ? 'day-sun' : dow === 6 ? 'day-sat' : ''

    const label = `${date.getMonth()+1}/${date.getDate()}（${WEEK_DAYS[dow]}）`

    let clockIn  = '--'
    let clockOut = '--'
    let breakStr = '--'
    let workStr  = '--'
    let otStr    = '--'
    let holidayBadge = ''

    if (rec) {
      if (rec.clockIn)  clockIn  = rec.clockIn
      if (rec.clockOut) clockOut = rec.clockOut
      if (rec.clockIn || rec.clockOut) breakStr = `${rec.breakMinutes ?? 0}分`

      const { workMinutes, overtimeMinutes } = calcWork(rec, _settings)
      if (workMinutes     != null) workStr = formatMinutes(workMinutes)
      if (overtimeMinutes != null) otStr   = formatMinutes(overtimeMinutes)

      if (rec.isHolidayWork) holidayBadge = '<span class="holiday-badge">休日</span>'
    }

    return `<tr class="list-row" data-date="${str}">
      <td class="list-date ${dayClass}">${label}</td>
      <td>${clockIn}</td>
      <td>${clockOut}</td>
      <td>${breakStr}</td>
      <td>${workStr}</td>
      <td>${otStr}</td>
      <td>${holidayBadge}</td>
    </tr>`
  }).join('')
}

function rerender() {
  const tbody = document.getElementById('list-tbody')
  if (tbody) tbody.innerHTML = renderTbody(_dates, _recordMap)
}

// ── Edit modal ────────────────────────────────────────────────────────────────

function openEditModal(dateStr, existingRecord) {
  const parts   = dateStr.split('-')
  const dateObj = new Date(+parts[0], +parts[1]-1, +parts[2])
  const dow     = dateObj.getDay()
  const title   = `${dateObj.getMonth()+1}月${dateObj.getDate()}日（${WEEK_DAYS[dow]}）`

  const rec = existingRecord ?? {
    date:          dateStr,
    clockIn:       null,
    clockOut:      null,
    breakMinutes:  _settings?.breakMinutes ?? 60,
    isHolidayWork: false,
    createdAt:     null,
    updatedAt:     null,
  }

  const BREAK_PRESETS = [0, 60, 90]
  const isCustomBreak = !BREAK_PRESETS.includes(rec.breakMinutes)

  const breakOptionsHTML = BREAK_PRESETS.map(v => `
    <button class="break-option${!isCustomBreak && rec.breakMinutes === v ? ' selected' : ''}" data-val="${v}">${v}分</button>
  `).join('') + `
    <button class="break-option${isCustomBreak ? ' selected' : ''}" data-val="custom">任意入力</button>`

  const deleteAreaHTML = existingRecord
    ? `<div class="modal-delete-area">
         <button class="modal-delete-btn" id="edit-delete-btn">この日の記録を削除</button>
       </div>`
    : ''

  const overlay = openModal({
    title,
    contentHTML: `
      <div class="modal-field-label">出勤時刻</div>
      <input type="time" class="modal-input" id="edit-clock-in" value="${rec.clockIn || ''}">
      <div class="modal-field-label">退勤時刻</div>
      <input type="time" class="modal-input" id="edit-clock-out" value="${rec.clockOut || ''}">
      <div class="modal-field-label">休憩時間</div>
      <div class="break-options">${breakOptionsHTML}</div>
      <div id="edit-custom-wrap" style="display:${isCustomBreak ? 'block' : 'none'}; margin-top:10px;">
        <input type="number" inputmode="numeric" class="modal-input" id="edit-custom-break"
          value="${isCustomBreak ? rec.breakMinutes : ''}" min="0" max="480" placeholder="分数を入力">
      </div>
      <div class="modal-field-label">休日出勤</div>
      <button class="edit-holiday-btn${rec.isHolidayWork ? ' edit-holiday-btn--active' : ''}" id="edit-holiday-btn">
        ${rec.isHolidayWork ? '✓ 休日出勤' : '休日出勤'}
      </button>
      ${deleteAreaHTML}`,

    onSave: async ov => {
      const clockIn  = ov.querySelector('#edit-clock-in').value  || null
      const clockOut = ov.querySelector('#edit-clock-out').value || null

      const selBreak = ov.querySelector('.break-option.selected')
      let breakMinutes = rec.breakMinutes
      if (selBreak) {
        if (selBreak.dataset.val === 'custom') {
          const raw = parseInt(ov.querySelector('#edit-custom-break').value)
          if (!isNaN(raw)) breakMinutes = raw
        } else {
          breakMinutes = parseInt(selBreak.dataset.val)
        }
      }

      const isHolidayWork = ov.querySelector('#edit-holiday-btn')
                               .classList.contains('edit-holiday-btn--active')
      const now = new Date().toISOString()
      const updated = {
        ...rec,
        clockIn,
        clockOut,
        breakMinutes,
        isHolidayWork,
        createdAt: rec.createdAt || now,
        updatedAt: now,
      }

      await saveRecord(updated)
      _recordMap[dateStr] = updated
      rerender()
    },
  })

  // Break preset handlers
  overlay.querySelectorAll('.break-option').forEach(btn => {
    btn.addEventListener('click', () => {
      overlay.querySelectorAll('.break-option').forEach(b => b.classList.remove('selected'))
      btn.classList.add('selected')
      const wrap = overlay.querySelector('#edit-custom-wrap')
      const isC  = btn.dataset.val === 'custom'
      wrap.style.display = isC ? 'block' : 'none'
      if (isC) setTimeout(() => overlay.querySelector('#edit-custom-break')?.focus(), 50)
    })
  })

  // Holiday toggle
  const holidayBtn = overlay.querySelector('#edit-holiday-btn')
  holidayBtn.addEventListener('click', () => {
    const active = holidayBtn.classList.toggle('edit-holiday-btn--active')
    holidayBtn.textContent = active ? '✓ 休日出勤' : '休日出勤'
  })

  // Delete
  overlay.querySelector('#edit-delete-btn')?.addEventListener('click', async () => {
    if (!confirm(`${title}の記録を削除しますか？`)) return
    closeModal()
    await deleteRecord(dateStr)
    delete _recordMap[dateStr]
    rerender()
  })
}

// ── Data fetch & refresh ──────────────────────────────────────────────────────

async function refreshList() {
  const closingDay = _settings?.closingDay ?? 20
  const { startDate, endDate } = getPeriodBounds(closingDay, _periodOffset)

  const labelEl = document.getElementById('list-period-label')
  if (labelEl) labelEl.textContent = formatPeriodLabel(startDate, endDate)

  const tbody = document.getElementById('list-tbody')
  if (!tbody) return
  tbody.innerHTML = '<tr><td colspan="7" class="list-empty">読込中…</td></tr>'

  const records = await getRecordsInRange(dateToStr(startDate), dateToStr(endDate))
  _recordMap = Object.fromEntries(records.map(r => [r.date, r]))
  _dates     = getDatesInRange(startDate, endDate)

  tbody.innerHTML = renderTbody(_dates, _recordMap)
}

// ── Render (synchronous shell) ────────────────────────────────────────────────

export function renderList() {
  return `
    <div class="screen-inner">
      <div class="card">
        <div class="period-nav">
          <button class="period-btn" id="list-prev">＜ 前月</button>
          <span class="period-label" id="list-period-label">読込中…</span>
          <button class="period-btn" id="list-next">翌月 ＞</button>
        </div>
        <div class="overflow-x">
          <table class="list-table">
            <thead>
              <tr>
                <th>日付</th>
                <th>出勤</th>
                <th>退勤</th>
                <th>休憩</th>
                <th>勤務</th>
                <th>残業</th>
                <th>休日</th>
              </tr>
            </thead>
            <tbody id="list-tbody">
              <tr><td colspan="7" class="list-empty">読込中…</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>`
}

// ── Mount ─────────────────────────────────────────────────────────────────────

export function onListMounted(settings) {
  _settings     = settings
  _periodOffset = 0

  document.getElementById('list-prev')?.addEventListener('click', async () => {
    _periodOffset--
    await refreshList()
  })

  document.getElementById('list-next')?.addEventListener('click', async () => {
    _periodOffset++
    await refreshList()
  })

  // Single delegated listener — survives tbody innerHTML replacements
  document.getElementById('list-tbody')?.addEventListener('click', e => {
    const row = e.target.closest('.list-row')
    if (!row) return
    openEditModal(row.dataset.date, _recordMap[row.dataset.date] ?? null)
  })

  refreshList()

  return () => closeModal()
}
