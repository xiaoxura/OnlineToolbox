import '../../styles/tools/drop-area.css'
import '../../styles/tools/audio-trimmer.css'
import { createElement, createSection, createDropLabel, showToast } from '../../utils/dom.js'
import { downloadBlob } from '../../utils/download.js'

export function formatDuration(sec) {
  const num = Number(sec)
  if (!Number.isFinite(num) || num <= 0) return '00:00.00'
  const totalCs = Math.round(num * 100)
  const minutes = Math.floor(totalCs / 6000)
  const seconds = Math.floor((totalCs % 6000) / 100)
  const centis = totalCs % 100
  return (
    `${String(minutes).padStart(2, '0')}:` +
    `${String(seconds).padStart(2, '0')}.` +
    `${String(centis).padStart(2, '0')}`
  )
}

export function computeWaveformPeaks(channelData, buckets) {
  const count = Math.floor(Number(buckets) || 0)
  if (count <= 0) return []
  if (!channelData || !channelData.length) {
    return Array.from({ length: count }, () => 0)
  }

  const len = channelData.length
  const raw = new Array(count)
  let maxPeak = 0

  for (let i = 0; i < count; i++) {
    const start = Math.floor((i * len) / count)
    const end = Math.max(start + 1, Math.floor(((i + 1) * len) / count))
    let peak = 0
    for (let j = start; j < end && j < len; j++) {
      const abs = Math.abs(channelData[j])
      if (abs > peak) peak = abs
    }
    raw[i] = peak
    if (peak > maxPeak) maxPeak = peak
  }

  if (maxPeak <= 0) {
    return raw.map(() => 0)
  }
  return raw.map(v => Math.min(1, Math.max(0, v / maxPeak)))
}

export function sliceAudioChannels(channels, sampleRate, startSec, endSec, { fadeInSec = 0, fadeOutSec = 0 } = {}) {
  const sr = Number(sampleRate)
  if (!Array.isArray(channels) || !channels.length || !Number.isFinite(sr) || sr <= 0) {
    return []
  }

  const totalFrames = channels[0]?.length ?? 0
  const startFrame = Math.max(0, Math.min(totalFrames, Math.floor((Number(startSec) || 0) * sr)))
  const endFrame = Math.max(startFrame, Math.min(totalFrames, Math.floor((Number(endSec) || 0) * sr)))
  const sliceLen = endFrame - startFrame

  const fadeInFrames = Math.min(sliceLen, Math.max(0, Math.round((Number(fadeInSec) || 0) * sr)))
  const fadeOutFrames = Math.min(sliceLen, Math.max(0, Math.round((Number(fadeOutSec) || 0) * sr)))

  return channels.map(ch => {
    const out = new Float32Array(sliceLen)
    for (let i = 0; i < sliceLen; i++) {
      let sample = ch[startFrame + i] ?? 0
      if (fadeInFrames > 0 && i < fadeInFrames) {
        sample *= i / fadeInFrames
      }
      if (fadeOutFrames > 0 && i >= sliceLen - fadeOutFrames) {
        const distFromEnd = sliceLen - 1 - i
        sample *= distFromEnd / fadeOutFrames
      }
      out[i] = sample
    }
    return out
  })
}

function writeAscii(view, offset, str) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i))
  }
}

export function encodeWav(channels, sampleRate) {
  const list = channels instanceof Float32Array ? [channels] : Array.isArray(channels) ? channels : []
  const numChannels = list.length
  const sr = Math.round(Number(sampleRate) || 0)
  if (numChannels === 0 || sr <= 0) {
    throw new Error('需要至少一个有效声道和正数采样率')
  }

  const numFrames = list[0].length
  const bytesPerSample = 2
  const blockAlign = numChannels * bytesPerSample
  const byteRate = sr * blockAlign
  const dataSize = numFrames * blockAlign
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)

  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeAscii(view, 8, 'WAVE')
  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, 16, true) // PCM chunk size
  view.setUint16(20, 1, true) // PCM format
  view.setUint16(22, numChannels, true)
  view.setUint32(24, sr, true)
  view.setUint32(28, byteRate, true)
  view.setUint16(32, blockAlign, true)
  view.setUint16(34, 16, true) // 16 bits per sample
  writeAscii(view, 36, 'data')
  view.setUint32(40, dataSize, true)

  let offset = 44
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, list[c][i] ?? 0))
      const int16 = sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff)
      view.setInt16(offset, Math.max(-32768, Math.min(32767, int16)), true)
      offset += 2
    }
  }

  return new Uint8Array(buffer)
}

