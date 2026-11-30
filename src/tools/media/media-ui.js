// Shared UI helpers for the media tools (audio/video players + file info).
// Files are always read with URL.createObjectURL/FileReader in the browser;
// nothing is ever uploaded anywhere.

import { createElement } from '../../utils/dom.js'

// A drop area (button) plus a hidden multi-file input. Mirrors the interaction
// of the image tools so keyboard and drag-and-drop behavior stay consistent.
export function createMediaDropArea({ icon, title, text, accept, multiple = false, onFiles }) {
  const fileInput = createElement('input', {
    className: 'input',
    type: 'file',
    accept,
    multiple: multiple ? '' : undefined,
    'aria-label': title,
    style: 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;'
  })
  const area = createElement(
    'button',
    {
      className: 'drop-area',
      type: 'button',
      onClick: () => fileInput.click()
    },
    [
      createElement('span', { className: 'drop-icon', innerHTML: icon, 'aria-hidden': 'true' }),
      createElement('span', { className: 'drop-content' }, [
        createElement('strong', { textContent: title }),
        createElement('span', { className: 'drop-text', textContent: text })
      ])
    ]
  )
  area.addEventListener('dragover', event => {
    event.preventDefault()
    area.classList.add('dragover')
  })
  area.addEventListener('dragleave', () => area.classList.remove('dragover'))
  area.addEventListener('drop', event => {
    event.preventDefault()
    area.classList.remove('dragover')
    const files = Array.from(event.dataTransfer?.files || [])
    if (files.length) onFiles(multiple ? files : files.slice(0, 1))
  })
  fileInput.addEventListener('change', () => {
    const files = Array.from(fileInput.files || [])
    if (files.length) onFiles(files)
    fileInput.value = ''
  })
  return { area, fileInput }
}

export function revokeUrls(urls) {
  for (const url of urls) URL.revokeObjectURL(url)
}

export function formatMediaSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

// Small pill that shows the detected container, green when the browser can
// decode it natively, amber otherwise.
export function createFormatChip(sniffed) {
  if (!sniffed) return createElement('span', { className: 'media-chip media-chip-unknown', textContent: '未知格式' })
  return createElement('span', {
    className: `media-chip ${sniffed.native ? 'media-chip-ok' : 'media-chip-warn'}`,
    textContent: sniffed.native ? sniffed.name : `${sniffed.name}（可能无法播放）`
  })
}

// Reads the first `limit` bytes of a File as Uint8Array (for sniffing).
export function readPrefix(file, limit) {
  return file
    .slice(0, limit)
    .arrayBuffer()
    .then(buffer => new Uint8Array(buffer))
}

// Probes which of the given containers the current browser can actually decode.
// `probes` maps container id -> MIME string, matching CONTAINER_INFO entries.
export function detectNativeSupport(probes) {
  const element = document.createElement('audio')
  const support = {}
  for (const [id, mime] of Object.entries(probes)) {
    try {
      support[id] = element.canPlayType(mime) !== ''
    } catch {
      support[id] = false
    }
  }
  return support
}
