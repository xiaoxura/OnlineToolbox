import '../../styles/tools/drop-area.css'
import '../../styles/tools/hex-viewer.css'
import {
  createCopyButton,
  createDropLabel,
  createElement,
  createSection,
  createSegmentedGroup,
  showToast
} from '../../utils/dom.js'

const PAGE_SIZE = 4096
const MAX_SEARCH_MATCHES = 5000

function toUint8Array(input) {
  if (input instanceof Uint8Array) return input
  if (input instanceof ArrayBuffer) return new Uint8Array(input)
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
  return new Uint8Array(0)
}

function startsWithBytes(bytes, signature, offset = 0) {
  if (bytes.length < offset + signature.length) return false
  for (let i = 0; i < signature.length; i++) {
    if (bytes[offset + i] !== signature[i]) return false
  }
  return true
}

function isLikelyPlainText(bytes) {
  if (!bytes.length) return false
  const sampleLen = Math.min(bytes.length, 1024)
  for (let i = 0; i < sampleLen; i++) {
    const b = bytes[i]
    if (b === 0) return false
    if (b < 0x09 || (b > 0x0d && b < 0x20 && b !== 0x1b)) return false
  }
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true })
    decoder.decode(bytes.subarray(0, sampleLen))
    return true
  } catch {
    return false
  }
}