function synthesizeSampleAudio() {
  const sampleRate = 44100
  const durationSec = 3.0
  const totalFrames = Math.floor(sampleRate * durationSec)
  const left = new Float32Array(totalFrames)
  const right = new Float32Array(totalFrames)

  // Pleasant 3-second C-major arpeggio + warm sustained chord
  const notes = [
    { freq: 261.63, start: 0.0, dur: 1.4, pan: -0.25 }, // C4
    { freq: 329.63, start: 0.35, dur: 1.4, pan: 0.2 }, // E4
    { freq: 392.0, start: 0.7, dur: 1.5, pan: -0.15 }, // G4
    { freq: 523.25, start: 1.05, dur: 1.65, pan: 0.25 }, // C5
    { freq: 659.25, start: 1.5, dur: 1.45, pan: 0.0 } // E5
  ]

  for (const note of notes) {
    const startFrame = Math.floor(note.start * sampleRate)
    const noteFrames = Math.floor(note.dur * sampleRate)
    const gainL = 0.24 * (1 - Math.max(0, note.pan))
    const gainR = 0.24 * (1 + Math.min(0, note.pan))

    for (let i = 0; i < noteFrames && startFrame + i < totalFrames; i++) {
      const t = i / sampleRate
      const attack = Math.min(1, t / 0.03)
      const release = Math.exp(-t * 2.1)
      const env = attack * release
      const tone =
        Math.sin(2 * Math.PI * note.freq * t) +
        0.28 * Math.sin(4 * Math.PI * note.freq * t) +
        0.1 * Math.sin(6 * Math.PI * note.freq * t)
      const val = tone * env
      left[startFrame + i] += val * gainL
      right[startFrame + i] += val * gainR
    }
  }

  // Soft-limit to avoid any clipping
  for (let i = 0; i < totalFrames; i++) {
    left[i] = Math.max(-0.95, Math.min(0.95, left[i]))
    right[i] = Math.max(-0.95, Math.min(0.95, right[i]))
  }

  return {
    name: 'sample-c-major.wav',
    sampleRate,
    duration: durationSec,
    channels: [left, right]
  }
}

function getCssVar(name, fallback) {
  if (typeof window === 'undefined' || !window.getComputedStyle) return fallback
  const val = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return val || fallback
}

