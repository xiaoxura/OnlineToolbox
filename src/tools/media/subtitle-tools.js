import {
  createElement,
  createSection,
  createCopyButton,
  createSegmentedGroup,
  showToast
} from '../../utils/dom.js'
import { downloadText } from '../../utils/download.js'

const SAMPLE_SRT = `1
00:00:01,200 --> 00:00:04,600
欢迎来到本地在线工具箱
Welcome to the Local Online Toolbox

2
00:00:05,000 --> 00:00:08,800
所有字幕转换与时间轴偏移均在浏览器内完成
All subtitle conversions and shifts run in your browser

3
00:00:09,350 --> 00:00:13,100
支持 SRT、WebVTT、LRC 歌词与双语纯文本提取
Supports SRT, WebVTT, LRC lyrics, and bilingual text extraction

4
00:00:13,600 --> 00:00:17,400
无需上传文件，保护你的隐私与创作内容
No file uploads required to keep your content private`

function normalizeInput(text) {
  return String(text ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
}

function parseTimestampToMs(raw) {
  const cleaned = String(raw ?? '').trim()
  // Supports HH:MM:SS,mmm | HH:MM:SS.mmm | MM:SS.mmm | MM:SS,mmm
  const match = cleaned.match(/^(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2})(?:[.,:](\d{1,3}))?$/)
  if (!match) return null
  const hours = match[1] ? Number(match[1]) : 0
  const minutes = Number(match[2])
  const seconds = Number(match[3])
  const fracRaw = match[4] ?? '0'
  let ms = 0
  if (fracRaw.length === 1) ms = Number(fracRaw) * 100
  else if (fracRaw.length === 2) ms = Number(fracRaw) * 10
  else ms = Number(fracRaw)
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || !Number.isFinite(seconds) || !Number.isFinite(ms)) {
    return null
  }
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + ms
}

function formatMsSrtOrVtt(ms, separator) {
  const safe = Math.max(0, Math.round(Number(ms) || 0))
  const hours = Math.floor(safe / 3600000)
  const minutes = Math.floor((safe % 3600000) / 60000)
  const seconds = Math.floor((safe % 60000) / 1000)
  const millis = safe % 1000
  return (
    `${String(hours).padStart(2, '0')}:` +
    `${String(minutes).padStart(2, '0')}:` +
    `${String(seconds).padStart(2, '0')}${separator}` +
    `${String(millis).padStart(3, '0')}`
  )
}

function formatMsLrc(ms) {
  const safe = Math.max(0, Math.round(Number(ms) || 0))
  const totalMinutes = Math.floor(safe / 60000)
  const seconds = Math.floor((safe % 60000) / 1000)
  const centis = Math.floor((safe % 1000) / 10)
  return `[${String(totalMinutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(centis).padStart(2, '0')}]`
}

export function detectSubtitleFormat(text) {
  const normalized = normalizeInput(text).trim()
  if (!normalized) return 'srt'
  if (/^WEBVTT(?:\s|$)/m.test(normalized)) return 'vtt'
  if (/\d{1,2}:\d{2}:\d{2},\d{1,3}\s*-->\s*\d{1,2}:\d{2}:\d{2},\d{1,3}/.test(normalized)) {
    return 'srt'
  }
  if (/(?:\d{1,2}:)?\d{1,2}:\d{2}\.\d{1,3}\s*-->\s*(?:\d{1,2}:)?\d{1,2}:\d{2}\.\d{1,3}/.test(normalized)) {
    return 'vtt'
  }
  if (/^\s*\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/m.test(normalized)) {
    return 'lrc'
  }
  if (/-->/.test(normalized)) return 'srt'
  return 'srt'
}

