// Field definitions — single source of truth for labels, types, and options
const FIELDS = {
  monthlySalary: {
    key: 'monthlySalary',
    label: '月給',
    type: 'number',
    inputmode: 'numeric',
    placeholder: '250000',
    hint: '円単位で入力（例：250000）',
    unit: '円',
    min: 0,
    nullable: true,
  },
  overtimeRate: {
    key: 'overtimeRate',
    label: '通常残業の1時間単価',
    type: 'number',
    inputmode: 'numeric',
    placeholder: '1500',
    hint: '1時間あたりの残業代・円単位（例：1500）',
    unit: '円',
    min: 0,
    nullable: true,
  },
  holidayRate: {
    key: 'holidayRate',
    label: '休日出勤の1時間単価',
    type: 'number',
    inputmode: 'numeric',
    placeholder: '2000',
    hint: '1時間あたりの休日出勤代・円単位（例：2000）',
    unit: '円',
    min: 0,
    nullable: true,
  },
  scheduledStart: {
    key: 'scheduledStart',
    label: '所定出勤時刻',
    type: 'time',
  },
  scheduledEnd: {
    key: 'scheduledEnd',
    label: '所定退勤時刻',
    type: 'time',
  },
  scheduledHours: {
    key: 'scheduledHours',
    label: '1日の所定労働時間',
    type: 'number',
    inputmode: 'decimal',
    placeholder: '8',
    hint: '時間単位で入力（例：8 または 7.5）',
    unit: '時間',
    min: 0.5,
    max: 24,
    step: 0.5,
  },
  breakMinutes: {
    key: 'breakMinutes',
    label: '通常休憩時間',
    type: 'number',
    inputmode: 'numeric',
    placeholder: '60',
    hint: '分単位で入力（例：60）',
    unit: '分',
    min: 0,
    max: 480,
  },
  includeEarlyOvertime: {
    key: 'includeEarlyOvertime',
    label: '早出を残業に含めるか',
    type: 'select',
    options: [
      { value: 'false', label: '含めない' },
      { value: 'true',  label: '含める' },
    ],
  },
  closingDay: {
    key: 'closingDay',
    label: '給与締め日',
    type: 'select',
    options: Array.from({ length: 28 }, (_, i) => ({
      value: String(i + 1),
      label: `${i + 1}日`,
    })),
  },
  roundingUnit: {
    key: 'roundingUnit',
    label: '時間の丸め単位',
    type: 'select',
    options: [
      { value: '1',  label: '1分' },
      { value: '5',  label: '5分' },
      { value: '15', label: '15分' },
    ],
  },
  overtimeWarning: {
    key: 'overtimeWarning',
    label: '残業時間の警告ライン',
    type: 'number',
    inputmode: 'numeric',
    placeholder: '45',
    hint: '時間単位で入力（例：45）',
    unit: '時間',
    min: 1,
    max: 300,
  },
}

const SECTIONS = [
  {
    title: '給与設定',
    keys: ['monthlySalary', 'overtimeRate', 'holidayRate'],
  },
  {
    title: '勤務時間設定',
    keys: ['scheduledStart', 'scheduledEnd', 'scheduledHours', 'breakMinutes', 'includeEarlyOvertime'],
  },
  {
    title: '集計設定',
    keys: ['closingDay', 'roundingUnit', 'overtimeWarning'],
  },
]

function formatValue(field, value) {
  if (value == null || value === '') return '（未設定）'
  if (field.type === 'time') return value
  if (field.type === 'select') {
    const opt = field.options.find(o => String(o.value) === String(value))
    return opt ? opt.label : String(value)
  }
  if (field.unit === '円') return `¥${Number(value).toLocaleString()}`
  return `${value}${field.unit || ''}`
}

