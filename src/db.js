const DB_NAME = 'overtime-manager'
const DB_VERSION = 2   // bumped to add 'records' store

let _db = null

function openDB() {
  if (_db) return Promise.resolve(_db)
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = e => {
      const db = e.target.result
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings')
      }
      if (!db.objectStoreNames.contains('records')) {
        db.createObjectStore('records', { keyPath: 'date' })
      }
    }
    req.onsuccess = e => { _db = e.target.result; resolve(_db) }
    req.onerror = e => reject(e.target.error)
  })
}

// ── Settings ─────────────────────────────────────────────────────────────────

export const DEFAULT_SETTINGS = {
  monthlySalary:        null,
  overtimeRate:         null,
  holidayRate:          null,
  scheduledStart:       '08:00',
  scheduledEnd:         '17:00',
  scheduledHours:       8,
  breakMinutes:         60,
  closingDay:           20,
  includeEarlyOvertime: false,
  roundingUnit:         1,
  overtimeWarning:      45,
}

export async function getSettings() {
  const db = await openDB()
  return new Promise(resolve => {
    const req = db.transaction('settings', 'readonly')
                  .objectStore('settings')
                  .get('main')
    req.onsuccess = () =>
      resolve(req.result ? { ...DEFAULT_SETTINGS, ...req.result } : { ...DEFAULT_SETTINGS })
    req.onerror = () => resolve({ ...DEFAULT_SETTINGS })
  })
}

export async function saveSettings(settings) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('settings', 'readwrite')
    tx.objectStore('settings').put(settings, 'main')
    tx.oncomplete = resolve
    tx.onerror = e => reject(e.target.error)
  })
}

// ── Work records ─────────────────────────────────────────────────────────────

/**
 * Get the work record for a given date string (YYYY-MM-DD).
 * Returns null if no record exists.
 */
export async function getRecord(date) {
  const db = await openDB()
  return new Promise(resolve => {
    const req = db.transaction('records', 'readonly')
                  .objectStore('records')
                  .get(date)
    req.onsuccess = () => resolve(req.result ?? null)
    req.onerror = () => resolve(null)
  })
}

/**
 * Save (insert or overwrite) a work record.
 * The record must have a `date` field (YYYY-MM-DD) as the keyPath.
 */
export async function saveRecord(record) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('records', 'readwrite')
    tx.objectStore('records').put(record)
    tx.oncomplete = resolve
    tx.onerror = e => reject(e.target.error)
  })
}

export async function deleteRecord(date) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('records', 'readwrite')
    tx.objectStore('records').delete(date)
    tx.oncomplete = resolve
    tx.onerror = e => reject(e.target.error)
  })
}

export async function getRecordsInRange(startDate, endDate) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const range = IDBKeyRange.bound(startDate, endDate, false, false)
    const req = db.transaction('records', 'readonly')
                  .objectStore('records')
                  .getAll(range)
    req.onsuccess = () => resolve(req.result ?? [])
    req.onerror = e => reject(e.target.error)
  })
}

export async function getAllRecords() {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const req = db.transaction('records', 'readonly')
                  .objectStore('records')
                  .getAll()
    req.onsuccess = () => resolve(req.result ?? [])
    req.onerror = e => reject(e.target.error)
  })
}

/**
 * Atomically replace all settings and records (single cross-store transaction).
 * If anything fails the DB is left unchanged.
 */
export async function restoreBackup(settings, records) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['settings', 'records'], 'readwrite')
    const settingsStore = tx.objectStore('settings')
    const recordsStore  = tx.objectStore('records')

    settingsStore.clear()
    settingsStore.put(settings, 'main')

    recordsStore.clear()
    for (const rec of records) {
      recordsStore.put(rec)
    }

    tx.oncomplete = resolve
    tx.onerror    = e => reject(e.target.error)
    tx.onabort    = e => reject(e.target.error)
  })
}