export default {
  render(container) {
    container.classList.add('tool-wide')

    const objectUrls = new Set()
    let audioContext = null
    let currentAudio = null // { name, sampleRate, duration, channels: Float32Array[] }
    let cachedPeaks = []
    let startSec = 0
    let endSec = 0
    let fadeInSec = 0
    let fadeOutSec = 0
    let draggingEdge = null

    function trackUrl(blob) {
      const url = URL.createObjectURL(blob)
      objectUrls.add(url)
      return url
    }

    function revokeAllUrls() {
      for (const url of objectUrls) {
        try {
          URL.revokeObjectURL(url)
        } catch {
          // Ignore already-revoked URLs
        }
      }
      objectUrls.clear()
    }

    const privacyNotice = createElement('div', {
      className: 'privacy-notice',
      textContent: '所有音频解码、波形渲染与无损 WAV 导出均在本地浏览器完成，文件不会上传到任何服务器。'
    })

    const fileInput = createElement('input', {
      type: 'file',
      accept: 'audio/*',
      'aria-label': '选择本地音频文件'
    })

    const dropLabel = createDropLabel(fileInput, {
      title: '选择或拖入本地音频文件',
      hint: '支持 MP3、WAV、OGG、FLAC、M4A 等浏览器可解码格式',
      onFile: file => loadAudioFile(file)
    })

    const sampleBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '示例音频',
      onClick: () => {
        const sample = synthesizeSampleAudio()
        applyLoadedAudio(sample)
        showToast('已生成 3 秒 C 大调示例音频')
      }
    })

    const sampleCard = createElement('div', { className: 'audio-trim-sample-card' }, [
      sampleBtn,
      createElement('p', {
        className: 'audio-trim-sample-hint',
        textContent: '无需本地文件，即时合成 3 秒立体声 C 大调和弦，立即体验波形裁剪与淡入淡出。'
      })
    ])

    const dropRow = createElement('div', { className: 'audio-trim-drop-row' }, [dropLabel, sampleCard])
    const errorEl = createElement('div', { className: 'error-text' })

    const fileStat = createElement('div', { className: 'stat-item' })
    const durationStat = createElement('div', { className: 'stat-item' })
    const rateStat = createElement('div', { className: 'stat-item' })
    const selectionStat = createElement('div', { className: 'stat-item' })
    const statsRow = createElement('div', { className: 'stats-row' }, [
      fileStat,
      durationStat,
      rateStat,
      selectionStat
    ])

    const canvas = createElement('canvas', {
      className: 'audio-trim-canvas',
      width: '900',
      height: '180',
      'aria-label': '音频波形与裁剪选区'
    })
    const rulerStart = createElement('span', { textContent: '00:00.00' })
    const rulerMid = createElement('span', { textContent: '选区: 00:00.00 - 00:00.00' })
    const rulerEnd = createElement('span', { textContent: '00:00.00' })
    const ruler = createElement('div', { className: 'audio-trim-ruler' }, [rulerStart, rulerMid, rulerEnd])
    const canvasWrap = createElement('div', { className: 'audio-trim-canvas-wrap' }, [canvas, ruler])

    const startRange = createElement('input', {
      className: 'input',
      type: 'range',
      min: '0',
      max: '0',
      step: '0.01',
      value: '0',
      disabled: true,
      'aria-label': '起点滑块（秒）'
    })
    const startNumber = createElement('input', {
      className: 'input audio-trim-num-input',
      type: 'number',
      min: '0',
      max: '0',
      step: '0.01',
      value: '0',
      disabled: true,
      'aria-label': '起点时间（秒）'
    })
    const endRange = createElement('input', {
      className: 'input',
      type: 'range',
      min: '0',
      max: '0',
      step: '0.01',
      value: '0',
      disabled: true,
      'aria-label': '终点滑块（秒）'
    })
    const endNumber = createElement('input', {
      className: 'input audio-trim-num-input',
      type: 'number',
      min: '0',
      max: '0',
      step: '0.01',
      value: '0',
      disabled: true,
      'aria-label': '终点时间（秒）'
    })

    const fadeInInput = createElement('input', {
      className: 'input',
      type: 'number',
      min: '0',
      max: '10',
      step: '0.1',
      value: '0',
      disabled: true,
      'aria-label': '淡入时长（秒）'
    })
    const fadeOutInput = createElement('input', {
      className: 'input',
      type: 'number',
      min: '0',
      max: '10',
      step: '0.1',
      value: '0',
      disabled: true,
      'aria-label': '淡出时长（秒）'
    })

    const controlsGrid = createElement('div', { className: 'audio-trim-controls-grid' }, [
      createElement('div', { className: 'audio-trim-slider-pair' }, [
        createElement('div', { className: 'audio-trim-slider-head' }, [
          createElement('span', { className: 'label', textContent: '裁剪起点 (秒)' }),
          startNumber
        ]),
        startRange
      ]),
      createElement('div', { className: 'audio-trim-slider-pair' }, [
        createElement('div', { className: 'audio-trim-slider-head' }, [
          createElement('span', { className: 'label', textContent: '裁剪终点 (秒)' }),
          endNumber
        ]),
        endRange
      ]),
      createElement('div', { className: 'form-group' }, [
        createElement('label', { className: 'label', textContent: '淡入时长 (秒)' }),
        fadeInInput
      ]),
      createElement('div', { className: 'form-group' }, [
        createElement('label', { className: 'label', textContent: '淡出时长 (秒)' }),
        fadeOutInput
      ])
    ])

    const previewBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '试听选区',
      disabled: true,
      onClick: previewSelection
    })

    const exportBtn = createElement('button', {
      className: 'btn btn-primary',
      type: 'button',
      textContent: '导出无损 WAV',
      disabled: true,
      onClick: exportWav
    })

    const resetBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '重置选区',
      disabled: true,
      onClick: () => {
        if (!currentAudio) return
        startSec = 0
        endSec = currentAudio.duration
        fadeInSec = 0
        fadeOutSec = 0
        fadeInInput.value = '0'
        fadeOutInput.value = '0'
        syncControlValues()
        drawWaveform()
      }
    })

    const actionRow = createElement('div', { className: 'btn-group' }, [previewBtn, exportBtn, resetBtn])

    const previewAudio = createElement('audio', {
      className: 'audio-trim-player',
      controls: true,
      'aria-label': '选区试听播放器'
    })

    const previewHint = createElement('p', {
      className: 'audio-trim-empty-hint',
      textContent: '请先载入音频文件或点击「示例音频」，调整起止区间后即可试听与导出。'
    })

    function setStat(el, label, value) {
      el.replaceChildren(
        createElement('span', { className: 'stat-label', textContent: label }),
        createElement('span', { className: 'stat-value', textContent: value })
      )
    }

    function updateStats() {
      if (!currentAudio) return
      const selDur = Math.max(0, endSec - startSec)
      setStat(fileStat, '文件', currentAudio.name)
      setStat(durationStat, '总时长', formatDuration(currentAudio.duration))
      setStat(rateStat, '规格', `${currentAudio.sampleRate} Hz · ${currentAudio.channels.length} 声道`)
      setStat(selectionStat, '选区时长', formatDuration(selDur))
      rulerStart.textContent = '00:00.00'
      rulerMid.textContent = `选区: ${formatDuration(startSec)} - ${formatDuration(endSec)}`
      rulerEnd.textContent = formatDuration(currentAudio.duration)
    }

    function syncControlValues() {
      if (!currentAudio) return
      const maxStr = currentAudio.duration.toFixed(2)
      startRange.max = maxStr
      endRange.max = maxStr
      startNumber.max = maxStr
      endNumber.max = maxStr
      startRange.value = startSec.toFixed(2)
      startNumber.value = startSec.toFixed(2)
      endRange.value = endSec.toFixed(2)
      endNumber.value = endSec.toFixed(2)
      updateStats()
    }

    function setControlsEnabled(enabled) {
      startRange.disabled = !enabled
      startNumber.disabled = !enabled
      endRange.disabled = !enabled
      endNumber.disabled = !enabled
      fadeInInput.disabled = !enabled
      fadeOutInput.disabled = !enabled
      previewBtn.disabled = !enabled
      exportBtn.disabled = !enabled
      resetBtn.disabled = !enabled
    }

    function mixMono(channels) {
      if (channels.length === 1) return channels[0]
      const len = channels[0].length
      const mono = new Float32Array(len)
      for (let i = 0; i < len; i++) {
        let sum = 0
        for (let c = 0; c < channels.length; c++) sum += channels[c][i]
        mono[i] = sum / channels.length
      }
      return mono
    }

    function drawWaveform() {
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const width = canvas.width || 900
      const height = canvas.height || 180
      const bg = getCssVar('--color-bg', '#f7f8fa')
      const border = getCssVar('--color-border', '#e4e7ec')
      const primary = getCssVar('--color-primary', '#5e6ad2')
      const muted = getCssVar('--color-text-muted', '#828ea0')

      ctx.clearRect(0, 0, width, height)
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, width, height)

      // Centerline
      ctx.strokeStyle = border
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(0, height / 2)
      ctx.lineTo(width, height / 2)
      ctx.stroke()

      if (!currentAudio || !cachedPeaks.length) return

      const dur = currentAudio.duration || 1
      const startX = (startSec / dur) * width
      const endX = (endSec / dur) * width

      // Highlight selected region
      ctx.fillStyle = 'rgba(94, 106, 210, 0.14)'
      ctx.fillRect(startX, 0, Math.max(0, endX - startX), height)

      const barCount = cachedPeaks.length
      const step = width / barCount
      const barWidth = Math.max(1.5, step - 1)
      const midY = height / 2
      const maxBarHalf = height * 0.42

      for (let i = 0; i < barCount; i++) {
        const x = i * step
        const peak = cachedPeaks[i]
        const halfH = Math.max(2, peak * maxBarHalf)
        const inSelection = x + barWidth >= startX && x <= endX
        ctx.fillStyle = inSelection ? primary : muted
        ctx.fillRect(x, midY - halfH, barWidth, halfH * 2)
      }

      // Draw start & end selection boundaries
      ctx.strokeStyle = primary
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(startX, 0)
      ctx.lineTo(startX, height)
      ctx.moveTo(endX, 0)
      ctx.lineTo(endX, height)
      ctx.stroke()
    }

    function applyLoadedAudio(audioData) {
      currentAudio = audioData
      errorEl.textContent = ''
      const mono = mixMono(audioData.channels)
      cachedPeaks = computeWaveformPeaks(mono, 240)
      startSec = 0
      endSec = audioData.duration
      fadeInSec = 0
      fadeOutSec = 0
      fadeInInput.value = '0'
      fadeOutInput.value = '0'
      setControlsEnabled(true)
      syncControlValues()
      drawWaveform()
      previewHint.textContent = `已载入 ${audioData.name}，可拖动滑块或在波形图上点击调整起止位置。`
    }

    async function loadAudioFile(file) {
      if (!file) return
      errorEl.textContent = ''
      const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext
      if (!AudioCtx) {
        errorEl.textContent = '当前环境不支持 Web Audio 解码，可点击「示例音频」体验裁剪与导出。'
        return
      }
      try {
        if (!audioContext) {
          audioContext = new AudioCtx()
        }
        const arrayBuf = await file.arrayBuffer()
        const decoded = await audioContext.decodeAudioData(arrayBuf.slice(0))
        const channels = []
        for (let c = 0; c < decoded.numberOfChannels; c++) {
          channels.push(new Float32Array(decoded.getChannelData(c)))
        }
        applyLoadedAudio({
          name: file.name || 'audio.wav',
          sampleRate: decoded.sampleRate,
          duration: decoded.duration,
          channels
        })
        showToast(`已载入 ${file.name}`)
      } catch {
        errorEl.textContent = '音频解码失败，请确认文件为浏览器支持的音频格式。'
      }
    }

    function buildTrimmedWavBlob() {
      if (!currentAudio) return null
      const trimmed = sliceAudioChannels(currentAudio.channels, currentAudio.sampleRate, startSec, endSec, {
        fadeInSec,
        fadeOutSec
      })
      if (!trimmed.length || trimmed[0].length === 0) {
        errorEl.textContent = '选区时长必须大于 0 秒。'
        return null
      }
      errorEl.textContent = ''
      const wavBytes = encodeWav(trimmed, currentAudio.sampleRate)
      return new Blob([wavBytes], { type: 'audio/wav' })
    }

    function previewSelection() {
      const blob = buildTrimmedWavBlob()
      if (!blob) return
      revokeAllUrls()
      const url = trackUrl(blob)
      previewAudio.src = url
      if (typeof previewAudio.play === 'function') {
        Promise.resolve(previewAudio.play()).catch(() => {
          // Autoplay may be blocked in headless/non-gesture contexts
        })
      }
      showToast(`已生成选区试听（${formatDuration(endSec - startSec)}）`)
    }

    function exportWav() {
      const blob = buildTrimmedWavBlob()
      if (!blob) return
      const baseName = (currentAudio.name || 'audio').replace(/\.[^.]+$/, '')
      downloadBlob(`${baseName}-trimmed.wav`, blob)
    }

    function updateStart(val) {
      if (!currentAudio) return
      const parsed = Number(val)
      if (!Number.isFinite(parsed)) return
      const minGap = Math.min(0.05, currentAudio.duration)
      startSec = Math.max(0, Math.min(endSec - minGap, parsed))
      syncControlValues()
      drawWaveform()
    }

    function updateEnd(val) {
      if (!currentAudio) return
      const parsed = Number(val)
      if (!Number.isFinite(parsed)) return
      const minGap = Math.min(0.05, currentAudio.duration)
      endSec = Math.min(currentAudio.duration, Math.max(startSec + minGap, parsed))
      syncControlValues()
      drawWaveform()
    }

    function secFromPointer(event) {
      if (!currentAudio) return 0
      const rect = canvas.getBoundingClientRect()
      const w = rect.width || canvas.width || 1
      const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / w))
      return ratio * currentAudio.duration
    }

    canvas.addEventListener('pointerdown', event => {
      if (!currentAudio) return
      const sec = secFromPointer(event)
      draggingEdge = Math.abs(sec - startSec) <= Math.abs(sec - endSec) ? 'start' : 'end'
      if (draggingEdge === 'start') updateStart(sec)
      else updateEnd(sec)
    })

    const onPointerMove = event => {
      if (!draggingEdge || !currentAudio) return
      const sec = secFromPointer(event)
      if (draggingEdge === 'start') updateStart(sec)
      else updateEnd(sec)
    }

    const onPointerUp = () => {
      draggingEdge = null
    }

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)

    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0]
      if (file) loadAudioFile(file)
    })

    startRange.addEventListener('input', () => updateStart(startRange.value))
    startNumber.addEventListener('input', () => updateStart(startNumber.value))
    endRange.addEventListener('input', () => updateEnd(endRange.value))
    endNumber.addEventListener('input', () => updateEnd(endNumber.value))
    fadeInInput.addEventListener('input', () => {
      fadeInSec = Math.max(0, Number(fadeInInput.value) || 0)
    })
    fadeOutInput.addEventListener('input', () => {
      fadeOutSec = Math.max(0, Number(fadeOutInput.value) || 0)
    })

    const inputSection = createSection('选择音频源', createElement('div', { className: 'tool-stack' }, [dropRow, errorEl]))
    const editorSection = createSection(
      '波形裁剪与淡入淡出',
      createElement('div', { className: 'tool-stack' }, [
        statsRow,
        canvasWrap,
        controlsGrid,
        actionRow,
        previewHint,
        previewAudio
      ])
    )

    container.append(privacyNotice, inputSection, editorSection)
    drawWaveform()

    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      previewAudio.pause?.()
      previewAudio.removeAttribute('src')
      revokeAllUrls()
      if (audioContext && typeof audioContext.close === 'function') {
        Promise.resolve(audioContext.close()).catch(() => {})
        audioContext = null
      }
    }
  }
}
