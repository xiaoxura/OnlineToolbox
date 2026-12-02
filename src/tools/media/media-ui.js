// Shared UI helpers for the media tools (audio/video players + file info).
// Files are always read with URL.createObjectURL/FileReader in the browser;
// nothing is ever uploaded anywhere.

import { createElement } from '../../utils/dom.js'

// A drop area (button) plus a hidden multi-file input. Mirrors the interaction
// of the image tools so keyboard and drag-and-drop behavior stay consistent.
export function createMediaDropArea({ icon, title, text, accept, multiple = false, onFiles }) {
  // The input must live in the document: Safari/iOS ignores `.click()` on a
  // detached input, and automation (Playwright) can only drive mounted inputs.
  const fileInput = createElement('input', {
    className: 'input media-file-input',
    type: 'file',
    accept,
    multiple: multiple ? '' : undefined,
    'aria-label': title,
    tabindex: '-1'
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
  // `multiple: false` must cap the selection no matter where the files came
  // from (picker or drag-and-drop).
  const report = files => {
    const selected = multiple ? files : files.slice(0, 1)
    if (selected.length) onFiles(selected)
  }
  area.addEventListener('drop', event => {
    event.preventDefault()
    area.classList.remove('dragover')
    report(Array.from(event.dataTransfer?.files || []))
  })
  fileInput.addEventListener('change', () => {
    report(Array.from(fileInput.files || []))
    fileInput.value = ''
  })
  const wrap = createElement('div', { className: 'media-drop' }, [area, fileInput])
  return { wrap, area, fileInput }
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

// ---- Codec support probing -------------------------------------------------
//
// Container support (canPlayType('video/mp4')) says nothing about the codecs
// inside it: an .mp4 holding HEVC is a perfectly valid MP4 that Chrome cannot
// decode. These probes ask the browser about the actual sample-entry fourcc.

const CODEC_PROBES = {
  avc1: 'video/mp4; codecs="avc1.42E01E"',
  avc3: 'video/mp4; codecs="avc1.42E01E"',
  hvc1: 'video/mp4; codecs="hvc1.1.6.L93.B0"',
  hev1: 'video/mp4; codecs="hvc1.1.6.L93.B0"',
  dvh1: 'video/mp4; codecs="dvh1.05.06"',
  dvhe: 'video/mp4; codecs="dvh1.05.06"',
  av01: 'video/mp4; codecs="av01.0.05M.08"',
  vp09: 'video/mp4; codecs="vp09.00.10.08"',
  vp08: 'video/webm; codecs="vp8"',
  mp4v: 'video/mp4; codecs="mp4v.20.9"',
  mp4a: 'audio/mp4; codecs="mp4a.40.2"',
  'ac-3': 'audio/mp4; codecs="ac-3"',
  'ec-3': 'audio/mp4; codecs="ec-3"',
  Opus: 'audio/mp4; codecs="opus"',
  fLaC: 'audio/mp4; codecs="flac"',
  alac: 'audio/mp4; codecs="alac"',
  samr: 'audio/3gpp; codecs="samr"',
  sawb: 'audio/3gpp; codecs="sawb"'
}

const codecSupportCache = new Map()

// true / false, or null when the browser gives no opinion (unknown fourcc).
export function probeCodecSupport(fourcc) {
  if (!fourcc) return null
  if (codecSupportCache.has(fourcc)) return codecSupportCache.get(fourcc)
  const mime = CODEC_PROBES[fourcc]
  let supported = null
  if (mime) {
    supported = false
    try {
      const probe = document.createElement('video')
      if (probe.canPlayType(mime) !== '') supported = true
      else if (typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported?.(mime)) supported = true
    } catch {
      supported = null
    }
  }
  codecSupportCache.set(fourcc, supported)
  return supported
}

// Adds `supported` to every track so diagnostics/UI can reason about codecs.
export function annotateTracks(tracks = []) {
  return tracks.map(track => ({ ...track, supported: track.supported ?? probeCodecSupport(track.fourcc) }))
}

// One-line summary such as `H.264/AVC（High@4.0） 1920×1080 · AAC 2 声道`.
export function formatTrackSummary(tracks = []) {
  const parts = []
  for (const track of tracks) {
    if (track.kind === 'video') {
      const size = track.width && track.height ? ` ${track.width}×${track.height}` : ''
      const profile = track.profile ? `（${track.profile}）` : ''
      parts.push(`${track.codec}${profile}${size}`)
    } else if (track.kind === 'audio') {
      parts.push([track.codec, track.channels ? `${track.channels} 声道` : ''].filter(Boolean).join(' '))
    }
  }
  return parts.join(' · ')
}