export function detectMagicSignature(input) {
  const bytes = toUint8Array(input)
  if (!bytes.length) {
    return {
      format: 'Empty',
      mime: 'application/octet-stream',
      extension: '',
      signature: '',
      description: '空数据 (0 B)'
    }
  }

  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { format: 'PNG', mime: 'image/png', extension: '.png', signature: '89 50 4E 47 0D 0A 1A 0A', description: 'PNG 图像' }
  }
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    return { format: 'JPEG', mime: 'image/jpeg', extension: '.jpg', signature: 'FF D8 FF', description: 'JPEG 图像' }
  }
  if (startsWithBytes(bytes, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) || startsWithBytes(bytes, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])) {
    return { format: 'GIF', mime: 'image/gif', extension: '.gif', signature: '47 49 46 38', description: 'GIF 动图' }
  }
  if (startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWithBytes(bytes, [0x57, 0x45, 0x42, 0x50], 8)) {
    return { format: 'WebP', mime: 'image/webp', extension: '.webp', signature: '52 49 46 46 ... 57 45 42 50', description: 'WebP 图像' }
  }
  if (startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWithBytes(bytes, [0x57, 0x41, 0x56, 0x45], 8)) {
    return { format: 'WAV / RIFF', mime: 'audio/wav', extension: '.wav', signature: '52 49 46 46 ... 57 41 56 45', description: 'WAV 音频 (RIFF)' }
  }
  if (startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46])) {
    return { format: 'RIFF', mime: 'application/octet-stream', extension: '.riff', signature: '52 49 46 46', description: 'RIFF 容器文件' }
  }
  if (startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return { format: 'PDF', mime: 'application/pdf', extension: '.pdf', signature: '25 50 44 46 2D', description: 'PDF 文档' }
  }
  if (
    startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04]) ||
    startsWithBytes(bytes, [0x50, 0x4b, 0x05, 0x06]) ||
    startsWithBytes(bytes, [0x50, 0x4b, 0x07, 0x08])
  ) {
    return { format: 'ZIP / JAR / DOCX', mime: 'application/zip', extension: '.zip', signature: '50 4B 03 04', description: 'ZIP 归档 / Office 文档' }
  }
  if (startsWithBytes(bytes, [0x1f, 0x8b])) {
    return { format: 'GZIP', mime: 'application/gzip', extension: '.gz', signature: '1F 8B', description: 'GZIP 压缩文件' }
  }
  if (startsWithBytes(bytes, [0x7f, 0x45, 0x4c, 0x46])) {
    return { format: 'ELF', mime: 'application/x-elf', extension: '.elf', signature: '7F 45 4C 46', description: 'Linux / Unix ELF 可执行文件' }
  }
  if (startsWithBytes(bytes, [0x00, 0x61, 0x73, 0x6d])) {
    return { format: 'WASM', mime: 'application/wasm', extension: '.wasm', signature: '00 61 73 6D', description: 'WebAssembly 模块' }
  }
  if (startsWithBytes(bytes, [0x53, 0x51, 0x4c, 0x69, 0x74, 0x65, 0x20, 0x66, 0x6f, 0x72, 0x6d, 0x61, 0x74, 0x20, 0x33, 0x00])) {
    return { format: 'SQLite', mime: 'application/vnd.sqlite3', extension: '.sqlite', signature: '53 51 4C 69 74 65 ... 00', description: 'SQLite 3 数据库' }
  }
  if (startsWithBytes(bytes, [0x66, 0x74, 0x79, 0x70], 4)) {
    return { format: 'MP4 / ISO-BMFF', mime: 'video/mp4', extension: '.mp4', signature: '.... 66 74 79 70', description: 'MP4 / ISO-BMFF 媒体容器' }
  }
  if (
    startsWithBytes(bytes, [0x49, 0x44, 0x33]) ||
    startsWithBytes(bytes, [0xff, 0xfb]) ||
    startsWithBytes(bytes, [0xff, 0xf3]) ||
    startsWithBytes(bytes, [0xff, 0xf2])
  ) {
    return {
      format: 'MP3 / ID3',
      mime: 'audio/mpeg',
      extension: '.mp3',
      signature: startsWithBytes(bytes, [0x49, 0x44, 0x33]) ? '49 44 33' : 'FF FB',
      description: 'MP3 音频文件'
    }
  }
  if (startsWithBytes(bytes, [0x4f, 0x67, 0x67, 0x53])) {
    return { format: 'OGG', mime: 'audio/ogg', extension: '.ogg', signature: '4F 67 67 53', description: 'OGG 容器文件' }
  }
  if (startsWithBytes(bytes, [0xef, 0xbb, 0xbf])) {
    return { format: 'UTF-8 BOM', mime: 'text/plain;charset=utf-8', extension: '.txt', signature: 'EF BB BF', description: '带 BOM 的 UTF-8 文本' }
  }
  if (isLikelyPlainText(bytes)) {
    return { format: 'Plain Text', mime: 'text/plain', extension: '.txt', signature: 'ASCII / UTF-8', description: '纯文本数据' }
  }

  const headHex = [...bytes.subarray(0, Math.min(8, bytes.length))]
    .map(b => b.toString(16).toUpperCase().padStart(2, '0'))
    .join(' ')
  return {
    format: 'Unknown Binary',
    mime: 'application/octet-stream',
    extension: '.bin',
    signature: headHex,
    description: '未知二进制格式'
  }
}

export function formatHexDump(input, { offset = 0, length, bytesPerRow = 16 } = {}) {
  const bytes = toUint8Array(input)
  const cols = bytesPerRow === 8 ? 8 : 16
  const start = Math.max(0, Math.min(Math.trunc(Number(offset) || 0), bytes.length))
  const requestedLen = length === undefined ? bytes.length - start : Math.max(0, Math.trunc(Number(length) || 0))
  const end = Math.min(bytes.length, start + requestedLen)

  if (start >= end) return ''

  const lines = []
  for (let pos = start; pos < end; pos += cols) {
    const rowEnd = Math.min(end, pos + cols)
    const offsetStr = pos.toString(16).toUpperCase().padStart(8, '0')
    const hexParts = []
    let ascii = ''

    for (let i = 0; i < cols; i++) {
      const idx = pos + i
      if (idx < rowEnd) {
        const b = bytes[idx]
        hexParts.push(b.toString(16).toUpperCase().padStart(2, '0'))
        ascii += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.'
      } else {
        hexParts.push('  ')
        ascii += ' '
      }
      if (cols === 16 && i === 7) hexParts.push('')
    }

    lines.push(`${offsetStr}  ${hexParts.join(' ')}  |${ascii}|`)
  }
  return lines.join('\n')
}

