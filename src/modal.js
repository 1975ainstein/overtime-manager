let _modal = null

export function closeModal() {
  if (_modal) { _modal.remove(); _modal = null }
}

/**
 * Opens a bottom-sheet modal appended to #app.
 * @param {object} opts
 * @param {string}   opts.title        - Header title text
 * @param {string}   opts.contentHTML  - Inner HTML for .modal-body
 * @param {function} opts.onSave       - Called with (overlayEl) when Save is tapped
 * @param {string}  [opts.focusSelector] - Selector to focus after open
 * @returns {HTMLElement} overlay element
 */
export function openModal({ title, contentHTML, onSave, focusSelector }) {
  closeModal()

  const overlay = document.createElement('div')
  overlay.className = 'modal-overlay'
  overlay.innerHTML = `
    <div class="modal-bg"></div>
    <div class="modal-sheet">
      <div class="modal-header">
        <button class="modal-cancel-btn">キャンセル</button>
        <h2 class="modal-title">${title}</h2>
        <button class="modal-save-btn">保存</button>
      </div>
      <div class="modal-body">${contentHTML}</div>
    </div>`

  document.getElementById('app').appendChild(overlay)
  _modal = overlay

  if (focusSelector) {
    setTimeout(() => overlay.querySelector(focusSelector)?.focus(), 80)
  }

  overlay.querySelector('.modal-bg').addEventListener('click', closeModal)
  overlay.querySelector('.modal-cancel-btn').addEventListener('click', closeModal)
  overlay.querySelector('.modal-save-btn').addEventListener('click', () => {
    onSave(overlay)
    closeModal()
  })

  return overlay
}
