import "../../styles/tools/timestamp.css"
import { createElement, createCopyButton, createSection, copyToClipboard } from '../../utils/dom.js'

export default {
  render(container) {
    // Current timestamp display
    const currentTimeEl = createElement('div', { className: 'live-timestamp' })
    const currentDateEl = createElement('div', { className: 'sub-label' })
    let paused = false
    let latestSec = 0
    let latestMs = 0

    function refreshCurrentTime() {
      const now = Date.now()
      const sec = Math.floor(now / 1000)
      latestSec = sec
      latestMs = now
      currentTimeEl.textContent = `${sec} / ${now}`
      currentDateEl.textContent = formatTimestamp(now, 'local')
    }

    const copySecBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '复制秒',
      onClick: () => copyToClipboard(String(latestSec))
    })
    const copyMsBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '复制毫秒',
      onClick: () => copyToClipboard(String(latestMs))
    })
    const pauseBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '暂停',
      onClick: () => {
        paused = !paused
        pauseBtn.textContent = paused ? '继续' : '暂停'
      }
    })
    const fillNowBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '填入下方',
      onClick: () => {
        tsInput.value = String(latestSec)
        convertTimestampToDate()
      }
    })

    const currentSection = createSection(
      '当前时间戳',
      createElement('div', {}, [currentTimeEl, currentDateEl]),
      [copySecBtn, copyMsBtn, fillNowBtn, pauseBtn]
    )
    container.appendChild(currentSection)

    refreshCurrentTime()
    let timer = setInterval(() => {
      // Defensive: if the tool was removed without the SPA calling dispose(),
      // stop the timer instead of updating detached DOM forever.
      if (!container.isConnected) {
        clearInterval(timer)
        timer = null
        return
      }
      if (!paused) refreshCurrentTime()
    }, 1000)

    // --- Section 1: Timestamp → Date ---
    const tsInput = createElement('input', {
      className: 'input',
      type: 'text',
      placeholder: '输入时间戳（秒或毫秒，自动识别）'
    })

    const formatSelect = createElement('select', { className: 'select' }, [
      createElement('option', { value: 'iso', textContent: 'ISO 8601' }),
      createElement('option', { value: 'local', textContent: '本地时间' }),
      createElement('option', { value: 'utc', textContent: 'UTC' })
    ])

    const tsResult = createElement('div', {
      className: 'inline-result'
    })

    const tsCopyBtn = createCopyButton(() => tsResult.textContent)

    function convertTimestampToDate() {
      const val = tsInput.value.trim()
      if (!val) { tsResult.textContent = ''; return }
      const num = Number(val)
      if (isNaN(num)) { tsResult.textContent = '请输入有效数字'; return }

      const ms = detectMilliseconds(num)
      const fmt = formatSelect.value
      tsResult.textContent = formatTimestamp(ms, fmt)
    }

    tsInput.addEventListener('input', convertTimestampToDate)
    formatSelect.addEventListener('change', convertTimestampToDate)

    const tsInputRow = createElement('div', { className: 'form-row' }, [
      createElement('div', { className: 'form-group' }, [
        createElement('label', { className: 'label', textContent: '时间戳' }),
        tsInput
      ]),
      createElement('div', { className: 'form-group' }, [
        createElement('label', { className: 'label', textContent: '格式' }),
        formatSelect
      ])
    ])
    const tsContent = createElement('div', {}, [tsInputRow, tsResult])
    const tsSection = createSection('时间戳 → 日期', tsContent, [tsCopyBtn])
    container.appendChild(tsSection)

    // --- Section 2: Date → Timestamp ---
    const dateInput = createElement('input', {
      className: 'input',
      type: 'datetime-local'
    })

    // Set default to now
    const now = new Date()
    dateInput.value = localISOString(now)

    const dateResult = createElement('div', {
      className: 'inline-result'
    })

    const dateCopyBtn = createCopyButton(() => dateResult.textContent)

    function convertDateToTimestamp() {
      const val = dateInput.value
      if (!val) { dateResult.textContent = ''; return }
      const date = new Date(val)
      if (isNaN(date.getTime())) { dateResult.textContent = '无效日期'; return }
      const ms = date.getTime()
      const sec = Math.floor(ms / 1000)
      dateResult.textContent = `秒: ${sec}　毫秒: ${ms}`
    }

    dateInput.addEventListener('input', convertDateToTimestamp)
    convertDateToTimestamp()

    const dateContent = createElement('div', {}, [dateInput, dateResult])
    const dateSection = createSection('日期 → 时间戳', dateContent, [dateCopyBtn])
    container.appendChild(dateSection)

    return () => {
      if (timer) clearInterval(timer)
      timer = null
    }
  }
}

// Interpret a numeric value as seconds or milliseconds. A seconds reading that
// falls outside a plausible calendar range is almost certainly milliseconds.
function detectMilliseconds(num) {
  if (!Number.isFinite(num)) return NaN
  const asSeconds = num * 1000
  const year = new Date(asSeconds).getFullYear()
  return (Number.isNaN(year) || year > 3000 || year < 1) ? num : asSeconds
}

function formatTimestamp(ms, fmt) {
  const date = new Date(ms)
  switch (fmt) {
    case 'iso':
      return date.toISOString()
    case 'utc':
      return date.toUTCString()
    case 'local':
    default:
      return date.toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
  }
}

function localISOString(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  const h = String(date.getHours()).padStart(2, '0')
  const min = String(date.getMinutes()).padStart(2, '0')
  return `${y}-${m}-${d}T${h}:${min}`
}