function parseArrowBlocks(text, { stripVttHeader = false } = {}) {
  const normalized = normalizeInput(text)
  const blocks = normalized.split(/\n{2,}/)
  const cues = []

  for (const rawBlock of blocks) {
    const trimmed = rawBlock.trim()
    if (!trimmed) continue
    if (stripVttHeader) {
      if (/^WEBVTT(?:\s|$)/.test(trimmed)) continue
      if (/^(?:NOTE|STYLE|REGION)(?:\s|$)/.test(trimmed)) continue
    }
    const lines = trimmed.split('\n')
    const timeIdx = lines.findIndex(line => line.includes('-->'))
    if (timeIdx < 0) continue

    const timeLine = lines[timeIdx].trim()
    const parts = timeLine.split('-->')
    if (parts.length < 2) continue

    const startToken = parts[0].trim().split(/\s+/)[0]
    const endToken = parts[1].trim().split(/\s+/)[0]
    const startMs = parseTimestampToMs(startToken)
    const endMs = parseTimestampToMs(endToken)
    if (startMs === null || endMs === null) continue

    const cueText = lines
      .slice(timeIdx + 1)
      .join('\n')
      .trim()

    cues.push({
      index: cues.length + 1,
      startMs,
      endMs: Math.max(startMs, endMs),
      text: cueText
    })
  }

  return cues
}

export function parseSrt(text) {
  return parseArrowBlocks(text, { stripVttHeader: false })
}

export function parseVtt(text) {
  return parseArrowBlocks(text, { stripVttHeader: true })
}

export function parseLrc(text) {
  const normalized = normalizeInput(text)
  const lines = normalized.split('\n')
  const entries = []
  const tagRegex = /\[(\d{1,3}:\d{2}(?:[.:]\d{1,3})?)\]/g

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue
    const matches = [...line.matchAll(tagRegex)]
    if (!matches.length) continue
    const lyricText = line.replace(tagRegex, '').trim()
    for (const match of matches) {
      const startMs = parseTimestampToMs(match[1])
      if (startMs === null) continue
      entries.push({ startMs, text: lyricText })
    }
  }

  entries.sort((a, b) => a.startMs - b.startMs)

  // Merge entries sharing identical timestamps (common in bilingual LRC files)
  const merged = []
  for (const entry of entries) {
    const prev = merged[merged.length - 1]
    if (prev && prev.startMs === entry.startMs) {
      if (entry.text) {
        prev.text = prev.text ? `${prev.text}\n${entry.text}` : entry.text
      }
    } else {
      merged.push({ startMs: entry.startMs, text: entry.text })
    }
  }

  return merged.map((item, idx) => {
    const next = merged[idx + 1]
    const endMs = next ? Math.max(item.startMs, next.startMs) : item.startMs + 3000
    return {
      index: idx + 1,
      startMs: item.startMs,
      endMs,
      text: item.text
    }
  })
}

export function parseSubtitles(text) {
  const format = detectSubtitleFormat(text)
  if (format === 'vtt') return parseVtt(text)
  if (format === 'lrc') return parseLrc(text)
  return parseSrt(text)
}

export function shiftSubtitles(cues, offsetMs) {
  const delta = Number(offsetMs) || 0
  return (Array.isArray(cues) ? cues : []).map((cue, idx) => {
    const startMs = Math.max(0, Math.round((Number(cue.startMs) || 0) + delta))
    const endMs = Math.max(startMs, Math.round((Number(cue.endMs) || 0) + delta))
    return {
      index: idx + 1,
      startMs,
      endMs,
      text: cue.text ?? ''
    }
  })
}

function selectCueLines(text, lineIndex) {
  if (lineIndex === undefined || lineIndex === null || lineIndex === '' || lineIndex === 'all' || lineIndex === 0) {
    return String(text ?? '')
  }
  const idx = Number(lineIndex)
  if (!Number.isInteger(idx) || idx < 1) return String(text ?? '')
  const lines = String(text ?? '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
  return lines[idx - 1] ?? ''
}

function filterCuesByLine(cues, lineIndex) {
  if (lineIndex === undefined || lineIndex === null || lineIndex === '' || lineIndex === 'all' || lineIndex === 0) {
    return cues
  }
  const filtered = []
  for (const cue of cues) {
    const text = selectCueLines(cue.text, lineIndex)
    if (text) {
      filtered.push({
        ...cue,
        index: filtered.length + 1,
        text
      })
    }
  }
  return filtered
}

export function formatSrt(cues) {
  return (Array.isArray(cues) ? cues : [])
    .map((cue, idx) => {
      const start = formatMsSrtOrVtt(cue.startMs, ',')
      const end = formatMsSrtOrVtt(cue.endMs, ',')
      return `${idx + 1}\n${start} --> ${end}\n${cue.text ?? ''}`
    })
    .join('\n\n')
}

export function formatVtt(cues) {
  const list = Array.isArray(cues) ? cues : []
  if (!list.length) return 'WEBVTT\n'
  const body = list
    .map(cue => {
      const start = formatMsSrtOrVtt(cue.startMs, '.')
      const end = formatMsSrtOrVtt(cue.endMs, '.')
      return `${start} --> ${end}\n${cue.text ?? ''}`
    })
    .join('\n\n')
  return `WEBVTT\n\n${body}`
}

export function formatLrc(cues) {
  const lines = []
  for (const cue of Array.isArray(cues) ? cues : []) {
    const tag = formatMsLrc(cue.startMs)
    const parts = String(cue.text ?? '')
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean)
    if (!parts.length) {
      lines.push(tag)
    } else {
      for (const part of parts) {
        lines.push(`${tag}${part}`)
      }
    }
  }
  return lines.join('\n')
}