export function renderSettings(settings) {
  const sectionsHTML = SECTIONS.map(section => {
    const itemsHTML = section.keys.map(key => {
      const field = FIELDS[key]
      const display = formatValue(field, settings[key])
      return `
        <div class="settings-item" data-key="${key}" role="button" tabindex="0">
          <span class="settings-item-label">${field.label}</span>
          <span class="settings-item-value">${display}<span class="chevron">›</span></span>
        </div>`
    }).join('')

    return `
      <div class="settings-section">
        <div class="settings-section-title">${section.title}</div>
        <div class="settings-group">${itemsHTML}</div>
      </div>`
  }).join('')

  return `
    <div class="screen-inner" id="settings-inner">
      ${sectionsHTML}

      <div class="settings-section">
        <div class="settings-section-title">バックアップ</div>
        <div class="settings-group">
          <div class="settings-item" data-action="export-json" role="button" tabindex="0">
            <span class="settings-item-label">全データをJSONで保存</span>
            <span class="settings-item-value"><span class="chevron">›</span></span>
          </div>
          <div class="settings-item" data-action="import-json" role="button" tabindex="0">
            <span class="settings-item-label">JSONから復元</span>
            <span class="settings-item-value"><span class="chevron">›</span></span>
          </div>
          <div class="settings-item" data-action="export-csv" role="button" tabindex="0">
            <span class="settings-item-label">勤務記録をCSVで保存</span>
            <span class="settings-item-value"><span class="chevron">›</span></span>
          </div>
        </div>
      </div>
    </div>`
}

// ── Modal ────────────────────────────────────────────────────────────────────

import { openModal, closeModal } from '../modal.js'
import { exportJSON, importJSON, exportCSV } from '../backup.js'

function buildInputHTML(field, currentValue) {
  if (field.type === 'number') {
    const val = currentValue != null ? currentValue : ''
    return `
      <input
        type="number"
        inputmode="${field.inputmode || 'numeric'}"
        class="modal-input"
        value="${val}"
        ${field.min  != null ? `min="${field.min}"`   : ''}
        ${field.max  != null ? `max="${field.max}"`   : ''}
        ${field.step != null ? `step="${field.step}"` : ''}
        placeholder="${field.placeholder || ''}"
      >
      ${field.hint ? `<p class="modal-hint">${field.hint}</p>` : ''}`
  }
  if (field.type === 'time') {
    return `<input type="time" class="modal-input" value="${currentValue || ''}">`
  }
  if (field.type === 'select') {
    const options = field.options.map(o =>
      `<option value="${o.value}" ${String(o.value) === String(currentValue) ? 'selected' : ''}>${o.label}</option>`
    ).join('')
    return `<div class="modal-select-wrap"><select class="modal-select">${options}</select></div>`
  }
  return ''
}

function readModalValue(overlay, field, currentValue) {
  if (field.type === 'select') {
    const raw = overlay.querySelector('.modal-select').value
    if (field.key === 'includeEarlyOvertime') return raw === 'true'
    return Number(raw)
  }
  if (field.type === 'time') {
    const val = overlay.querySelector('.modal-input').value
    return val || currentValue
  }
  // number
  const raw = overlay.querySelector('.modal-input').value.trim()
  if (raw === '' && field.nullable) return null
  const num = parseFloat(raw)
  return isNaN(num) ? currentValue : num
}

function openFieldModal(field, currentValue, onConfirm) {
  openModal({
    title: field.label,
    contentHTML: buildInputHTML(field, currentValue),
    focusSelector: '.modal-input, .modal-select',
    onSave: overlay => {
      onConfirm(readModalValue(overlay, field, currentValue))
    },
  })
}

// ── Mount / unmount ──────────────────────────────────────────────────────────

export function onSettingsMounted(settings, onSave) {
  const inner = document.getElementById('settings-inner')
  if (!inner) return () => {}

  const handleClick = e => {
    const item = e.target.closest('[data-key]')
    if (item) {
      const field = FIELDS[item.dataset.key]
      if (!field) return
      openFieldModal(field, settings[field.key], newValue => {
        onSave({ ...settings, [field.key]: newValue })
      })
      return
    }

    const actionBtn = e.target.closest('[data-action]')
    if (!actionBtn) return
    switch (actionBtn.dataset.action) {
      case 'export-json': exportJSON(); break
      case 'import-json': importJSON(() => location.reload()); break
      case 'export-csv':  exportCSV(); break
    }
  }

  inner.addEventListener('click', handleClick)
  return () => {
    inner.removeEventListener('click', handleClick)
    closeModal()
  }
}
