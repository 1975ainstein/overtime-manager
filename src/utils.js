const WEEK_DAYS = ['日', '月', '火', '水', '木', '金', '土']

export function formatDate(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  const w = WEEK_DAYS[date.getDay()]
  return `${y}/${m}/${d}（${w}）`
}

export function formatClock(date) {
  const h = String(date.getHours()).padStart(2, '0')
  const m = String(date.getMinutes()).padStart(2, '0')
  return `${h}:${m}`
}