export function extractPlainText(cues, { lineIndex = 'all' } = {}) {
  const out = []
  for (const cue of Array.isArray(cues) ? cues : []) {
    const selected = selectCueLines(cue.text, lineIndex).trim()
    if (selected) out.push(selected)
  }
  return out.join('\n')
}

const FORMAT_META = {
  srt: { label: 'SRT', ext: 'srt', mime: 'application/x-subrip;charset=utf-8' },
  vtt: { label: 'WebVTT', ext: 'vtt', mime: 'text/vtt;charset=utf-8' },
  lrc: { label: 'LRC', ext: 'lrc', mime: 'text/plain;charset=utf-8' },
  txt: { label: '纯文本', ext: 'txt', mime: 'text/plain;charset=utf-8' }
}

export default {
  render(container) {
    let targetFormat = 'vtt'
    let lineFilter = 'all'

    const formatGroup = createSegmentedGroup(
      [
        { value: 'srt', label: 'SRT' },
        { value: 'vtt', label: 'WebVTT (.vtt)' },
        { value: 'lrc', label: 'LRC 歌词' },
        { value: 'txt', label: '纯文本' }
      ],
      val => {
        targetFormat = val
        updateDownloadLabel()
        convert()
      },
      { label: '目标字幕格式' }
    )
    formatGroup.setValue('vtt')

    const offsetInput = createElement('input', {
      className: 'option-input',
      type: 'number',
      value: '0',
      step: '100',
      'aria-label': '时间轴偏移（毫秒）'
    })

    const nudgeButtons = [-1000, -500, 500, 1000].map(delta =>
      createElement('button', {
        className: 'btn btn-secondary btn-sm',
        type: 'button',
        textContent: `${delta > 0 ? '+' : ''}${delta}ms`,
        onClick: () => {
          const current = Number(offsetInput.value) || 0
          offsetInput.value = String(current + delta)
          convert()
        }
      })
    )

    const lineGroup = createSegmentedGroup(
      [
        { value: 'all', label: '全部' },
        { value: '1', label: '仅第 1 行' },
        { value: '2', label: '仅第 2 行' }
      ],
      val => {
        lineFilter = val
        convert()
      },
      { label: '双语字幕行筛选' }
    )

    const optionBar = createElement('div', { className: 'option-row' }, [
      createElement('span', { className: 'option-label', textContent: '输出格式' }),
      formatGroup,
      createElement('span', { className: 'option-label', textContent: '时间偏移 (ms)' }),
      offsetInput,
      createElement('div', { className: 'btn-group' }, nudgeButtons),
      createElement('span', { className: 'option-label', textContent: '行筛选' }),
      lineGroup
    ])

    const fileInput = createElement('input', {
      type: 'file',
      accept: '.srt,.vtt,.lrc,.txt',
      'aria-label': '导入字幕文件',
      style: { display: 'none' }
    })

    const inputTextarea = createElement('textarea', {
      className: 'textarea large',
      placeholder: '粘贴 SRT、WebVTT 或 LRC 字幕内容，或点击上方「导入文件」/「示例数据」...',
      'aria-label': '输入字幕内容'
    })

    const importBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '导入文件',
      onClick: () => fileInput.click()
    })

    const sampleBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '示例数据',
      onClick: () => {
        inputTextarea.value = SAMPLE_SRT
        convert()
      }
    })

    const clearBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '清空',
      onClick: () => {
        inputTextarea.value = ''
        offsetInput.value = '0'
        convert()
        inputTextarea.focus()
      }
    })

    const errorEl = createElement('div', { className: 'error-text' })

    const inputBody = createElement('div', { className: 'tool-stack' }, [fileInput, inputTextarea, errorEl])
    const inputSection = createSection('输入字幕', inputBody, [importBtn, sampleBtn, clearBtn])

    const outputTextarea = createElement('textarea', {
      className: 'textarea large',
      readonly: 'readonly',
      placeholder: '转换后的字幕将在这里显示...',
      'aria-label': '输出字幕内容'
    })

    const detectedStat = createElement('div', { className: 'stat-item' })
    const countStat = createElement('div', { className: 'stat-item' })
    const durationStat = createElement('div', { className: 'stat-item' })
    const statsRow = createElement('div', { className: 'stats-row' }, [detectedStat, countStat, durationStat])

    const copyBtn = createCopyButton(() => outputTextarea.value)
    const downloadBtn = createElement('button', {
      className: 'btn btn-primary btn-sm',
      type: 'button',
      textContent: '下载 .vtt',
      onClick: () => {
        if (!outputTextarea.value) {
          showToast('暂无可下载的字幕内容')
          return
        }
        const meta = FORMAT_META[targetFormat] || FORMAT_META.srt
        downloadText(`subtitles.${meta.ext}`, outputTextarea.value, meta.mime)
      }
    })

    function updateDownloadLabel() {
      const meta = FORMAT_META[targetFormat] || FORMAT_META.srt
      downloadBtn.textContent = `下载 .${meta.ext}`
    }

    const outputBody = createElement('div', { className: 'tool-stack' }, [statsRow, outputTextarea])
    const outputSection = createSection('转换结果', outputBody, [copyBtn, downloadBtn])

    function setStat(el, label, value) {
      el.replaceChildren(
        createElement('span', { className: 'stat-label', textContent: label }),
        createElement('span', { className: 'stat-value', textContent: value })
      )
    }

    function clearStats() {
      detectedStat.replaceChildren()
      countStat.replaceChildren()
      durationStat.replaceChildren()
    }

    function convert() {
      const raw = inputTextarea.value
      errorEl.textContent = ''
      if (!raw.trim()) {
        outputTextarea.value = ''
        clearStats()
        return
      }

      const detected = detectSubtitleFormat(raw)
      const parsed = parseSubtitles(raw)
      if (!parsed.length) {
        outputTextarea.value = ''
        clearStats()
        errorEl.textContent = '未能识别有效的字幕时间轴，请检查是否为 SRT、WebVTT 或 LRC 格式。'
        return
      }

      const offsetMs = Number(offsetInput.value) || 0
      const shifted = shiftSubtitles(parsed, offsetMs)
      const filtered = filterCuesByLine(shifted, lineFilter)

      let result = ''
      if (targetFormat === 'srt') {
        result = formatSrt(filtered)
      } else if (targetFormat === 'vtt') {
        result = formatVtt(filtered)
      } else if (targetFormat === 'lrc') {
        result = formatLrc(filtered)
      } else {
        result = extractPlainText(shifted, { lineIndex: lineFilter })
      }

      outputTextarea.value = result
      const maxEnd = shifted.reduce((acc, c) => Math.max(acc, c.endMs), 0)
      setStat(detectedStat, '源格式', detected.toUpperCase())
      setStat(countStat, '字幕条数', `${filtered.length} 条`)
      setStat(durationStat, '总时长', formatMsSrtOrVtt(maxEnd, '.'))
    }

    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0]
      if (!file) return
      try {
        const text = typeof file.text === 'function' ? await file.text() : await new Response(file).text()
        inputTextarea.value = text
        convert()
        showToast(`已载入 ${file.name}`)
      } catch {
        errorEl.textContent = '读取字幕文件失败，请重试。'
      }
      fileInput.value = ''
    })

    inputTextarea.addEventListener('input', convert)
    offsetInput.addEventListener('input', convert)

    container.append(optionBar, inputSection, outputSection)
  }
}