function parseHexQueryBytes(trimmed) {
  const tokens = trimmed
    .replace(/[,:;]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

  if (tokens.length === 1 && /^(?:0x)?[0-9a-fA-F]+$/.test(tokens[0])) {
    const clean = tokens[0].replace(/^0x/i, '')
    if (clean.length === 0 || clean.length % 2 !== 0) return null
    const out = new Uint8Array(clean.length / 2)
    for (let i = 0; i < out.length; i++) {
      out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
    }
    return out
  }

  const out = []
  for (const token of tokens) {
    const clean = token.replace(/^0x/i, '')
    if (!/^[0-9a-fA-F]{2}$/.test(clean)) return null
    out.push(parseInt(clean, 16))
  }
  return out.length ? new Uint8Array(out) : null
}

function looksLikeAutoHexQuery(trimmed) {
  if (/^0x[0-9a-fA-F]{2}(?:[\s,:]+(?:0x)?[0-9a-fA-F]{2})*$/i.test(trimmed)) return true
  if (/^[0-9a-fA-F]{2}(?:[\s,:]+[0-9a-fA-F]{2})+$/i.test(trimmed)) return true
  return false
}

export function searchHexPattern(input, query, { mode = 'auto' } = {}) {
  const bytes = toUint8Array(input)
  const rawQuery = String(query ?? '')
  const trimmed = rawQuery.trim()
  if (!trimmed || !bytes.length) {
    return { mode: mode === 'hex' ? 'hex' : 'ascii', bytes: new Uint8Array(0), length: 0, matches: [] }
  }

  let resolvedMode = mode
  let patternBytes = null

  if (mode === 'hex' || (mode === 'auto' && looksLikeAutoHexQuery(trimmed))) {
    const parsed = parseHexQueryBytes(trimmed)
    if (parsed) {
      resolvedMode = 'hex'
      patternBytes = parsed
    } else if (mode === 'hex') {
      throw new Error('请输入有效的十六进制字节序列，例如 89 50 4E 47')
    }
  }

  if (!patternBytes) {
    resolvedMode = 'ascii'
    patternBytes = new TextEncoder().encode(rawQuery)
  }

  const matches = []
  const patLen = patternBytes.length
  if (patLen === 0 || patLen > bytes.length) {
    return { mode: resolvedMode, bytes: patternBytes, length: patLen, matches }
  }

  const first = patternBytes[0]
  const limit = bytes.length - patLen
  for (let i = 0; i <= limit; i++) {
    if (bytes[i] !== first) continue
    let matched = true
    for (let j = 1; j < patLen; j++) {
      if (bytes[i + j] !== patternBytes[j]) {
        matched = false
        break
      }
    }
    if (matched) {
      matches.push(i)
      if (matches.length >= MAX_SEARCH_MATCHES) break
    }
  }

  return {
    mode: resolvedMode,
    bytes: patternBytes,
    length: patLen,
    matches
  }
}

function buildSamplePngBinary() {
  const headerAndIhdr = [
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d,
    0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01,
    0x00, 0x00, 0x00, 0x01,
    0x08, 0x02, 0x00, 0x00, 0x00,
    0x90, 0x77, 0x53, 0xde
  ]
  const textPayload = new TextEncoder().encode('Comment\0OnlineToolbox Hex Viewer Sample PNG Payload (magic 89 50 4E 47)')
  const textLen = textPayload.length
  const textChunkHeader = [
    (textLen >>> 24) & 0xff,
    (textLen >>> 16) & 0xff,
    (textLen >>> 8) & 0xff,
    textLen & 0xff,
    0x74, 0x45, 0x58, 0x74
  ]
  const dummyCrc = [0x12, 0x34, 0x56, 0x78]
  const iendChunk = [
    0x00, 0x00, 0x00, 0x00,
    0x49, 0x45, 0x4e, 0x44,
    0xae, 0x42, 0x60, 0x82
  ]

  const total = headerAndIhdr.length + textChunkHeader.length + textPayload.length + dummyCrc.length + iendChunk.length
  const out = new Uint8Array(total)
  let offset = 0
  out.set(headerAndIhdr, offset); offset += headerAndIhdr.length
  out.set(textChunkHeader, offset); offset += textChunkHeader.length
  out.set(textPayload, offset); offset += textPayload.length
  out.set(dummyCrc, offset); offset += dummyCrc.length
  out.set(iendChunk, offset)
  return out
}

function formatByteSize(len) {
  if (len < 1024) return `${len} B`
  if (len < 1024 * 1024) return `${(len / 1024).toFixed(2)} KB (${len.toLocaleString()} B)`
  return `${(len / (1024 * 1024)).toFixed(2)} MB (${len.toLocaleString()} B)`
}

export default {
  render(container) {
    container.classList.add('tool-wide')

    let currentBytes = new Uint8Array(0)
    let currentFileName = ''
    let bytesPerRow = 16
    let currentPage = 0
    let searchMode = 'auto'
    let searchResult = { mode: 'ascii', bytes: new Uint8Array(0), length: 0, matches: [] }
    let activeMatchIdx = -1

    const fileInput = createElement('input', {
      className: 'input',
      type: 'file',
      'aria-label': '选择本地二进制文件'
    })

    const errorEl = createElement('div', { className: 'error-text' })
    const statsRow = createElement('div', { className: 'stats-row' })

    const searchInput = createElement('input', {
      className: 'input hex-search-input',
      type: 'search',
      placeholder: '搜索 Hex 字节（如 89 50 4E 47）或 ASCII 字符串（如 IHDR）…',
      'aria-label': '搜索 Hex 或 ASCII'
    })

    const searchModeSelect = createElement(
      'select',
      { className: 'select', 'aria-label': '搜索模式' },
      [
        createElement('option', { value: 'auto', textContent: '自动识别 (Hex/ASCII)' }),
        createElement('option', { value: 'hex', textContent: '仅 Hex 字节' }),
        createElement('option', { value: 'ascii', textContent: '仅 ASCII 文本' })
      ]
    )

    const matchBadge = createElement('span', { className: 'hex-match-badge', textContent: '0 处匹配' })

    const prevMatchBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '上一处',
      disabled: true
    })

    const nextMatchBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '下一处',
      disabled: true
    })

    const colsGroup = createSegmentedGroup(
      [
        { value: '16', label: '16 字节/行' },
        { value: '8', label: '8 字节/行' }
      ],
      value => {
        bytesPerRow = Number(value) === 8 ? 8 : 16
        renderHexView()
      },
      { label: '每行字节数' }
    )

    const prevPageBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '上一页',
      disabled: true
    })
    const nextPageBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '下一页',
      disabled: true
    })
    const pagerInfo = createElement('span', { className: 'hex-pager-info', textContent: '第 0 / 0 页' })
    const offsetJumpInput = createElement('input', {
      className: 'input hex-offset-input',
      type: 'text',
      placeholder: '跳转偏移如 0x100',
      'aria-label': '跳转到指定字节偏移'
    })
    const jumpBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '跳转'
    })

    const hexScrollBox = createElement('div', { className: 'hex-dump-scroll' })

    const getTotalPages = () => (currentBytes.length ? Math.ceil(currentBytes.length / PAGE_SIZE) : 0)

    const renderStats = () => {
      statsRow.replaceChildren()
      if (!currentBytes.length) return
      const magic = detectMagicSignature(currentBytes)
      const start = currentPage * PAGE_SIZE
      const end = Math.min(currentBytes.length, start + PAGE_SIZE)
      const items = [
        { label: '文件大小', value: formatByteSize(currentBytes.length) },
        { label: '识别格式 / 魔数', value: `${magic.format} (${magic.signature || magic.description})` },
        {
          label: '显示范围',
          value: `0x${start.toString(16).toUpperCase().padStart(8, '0')} – 0x${Math.max(start, end - 1).toString(16).toUpperCase().padStart(8, '0')}`
        }
      ]
      if (currentFileName) {
        items.unshift({ label: '文件', value: currentFileName })
      }
      for (const item of items) {
        statsRow.appendChild(
          createElement('div', { className: 'stat-item' }, [
            createElement('span', { className: 'stat-label', textContent: item.label }),
            createElement('span', { className: 'stat-value', textContent: item.value })
          ])
        )
      }
    }

    const updateMatchControls = () => {
      const count = searchResult.matches.length
      if (!count) {
        matchBadge.textContent = searchInput.value.trim() ? '无匹配' : '0 处匹配'
        prevMatchBtn.disabled = true
        nextMatchBtn.disabled = true
        return
      }
      const modeLabel = searchResult.mode === 'hex' ? 'Hex' : 'ASCII'
      matchBadge.textContent = `${activeMatchIdx + 1} / ${count} (${modeLabel})`
      prevMatchBtn.disabled = false
      nextMatchBtn.disabled = false
    }

    const renderHexView = () => {
      hexScrollBox.replaceChildren()
      const totalPages = getTotalPages()

      if (!currentBytes.length) {
        pagerInfo.textContent = '第 0 / 0 页（每页 4 KB）'
        prevPageBtn.disabled = true
        nextPageBtn.disabled = true
        hexScrollBox.appendChild(
          createElement('div', {
            className: 'hex-empty-hint',
            textContent: '拖入任意本地文件或点击「示例二进制」查看 Offset / Hex / ASCII 十六进制视图。'
          })
        )
        renderStats()
        return
      }

      currentPage = Math.max(0, Math.min(currentPage, totalPages - 1))
      const start = currentPage * PAGE_SIZE
      const end = Math.min(currentBytes.length, start + PAGE_SIZE)

      pagerInfo.textContent = `第 ${currentPage + 1} / ${totalPages} 页（每页 4 KB）`
      prevPageBtn.disabled = currentPage <= 0
      nextPageBtn.disabled = currentPage >= totalPages - 1
      renderStats()

      // Compute highlighted byte indices only within the visible 4 KB window
      const highlighted = new Set()
      const activeHighlighted = new Set()
      const patLen = searchResult.length
      if (patLen > 0 && searchResult.matches.length > 0) {
        const activeStart = activeMatchIdx >= 0 ? searchResult.matches[activeMatchIdx] : -1
        for (const matchOffset of searchResult.matches) {
          if (matchOffset + patLen <= start) continue
          if (matchOffset >= end) break
          const lo = Math.max(start, matchOffset)
          const hi = Math.min(end, matchOffset + patLen)
          for (let pos = lo; pos < hi; pos++) {
            if (matchOffset === activeStart) activeHighlighted.add(pos)
            else highlighted.add(pos)
          }
        }
      }

      const table = createElement('table', { className: 'hex-dump-table' })
      const colHeaders = Array.from({ length: bytesPerRow }, (_, i) => i.toString(16).toUpperCase().padStart(2, '0'))
      const hexHeaderText =
        bytesPerRow === 16
          ? `${colHeaders.slice(0, 8).join(' ')}  ${colHeaders.slice(8).join(' ')}`
          : colHeaders.join(' ')

      table.appendChild(
        createElement('thead', {}, [
          createElement('tr', {}, [
            createElement('th', { textContent: 'Offset' }),
            createElement('th', { textContent: hexHeaderText }),
            createElement('th', { textContent: 'ASCII' })
          ])
        ])
      )

      const tbody = createElement('tbody')
      for (let rowOffset = start; rowOffset < end; rowOffset += bytesPerRow) {
        const rowEnd = Math.min(end, rowOffset + bytesPerRow)
        const offsetTd = createElement('td', {
          className: 'hex-offset-cell',
          textContent: rowOffset.toString(16).toUpperCase().padStart(8, '0')
        })
        const hexTd = createElement('td', { className: 'hex-bytes-cell' })
        const asciiTd = createElement('td', { className: 'hex-ascii-cell' })

        for (let i = 0; i < bytesPerRow; i++) {
          if (bytesPerRow === 16 && i === 8) {
            hexTd.appendChild(createElement('span', { className: 'hex-byte-gap' }))
          }
          const pos = rowOffset + i
          if (pos < rowEnd) {
            const b = currentBytes[pos]
            const isActive = activeHighlighted.has(pos)
            const isMatch = highlighted.has(pos)

            const hexCls = [
              'hex-byte',
              b === 0 ? 'hex-byte-zero' : '',
              isActive ? 'hex-match-active' : isMatch ? 'hex-match' : ''
            ].filter(Boolean).join(' ')

            hexTd.appendChild(
              createElement('span', {
                className: hexCls,
                textContent: b.toString(16).toUpperCase().padStart(2, '0')
              })
            )
            if (i < bytesPerRow - 1) hexTd.appendChild(document.createTextNode(' '))

            const printable = b >= 0x20 && b <= 0x7e
            const asciiCls = [
              'hex-ascii-char',
              printable ? '' : 'hex-ascii-nonprint',
              isActive ? 'hex-match-active' : isMatch ? 'hex-match' : ''
            ].filter(Boolean).join(' ')
            asciiTd.appendChild(
              createElement('span', {
                className: asciiCls,
                textContent: printable ? String.fromCharCode(b) : '.'
              })
            )
          } else {
            hexTd.appendChild(createElement('span', { className: 'hex-byte', textContent: '  ' }))
            if (i < bytesPerRow - 1) hexTd.appendChild(document.createTextNode(' '))
            asciiTd.appendChild(createElement('span', { className: 'hex-ascii-char', textContent: ' ' }))
          }
        }

        tbody.appendChild(createElement('tr', {}, [offsetTd, hexTd, asciiTd]))
      }

      table.appendChild(tbody)
      hexScrollBox.appendChild(table)
    }

    const runSearch = ({ jumpToFirst = false } = {}) => {
      errorEl.textContent = ''
      const query = searchInput.value
      if (!query.trim() || !currentBytes.length) {
        searchResult = { mode: searchMode === 'hex' ? 'hex' : 'ascii', bytes: new Uint8Array(0), length: 0, matches: [] }
        activeMatchIdx = -1
        updateMatchControls()
        renderHexView()
        return
      }
      try {
        searchResult = searchHexPattern(currentBytes, query, { mode: searchMode })
        activeMatchIdx = searchResult.matches.length ? 0 : -1
        if (jumpToFirst && activeMatchIdx >= 0) {
          currentPage = Math.floor(searchResult.matches[0] / PAGE_SIZE)
        }
        updateMatchControls()
        renderHexView()
      } catch (err) {
        searchResult = { mode: searchMode, bytes: new Uint8Array(0), length: 0, matches: [] }
        activeMatchIdx = -1
        updateMatchControls()
        errorEl.textContent = err instanceof Error ? err.message : String(err)
      }
    }

    const jumpToMatch = delta => {
      const count = searchResult.matches.length
      if (!count) return
      activeMatchIdx = (activeMatchIdx + delta + count) % count
      const offset = searchResult.matches[activeMatchIdx]
      currentPage = Math.floor(offset / PAGE_SIZE)
      updateMatchControls()
      renderHexView()
    }

    const loadBytes = (bytes, name) => {
      currentBytes = toUint8Array(bytes)
      currentFileName = name
      currentPage = 0
      errorEl.textContent = ''
      runSearch({ jumpToFirst: true })
    }

    const handleFile = async file => {
      if (!file) return
      try {
        const buffer = await file.arrayBuffer()
        loadBytes(new Uint8Array(buffer), file.name)
        showToast(`已加载 ${file.name}`)
      } catch (err) {
        errorEl.textContent = `读取文件失败：${err instanceof Error ? err.message : String(err)}`
      }
    }

    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0]
      if (file) handleFile(file)
    })

    searchInput.addEventListener('input', () => runSearch({ jumpToFirst: true }))
    searchModeSelect.addEventListener('change', () => {
      searchMode = searchModeSelect.value
      runSearch({ jumpToFirst: true })
    })
    prevMatchBtn.addEventListener('click', () => jumpToMatch(-1))
    nextMatchBtn.addEventListener('click', () => jumpToMatch(1))
    prevPageBtn.addEventListener('click', () => {
      if (currentPage > 0) {
        currentPage -= 1
        renderHexView()
      }
    })
    nextPageBtn.addEventListener('click', () => {
      if (currentPage < getTotalPages() - 1) {
        currentPage += 1
        renderHexView()
      }
    })
    jumpBtn.addEventListener('click', () => {
      errorEl.textContent = ''
      const raw = offsetJumpInput.value.trim()
      if (!raw || !currentBytes.length) return
      const parsed = /^0x/i.test(raw) ? parseInt(raw, 16) : parseInt(raw, 10)
      if (!Number.isFinite(parsed) || parsed < 0 || parsed >= currentBytes.length) {
        errorEl.textContent = `偏移量超出范围 (0 ~ ${currentBytes.length - 1})`
        return
      }
      currentPage = Math.floor(parsed / PAGE_SIZE)
      renderHexView()
    })

    const dropLabel = createDropLabel(fileInput, {
      title: '选择或拖入任意本地文件',
      hint: '支持 PNG/PDF/ZIP/WASM/ELF/SQLite/音视频等任意二进制文件，自动识别魔数签名',
      onFile: handleFile
    })

    const sampleBtn = createElement('button', {
      className: 'btn btn-primary',
      type: 'button',
      textContent: '示例二进制',
      onClick: () => {
        loadBytes(buildSamplePngBinary(), 'sample-header.png')
      }
    })

    const clearBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '清空',
      onClick: () => {
        currentBytes = new Uint8Array(0)
        currentFileName = ''
        currentPage = 0
        searchInput.value = ''
        offsetJumpInput.value = ''
        fileInput.value = ''
        errorEl.textContent = ''
        searchResult = { mode: 'ascii', bytes: new Uint8Array(0), length: 0, matches: [] }
        activeMatchIdx = -1
        updateMatchControls()
        renderHexView()
      }
    })

    const copyHexBtn = createCopyButton(() =>
      formatHexDump(currentBytes, {
        offset: currentPage * PAGE_SIZE,
        length: PAGE_SIZE,
        bytesPerRow
      })
    )

    const uploadBody = createElement('div', { className: 'tool-stack' }, [
      dropLabel,
      createElement('div', { className: 'btn-group' }, [sampleBtn, clearBtn]),
      errorEl
    ])

    const viewerBody = createElement('div', { className: 'tool-stack' }, [
      createElement('div', { className: 'hex-toolbar' }, [
        searchInput,
        searchModeSelect,
        matchBadge,
        prevMatchBtn,
        nextMatchBtn,
        colsGroup
      ]),
      createElement('div', { className: 'hex-pager' }, [
        createElement('div', { className: 'btn-group' }, [prevPageBtn, nextPageBtn]),
        pagerInfo,
        createElement('div', { className: 'btn-group' }, [offsetJumpInput, jumpBtn])
      ]),
      hexScrollBox
    ])

    container.append(
      createElement('div', {
        className: 'privacy-notice',
        textContent: '文件仅在当前浏览器内存中读取和分析，不会上传到服务器；大文件按 4 KB 窗口分页渲染。'
      }),
      createSection('选择二进制文件', uploadBody),
      statsRow,
      createSection('Hex / ASCII 视图', viewerBody, [copyHexBtn])
    )

    renderHexView()
  }
}
