import { getSettings, getAllRecords, restoreBackup } from './db.js'
import { calcWork, formatMinutes } from './calc.js'

function todayStr() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
}

/**
 * Save a file: uses navigator.share (iPhone share sheet) when supported,
 * falls back to blob URL download for all other environments.
 */
async function saveFile(blob, filename) {
  const file = new File([blob], filename, { type: blob.type })

  if (
    typeof navigator.share    === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file], title: filename })
      return
    } catch (err) {
      if (err.name === 'AbortError') return  // user cancelled share
      // fall through to download on unexpected errors
    }
  }

  // Fallback: blob URL + <a download>
  const url = URL.createObjectURL(blob)
  const a   = document.createElement('a')
  a.href    = url
  a.download = filename
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url) }, 1000)
}

export async function exportJSON() {
  try {
    const [settings, records] = await Promise.all([getSettings(), getAllRecords()])
    const payload = {
      version:    '1.0',
      exportedAt: new Date().toISOString(),
      settings,
      records: records.sort((a, b) => a.date.localeCompare(b.date)),
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    await saveFile(blob, `overtime-manager-backup-${todayStr()}.json`)
  } catch (err) {
    alert(`エクスポートに失敗しました: ${err.message}`)
  }
}

export function importJSON(onRestored) {
  const input = document.createElement('input')
  input.type   = 'file'
  input.accept = '.json,application/json'
  input.style.display = 'none'
  document.body.appendChild(input)

  input.addEventListener('change', async () => {
    document.body.removeChild(input)
    const file = input.files[0]
    if (!file) return

    let data
    try {
      data = JSON.parse(await file.text())
    } catch {
      alert('JSONの解析に失敗しました。正しいファイルを選択してください。')
      return
    }

    if (
      typeof data !== 'object' || data === null ||
      typeof data.version  !== 'string' ||
      typeof data.settings !== 'object' || data.settings === null ||
      !Array.isArray(data.records)
    ) {
      alert('ファイル形式が正しくありません。このアプリでエクスポートしたJSONファイルを選択してください。')
      return
    }

    if (data.records.some(r => typeof r.date !== 'string')) {
      alert('勤務記録のデータが不正です。ファイルを確認してください。')
      return
    }

    const exportedAt = data.exportedAt
      ? new Date(data.exportedAt).toLocaleString('ja-JP')
      : '不明'

    const ok = confirm(
      `バックアップから復元しますか？\n\n` +
      `バックアップ日時: ${exportedAt}\n` +
      `勤務記録件数: ${data.records.length}件\n\n` +
      `⚠️ 現在のすべての設定と勤務記録はバックアップの内容で置き換えられます。`
    )
    if (!ok) return

    try {
      await restoreBackup(data.settings, data.records)
      alert('復元が完了しました。')
      onRestored()
    } catch (err) {
      alert(`復元に失敗しました。データは変更されていません。\n${err.message}`)
    }
  })

  input.click()
}

export async function exportCSV() {
  try {
    const [settings, records] = await Promise.all([getSettings(), getAllRecords()])
    const sorted = records.sort((a, b) => a.date.localeCompare(b.date))

    const header = [
      '日付', '出勤時刻', '退勤時刻', '休憩時間（分）',
      '勤務時間', '通常残業時間', '休日出勤', '休日出勤時間',
    ]

    const rows = sorted.map(rec => {
      const { workMinutes, overtimeMinutes, holidayWorkMinutes } = calcWork(rec, settings)
      return [
        rec.date,
        rec.clockIn   || '',
        rec.clockOut  || '',
        rec.breakMinutes ?? 0,
        workMinutes        != null ? formatMinutes(workMinutes)        : '',
        overtimeMinutes    != null ? formatMinutes(overtimeMinutes)    : '',
        rec.isHolidayWork ? '○' : '',
        holidayWorkMinutes != null ? formatMinutes(holidayWorkMinutes) : '',
      ]
    })

    const csv = [header, ...rows]
      .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\r\n')

    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })
    await saveFile(blob, `overtime-manager-records-${todayStr()}.csv`)
  } catch (err) {
    alert(`CSVエクスポートに失敗しました: ${err.message}`)
  }
}
