import { renderInput, onInputMounted } from './screens/input.js'
import { renderList, onListMounted } from './screens/list.js'
import { renderSummary, onSummaryMounted } from './screens/summary.js'
import { renderSettings, onSettingsMounted } from './screens/settings.js'
import { getSettings, saveSettings } from './db.js'

// Register Service Worker only in production builds
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {})
  })
}

const appState = { settings: null }
let currentScreen = 'input'
let unmount = null

// Build screen descriptor on each call so closures always see latest appState
function getScreen(id) {
  const map = {
    input: {
      title: '入力',
      render: renderInput,
      onMount: () => onInputMounted(appState.settings),
    },
    list: {
      title: '一覧',
      render: renderList,
      onMount: () => onListMounted(appState.settings),
    },
    summary: {
      title: '集計',
      render: renderSummary,
      onMount: () => onSummaryMounted(appState.settings),
    },
    settings: {
      title: '設定',
      render: () => renderSettings(appState.settings),
      onMount: () => onSettingsMounted(appState.settings, handleSettingsSave),
    },
  }
  return map[id]
}

async function handleSettingsSave(newSettings) {
  appState.settings = newSettings
  await saveSettings(newSettings)
  if (currentScreen === 'settings') activateScreen('settings')
}

function activateScreen(screenId) {
  if (unmount) { unmount(); unmount = null }

  currentScreen = screenId
  const screen = getScreen(screenId)

  document.getElementById('screen-title').textContent = screen.title
  document.getElementById('screen-content').innerHTML = screen.render()

  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.screen === screenId)
  })

  if (screen.onMount) unmount = screen.onMount()
}

async function init() {
  appState.settings = await getSettings()

  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => activateScreen(btn.dataset.screen))
  })

  activateScreen('input')
}

init()
