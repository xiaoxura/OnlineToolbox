import '../../styles/tools/code-snapshot.css'
import { createElement, createSection, createSegmentedGroup, showToast } from '../../utils/dom.js'
import { downloadBlob } from '../../utils/download.js'

const DARK_TOKENS = {
  plain: '#e2e8f0',
  comment: '#64748b',
  string: '#86efac',
  number: '#f9a8d4',
  keyword: '#c084fc',
  type: '#67e8f9',
  func: '#60a5fa',
  property: '#93c5fd',
  tag: '#f87171',
  operator: '#fbbf24',
  punctuation: '#94a3b8'
}

const LIGHT_TOKENS = {
  plain: '#1e293b',
  comment: '#94a3b8',
  string: '#15803d',
  number: '#be185d',
  keyword: '#7c3aed',
  type: '#0e7490',
  func: '#2563eb',
  property: '#0369a1',
  tag: '#dc2626',
  operator: '#b45309',
  punctuation: '#64748b'
}

export const SNAPSHOT_THEMES = [
  {
    id: 'aurora',
    name: '极光紫蓝',
    mode: 'dark',
    gradient: ['#6366f1', '#8b5cf6', '#ec4899'],
    cardBg: '#0f172a',
    headerBg: '#162036',
    borderColor: 'rgba(255, 255, 255, 0.12)',
    titleColor: '#94a3b8',
    lineNumberColor: '#475569',
    tokens: DARK_TOKENS
  },
  {
    id: 'sunset',
    name: '日落珊瑚',
    mode: 'dark',
    gradient: ['#f97316', '#f43f5e', '#a855f7'],
    cardBg: '#18141f',
    headerBg: '#221c2c',
    borderColor: 'rgba(255, 255, 255, 0.14)',
    titleColor: '#a1a1aa',
    lineNumberColor: '#52525b',
    tokens: DARK_TOKENS
  },
  {
    id: 'ocean',
    name: '深海青碧',
    mode: 'dark',
    gradient: ['#0ea5e9', '#06b6d4', '#14b8a6'],
    cardBg: '#0b1929',
    headerBg: '#102338',
    borderColor: 'rgba(255, 255, 255, 0.12)',
    titleColor: '#7dd3fc',
    lineNumberColor: '#3b5b7a',
    tokens: DARK_TOKENS
  },
  {
    id: 'minimal-light',
    name: '极简浅灰',
    mode: 'light',
    gradient: ['#e2e8f0', '#cbd5e1', '#dbeafe'],
    cardBg: '#ffffff',
    headerBg: '#f8fafc',
    borderColor: 'rgba(15, 23, 42, 0.1)',
    titleColor: '#64748b',
    lineNumberColor: '#94a3b8',
    tokens: LIGHT_TOKENS
  },
  {
    id: 'mint-light',
    name: '翠影薄荷',
    mode: 'light',
    gradient: ['#a7f3d0', '#6ee7b7', '#bae6fd'],
    cardBg: '#fcfdfd',
    headerBg: '#f1f7f6',
    borderColor: 'rgba(15, 23, 42, 0.09)',
    titleColor: '#475569',
    lineNumberColor: '#94a3b8',
    tokens: LIGHT_TOKENS
  }
]

const CARD_PALETTES = {
  dark: {
    cardBg: '#0f172a',
    headerBg: '#162036',
    borderColor: 'rgba(255, 255, 255, 0.12)',
    titleColor: '#94a3b8',
    lineNumberColor: '#475569',
    tokens: DARK_TOKENS
  },
  light: {
    cardBg: '#ffffff',
    headerBg: '#f8fafc',
    borderColor: 'rgba(15, 23, 42, 0.1)',
    titleColor: '#64748b',
    lineNumberColor: '#94a3b8',
    tokens: LIGHT_TOKENS
  }
}

const SAMPLE_SNIPPET = `// 快速生成精美代码截图 · 支持离线高清 PNG 导出
export async function debounceTask(fn, delayMs = 200) {
  let timerId = null
  return (...args) => {
    clearTimeout(timerId)
    timerId = setTimeout(() => fn(...args), delayMs)
  }
}

const config = {
  theme: 'aurora',
  retinaScale: 2,
  showLineNumbers: true
}`

const LANG_ALIASES = {
  js: 'javascript',
  ts: 'javascript',
  typescript: 'javascript',
  javascript: 'javascript',
  py: 'python',
  python: 'python',
  go: 'go',
  golang: 'go',
  rs: 'rust',
  rust: 'rust',
  sql: 'sql',
  json: 'json',
  css: 'css',
  html: 'html'
}

const KEYWORDS = {
  javascript: new Set([
    'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger',
    'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false', 'finally',
    'for', 'from', 'function', 'if', 'implements', 'import', 'in', 'instanceof', 'interface',
    'let', 'new', 'null', 'of', 'private', 'protected', 'public', 'readonly', 'return',
    'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'type', 'typeof',
    'undefined', 'var', 'void', 'while', 'yield'
  ]),
  python: new Set([
    'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del',
    'elif', 'else', 'except', 'False', 'finally', 'for', 'from', 'global', 'if', 'import',
    'in', 'is', 'lambda', 'None', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return',
    'True', 'try', 'while', 'with', 'yield'
  ]),
  go: new Set([
    'break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else', 'fallthrough',
    'false', 'for', 'func', 'go', 'goto', 'if', 'import', 'interface', 'iota', 'map', 'nil',
    'package', 'range', 'return', 'select', 'struct', 'switch', 'true', 'type', 'var'
  ]),
  rust: new Set([
    'as', 'async', 'await', 'break', 'const', 'continue', 'crate', 'dyn', 'else', 'enum',
    'extern', 'false', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop', 'match', 'mod',
    'move', 'mut', 'pub', 'ref', 'return', 'self', 'Self', 'static', 'struct', 'super',
    'trait', 'true', 'type', 'unsafe', 'use', 'where', 'while'
  ]),
  sql: new Set([
    'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE',
    'CREATE', 'TABLE', 'ALTER', 'DROP', 'INDEX', 'VIEW', 'JOIN', 'INNER', 'LEFT', 'RIGHT',
    'OUTER', 'ON', 'AS', 'AND', 'OR', 'NOT', 'IN', 'IS', 'NULL', 'ORDER', 'BY', 'GROUP',
    'HAVING', 'LIMIT', 'OFFSET', 'DISTINCT', 'UNION', 'ALL', 'CASE', 'WHEN', 'THEN', 'ELSE',
    'END', 'ASC', 'DESC', 'PRIMARY', 'KEY', 'FOREIGN', 'REFERENCES', 'DEFAULT', 'TRUE', 'FALSE'
  ])
}

const TYPES = {
  javascript: new Set(['Array', 'Boolean', 'Date', 'Error', 'Map', 'Number', 'Object', 'Promise', 'RegExp', 'Set', 'String', 'Symbol', 'BigInt', 'Uint8Array']),
  python: new Set(['int', 'float', 'str', 'bool', 'list', 'dict', 'set', 'tuple', 'bytes', 'object', 'Exception']),
  go: new Set(['bool', 'byte', 'error', 'float32', 'float64', 'int', 'int8', 'int16', 'int32', 'int64', 'rune', 'string', 'uint', 'uint8', 'uint16', 'uint32', 'uint64', 'any']),
  rust: new Set(['bool', 'char', 'f32', 'f64', 'i8', 'i16', 'i32', 'i64', 'i128', 'isize', 'u8', 'u16', 'u32', 'u64', 'u128', 'usize', 'str', 'String', 'Vec', 'Option', 'Result', 'Box']),
  sql: new Set(['INT', 'INTEGER', 'BIGINT', 'SMALLINT', 'VARCHAR', 'CHAR', 'TEXT', 'BOOLEAN', 'DATE', 'TIMESTAMP', 'NUMERIC', 'DECIMAL', 'FLOAT', 'JSON', 'JSONB'])
}

function normalizeLang(lang) {
  return LANG_ALIASES[String(lang ?? 'javascript').toLowerCase()] || 'javascript'
}

function tokenizeJsonLine(line) {
  const tokens = []
  const re = /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b|([{}\[\]:,])|(\s+)|(.)/g
  let match
  while ((match = re.exec(line)) !== null) {
    if (match[1] !== undefined) {
      if (match[2] !== undefined) {
        tokens.push({ type: 'property', text: match[1] })
        tokens.push({ type: 'punctuation', text: match[2] })
      } else {
        tokens.push({ type: 'string', text: match[1] })
      }
    } else if (match[3] !== undefined) {
      tokens.push({ type: 'number', text: match[3] })
    } else if (match[4] !== undefined) {
      tokens.push({ type: 'keyword', text: match[4] })
    } else if (match[5] !== undefined) {
      tokens.push({ type: 'punctuation', text: match[5] })
    } else if (match[6] !== undefined) {
      tokens.push({ type: 'plain', text: match[6] })
    } else {
      tokens.push({ type: 'plain', text: match[7] })
    }
  }
  return tokens
}

function tokenizeCssLine(line) {
  const tokens = []
  const re = /(\/\*.*?(?:\*\/|$))|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(#[0-9a-fA-F]{3,8}\b)|(\b\d+(?:\.\d+)?(?:px|rem|em|vh|vw|%|s|ms|deg)?\b)|(@[a-zA-Z-]+)|([a-zA-Z-]+)(?=\s*:)|([.#][a-zA-Z_-][a-zA-Z0-9_-]*)|([:{};(),])|(\s+)|([^\s:{};(),]+)/g
  let match
  while ((match = re.exec(line)) !== null) {
    if (match[1]) tokens.push({ type: 'comment', text: match[1] })
    else if (match[2]) tokens.push({ type: 'string', text: match[2] })
    else if (match[3] || match[4]) tokens.push({ type: 'number', text: match[0] })
    else if (match[5]) tokens.push({ type: 'keyword', text: match[5] })
    else if (match[6]) tokens.push({ type: 'property', text: match[6] })
    else if (match[7]) tokens.push({ type: 'tag', text: match[7] })
    else if (match[8]) tokens.push({ type: 'punctuation', text: match[8] })
    else tokens.push({ type: 'plain', text: match[0] })
  }
  return tokens
}

function tokenizeHtmlLine(line) {
  const tokens = []
  const re = /(<!--.*?-->|<!--.*$)|(<\/?[a-zA-Z][a-zA-Z0-9:-]*)|(\/?>)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?=\s*=)|(=)|([^<>="']+)/g
  let match
  while ((match = re.exec(line)) !== null) {
    if (match[1]) tokens.push({ type: 'comment', text: match[1] })
    else if (match[2]) tokens.push({ type: 'tag', text: match[2] })
    else if (match[3]) tokens.push({ type: 'punctuation', text: match[3] })
    else if (match[4]) tokens.push({ type: 'string', text: match[4] })
    else if (match[5]) tokens.push({ type: 'property', text: match[5] })
    else if (match[6]) tokens.push({ type: 'operator', text: match[6] })
    else tokens.push({ type: 'plain', text: match[0] })
  }
  return tokens
}

export function tokenizeCodeLine(line, lang = 'javascript') {
  const str = String(line ?? '')
  if (!str) return []

  const normalized = normalizeLang(lang)
  if (normalized === 'json') return tokenizeJsonLine(str)
  if (normalized === 'css') return tokenizeCssLine(str)
  if (normalized === 'html') return tokenizeHtmlLine(str)

  const kwSet = KEYWORDS[normalized] || KEYWORDS.javascript
  const typeSet = TYPES[normalized] || TYPES.javascript
  const isSql = normalized === 'sql'
  const commentPattern =
    normalized === 'python'
      ? '#.*$'
      : normalized === 'sql'
        ? '--.*$|\\/\\*.*?(?:\\*\\/|$)'
        : '\\/\\/.*$|\\/\\*.*?(?:\\*\\/|$)'

  const re = new RegExp(
    `(${commentPattern})|` +
      `("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|\`(?:\\\\.|[^\`\\\\])*\`)|` +
      `(\\b0[xXbBoO][0-9a-fA-F_]+n?\\b|\\b\\d+(?:_\\d+)*(?:\\.\\d+)?(?:[eE][+-]?\\d+)?n?\\b)|` +
      `([A-Za-z_$][A-Za-z0-9_$]*)|` +
      `([+\\-*/%=<>!&|^~?:]+)|` +
      `([(){}\\[\\],.;])|` +
      `(\\s+)|(.)`,
    'g'
  )

  const tokens = []
  let match
  while ((match = re.exec(str)) !== null) {
    const text = match[0]
    if (match[1] !== undefined) {
      tokens.push({ type: 'comment', text })
    } else if (match[2] !== undefined) {
      tokens.push({ type: 'string', text })
    } else if (match[3] !== undefined) {
      tokens.push({ type: 'number', text })
    } else if (match[4] !== undefined) {
      const lookup = isSql ? text.toUpperCase() : text
      const nextChar = str[re.lastIndex]
      if (kwSet.has(lookup)) {
        tokens.push({ type: 'keyword', text })
      } else if (typeSet.has(lookup)) {
        tokens.push({ type: 'type', text })
      } else if (nextChar === '(') {
        tokens.push({ type: 'func', text })
      } else {
        tokens.push({ type: 'plain', text })
      }
    } else if (match[5] !== undefined) {
      tokens.push({ type: 'operator', text })
    } else if (match[6] !== undefined) {
      tokens.push({ type: 'punctuation', text })
    } else {
      tokens.push({ type: 'plain', text })
    }
  }
  return tokens
}

function estimateLineVisualChars(line) {
  let count = 0
  for (const ch of String(line ?? '')) {
    const code = ch.codePointAt(0) || 0
    // Treat CJK / fullwidth characters as ~2 monospace columns
    count += code > 0x2e7f ? 2 : 1
  }
  return count
}

export function measureSnapshotCanvas(lines, options = {}) {
  const safeLines = Array.isArray(lines) && lines.length ? lines : ['']
  const padding = Math.max(8, Math.min(160, Number(options.padding ?? 48) || 48))
  const fontSize = Math.max(10, Math.min(32, Number(options.fontSize ?? 14) || 14))
  const lineHeightRatio = Number(options.lineHeightRatio ?? 1.65) || 1.65
  const showLineNumbers = options.showLineNumbers !== false
  const showWindowControls = options.showWindowControls !== false
  const windowTitle = String(options.windowTitle ?? '').trim()
  const scale = Math.max(1, Math.min(3, Number(options.scale ?? 2) || 2))

  const lineHeight = Math.round(fontSize * lineHeightRatio)
  const charWidth = fontSize * 0.62
  const digits = String(safeLines.length).length
  const gutterWidth = showLineNumbers ? Math.max(30, Math.ceil((digits + 2) * charWidth)) : 0

  const maxVisualChars = safeLines.reduce((max, line) => Math.max(max, estimateLineVisualChars(line)), 24)
  const codePadX = 24
  const codePadY = 20
  const headerHeight = showWindowControls || windowTitle ? 42 : 0

  const contentWidth = Math.ceil(maxVisualChars * charWidth)
  const contentHeight = safeLines.length * lineHeight
  const cardWidth = Math.max(360, gutterWidth + contentWidth + codePadX * 2)
  const cardHeight = headerHeight + contentHeight + codePadY * 2

  const width = cardWidth + padding * 2
  const height = cardHeight + padding * 2

  return {
    width,
    height,
    padding,
    fontSize,
    lineHeight,
    charWidth,
    scale,
    cardX: padding,
    cardY: padding,
    cardWidth,
    cardHeight,
    headerHeight,
    gutterWidth,
    codeX: padding + codePadX + gutterWidth,
    codeY: padding + headerHeight + codePadY,
    codePadX,
    codePadY,
    contentWidth,
    contentHeight
  }
}

function drawRoundedRectPath(ctx, x, y, w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2)
  ctx.beginPath()
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r)
  } else if (typeof ctx.quadraticCurveTo === 'function') {
    ctx.moveTo(x + r, y)
    ctx.lineTo(x + w - r, y)
    ctx.quadraticCurveTo(x + w, y, x + w, y + r)
    ctx.lineTo(x + w, y + h - r)
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
    ctx.lineTo(x + r, y + h)
    ctx.quadraticCurveTo(x, y + h, x, y + h - r)
    ctx.lineTo(x, y + r)
    ctx.quadraticCurveTo(x, y, x + r, y)
  } else {
    ctx.moveTo(x, y)
    ctx.lineTo(x + w, y)
    ctx.lineTo(x + w, y + h)
    ctx.lineTo(x, y + h)
  }
  ctx.closePath()
}

function renderSnapshotToCanvas(canvas, code, state) {
  const lines = String(code ?? '').replace(/\r\n?/g, '\n').split('\n')
  const theme = SNAPSHOT_THEMES.find(t => t.id === state.themeId) || SNAPSHOT_THEMES[0]
  const palette = state.cardMode === theme.mode ? theme : CARD_PALETTES[state.cardMode] || CARD_PALETTES.dark

  const metrics = measureSnapshotCanvas(lines, {
    padding: state.padding,
    fontSize: state.fontSize,
    showLineNumbers: state.showLineNumbers,
    showWindowControls: state.showWindowControls,
    windowTitle: state.windowTitle,
    scale: 2
  })

  canvas.width = Math.round(metrics.width * metrics.scale)
  canvas.height = Math.round(metrics.height * metrics.scale)
  canvas.style.width = `${metrics.width}px`
  canvas.style.height = `${metrics.height}px`

  const ctx = canvas.getContext('2d')
  if (!ctx) return metrics

  ctx.save()
  ctx.scale(metrics.scale, metrics.scale)

  // Gradient backdrop
  const grad =
    typeof ctx.createLinearGradient === 'function'
      ? ctx.createLinearGradient(0, 0, metrics.width, metrics.height)
      : null
  if (grad && typeof grad.addColorStop === 'function') {
    const stops = theme.gradient
    stops.forEach((color, idx) => {
      grad.addColorStop(stops.length === 1 ? 0 : idx / (stops.length - 1), color)
    })
    ctx.fillStyle = grad
  } else {
    ctx.fillStyle = theme.gradient[0]
  }
  ctx.fillRect(0, 0, metrics.width, metrics.height)

  // Window card with soft shadow
  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.34)'
  ctx.shadowBlur = 32
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = 16
  drawRoundedRectPath(ctx, metrics.cardX, metrics.cardY, metrics.cardWidth, metrics.cardHeight, 12)
  ctx.fillStyle = palette.cardBg
  ctx.fill()
  ctx.restore()

  // Card header bar
  if (metrics.headerHeight > 0) {
    ctx.save()
    drawRoundedRectPath(ctx, metrics.cardX, metrics.cardY, metrics.cardWidth, metrics.cardHeight, 12)
    if (typeof ctx.clip === 'function') ctx.clip()
    ctx.fillStyle = palette.headerBg
    ctx.fillRect(metrics.cardX, metrics.cardY, metrics.cardWidth, metrics.headerHeight)
    ctx.restore()

    // Traffic lights
    if (state.showWindowControls) {
      const lights = ['#ff5f56', '#ffbd2e', '#27c93f']
      const cy = metrics.cardY + metrics.headerHeight / 2
      lights.forEach((color, idx) => {
        ctx.beginPath()
        ctx.arc(metrics.cardX + 20 + idx * 20, cy, 6, 0, Math.PI * 2)
        ctx.fillStyle = color
        ctx.fill()
      })
    }

    // Centered window title
    if (state.windowTitle.trim()) {
      ctx.font = `500 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
      ctx.fillStyle = palette.titleColor
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(
        state.windowTitle.trim(),
        metrics.cardX + metrics.cardWidth / 2,
        metrics.cardY + metrics.headerHeight / 2
      )
    }
  }

  // Card border
  drawRoundedRectPath(ctx, metrics.cardX, metrics.cardY, metrics.cardWidth, metrics.cardHeight, 12)
  ctx.strokeStyle = palette.borderColor
  ctx.lineWidth = 1
  ctx.stroke()

  // Render syntax-highlighted code lines
  const monoFont = `${metrics.fontSize}px "SF Mono", "Fira Code", Consolas, monospace`
  ctx.font = monoFont
  ctx.textBaseline = 'top'

  lines.forEach((line, idx) => {
    const y = metrics.codeY + idx * metrics.lineHeight

    if (state.showLineNumbers) {
      ctx.fillStyle = palette.lineNumberColor
      ctx.textAlign = 'right'
      ctx.fillText(String(idx + 1), metrics.codeX - 14, y)
    }

    ctx.textAlign = 'left'
    let cursorX = metrics.codeX
    const tokens = tokenizeCodeLine(line, state.lang)
    for (const token of tokens) {
      ctx.fillStyle = palette.tokens[token.type] || palette.tokens.plain
      ctx.fillText(token.text, cursorX, y)
      const measured = ctx.measureText(token.text)?.width || 0
      cursorX += measured > 0 ? measured : estimateLineVisualChars(token.text) * metrics.charWidth
    }
  })

  ctx.restore()
  return metrics
}

function dataUrlToBlob(dataUrl) {
  const parts = String(dataUrl).split(',')
  const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'image/png'
  const binary = atob(parts[1] || '')
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

export default {
  render(container) {
    container.classList.add('tool-wide')

    const state = {
      lang: 'javascript',
      themeId: SNAPSHOT_THEMES[0].id,
      cardMode: SNAPSHOT_THEMES[0].mode,
      windowTitle: 'debounce.js',
      padding: 48,
      fontSize: 14,
      showLineNumbers: true,
      showWindowControls: true
    }

    const codeTextarea = createElement('textarea', {
      className: 'textarea large',
      placeholder: '在此粘贴或输入代码，右侧实时渲染高清代码截图...',
      'aria-label': '源代码输入'
    })

    const sampleBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '示例数据',
      onClick: () => {
        codeTextarea.value = SAMPLE_SNIPPET
        state.lang = 'javascript'
        langSelect.value = 'javascript'
        state.windowTitle = 'debounce.js'
        titleInput.value = 'debounce.js'
        redraw()
      }
    })

    const clearBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '清空',
      onClick: () => {
        codeTextarea.value = ''
        redraw()
        codeTextarea.focus()
      }
    })

    const codeSection = createSection('代码内容', codeTextarea, [sampleBtn, clearBtn])

    const titleInput = createElement('input', {
      className: 'input',
      type: 'text',
      value: state.windowTitle,
      placeholder: '例如 app.ts',
      'aria-label': '窗口标题'
    })

    const langSelect = createElement(
      'select',
      {
        className: 'select',
        'aria-label': '代码语言'
      },
      [
        createElement('option', { value: 'javascript', textContent: 'JavaScript / TypeScript' }),
        createElement('option', { value: 'python', textContent: 'Python' }),
        createElement('option', { value: 'go', textContent: 'Go' }),
        createElement('option', { value: 'rust', textContent: 'Rust' }),
        createElement('option', { value: 'sql', textContent: 'SQL' }),
        createElement('option', { value: 'json', textContent: 'JSON' }),
        createElement('option', { value: 'css', textContent: 'CSS' }),
        createElement('option', { value: 'html', textContent: 'HTML' })
      ]
    )

    const cardModeGroup = createSegmentedGroup(
      [
        { value: 'dark', label: '深色卡片' },
        { value: 'light', label: '浅色卡片' }
      ],
      val => {
        state.cardMode = val
        redraw()
      },
      { label: '代码卡片明暗主题' }
    )

    const themeButtons = SNAPSHOT_THEMES.map(theme => {
      const swatch = createElement('span', {
        className: 'code-snap-swatch',
        style: {
          background: `linear-gradient(135deg, ${theme.gradient.join(', ')})`
        }
      })
      const btn = createElement(
        'button',
        {
          className: `code-snap-theme-btn${theme.id === state.themeId ? ' active' : ''}`,
          type: 'button',
          'data-theme-id': theme.id,
          'aria-pressed': String(theme.id === state.themeId),
          onClick: () => {
            state.themeId = theme.id
            state.cardMode = theme.mode
            cardModeGroup.setValue(theme.mode)
            themeButtons.forEach(b => {
              const active = b.getAttribute('data-theme-id') === theme.id
              b.classList.toggle('active', active)
              b.setAttribute('aria-pressed', String(active))
            })
            redraw()
          }
        },
        [swatch, createElement('span', { textContent: theme.name })]
      )
      return btn
    })

    const paddingValEl = createElement('span', { className: 'code-snap-range-val', textContent: `${state.padding}px` })
    const paddingRange = createElement('input', {
      className: 'input',
      type: 'range',
      min: '16',
      max: '96',
      step: '4',
      value: String(state.padding),
      'aria-label': '画布外边距'
    })

    const fontSizeValEl = createElement('span', { className: 'code-snap-range-val', textContent: `${state.fontSize}px` })
    const fontSizeRange = createElement('input', {
      className: 'input',
      type: 'range',
      min: '12',
      max: '24',
      step: '1',
      value: String(state.fontSize),
      'aria-label': '代码字号'
    })

    const lineNumCheckbox = createElement('input', {
      type: 'checkbox',
      checked: state.showLineNumbers
    })
    const trafficLightsCheckbox = createElement('input', {
      type: 'checkbox',
      checked: state.showWindowControls
    })

    const checksRow = createElement('div', { className: 'code-snap-checks' }, [
      createElement('label', { className: 'checkbox-label' }, [lineNumCheckbox, '显示行号']),
      createElement('label', { className: 'checkbox-label' }, [trafficLightsCheckbox, '显示 macOS 窗口按钮'])
    ])

    const controlsBody = createElement('div', { className: 'tool-stack' }, [
      createElement('div', { className: 'code-snap-controls-grid' }, [
        createElement('div', { className: 'form-group' }, [
          createElement('label', { className: 'label', textContent: '窗口标题' }),
          titleInput
        ]),
        createElement('div', { className: 'form-group' }, [
          createElement('label', { className: 'label', textContent: '语法高亮语言' }),
          langSelect
        ])
      ]),
      createElement('div', { className: 'form-group' }, [
        createElement('span', { className: 'label', textContent: '渐变背景预设' }),
        createElement('div', { className: 'code-snap-theme-list' }, themeButtons)
      ]),
      createElement('div', { className: 'form-group' }, [
        createElement('span', { className: 'label', textContent: '卡片主题' }),
        cardModeGroup
      ]),
      createElement('div', { className: 'code-snap-controls-grid' }, [
        createElement('div', { className: 'form-group' }, [
          createElement('div', { className: 'code-snap-range-head' }, [
            createElement('label', { className: 'label', textContent: '外边距 (Padding)' }),
            paddingValEl
          ]),
          paddingRange
        ]),
        createElement('div', { className: 'form-group' }, [
          createElement('div', { className: 'code-snap-range-head' }, [
            createElement('label', { className: 'label', textContent: '字体大小' }),
            fontSizeValEl
          ]),
          fontSizeRange
        ])
      ]),
      checksRow
    ])

    const styleSection = createSection('外观与样式设置', controlsBody)

    const canvas = createElement('canvas', {
      className: 'code-snap-canvas',
      'aria-label': '代码截图实时预览画布'
    })

    const sizeBadge = createElement('span', { className: 'code-text' })

    const downloadBtn = createElement('button', {
      className: 'btn btn-primary btn-sm',
      type: 'button',
      textContent: '下载 PNG',
      onClick: exportPng
    })

    const previewBody = createElement('div', { className: 'tool-stack' }, [
      createElement('div', { className: 'code-snap-preview-stage' }, [canvas]),
      createElement('div', { className: 'code-snap-preview-meta' }, [
        createElement('span', { textContent: '2x HiDPI 视网膜清晰度 · 本地 Canvas 渲染' }),
        sizeBadge
      ])
    ])

    const previewSection = createSection('实时预览', previewBody, [downloadBtn])

    function redraw() {
      const code = codeTextarea.value || '// 点击左侧「示例数据」或直接输入代码...'
      const metrics = renderSnapshotToCanvas(canvas, code, state)
      sizeBadge.textContent = `${Math.round(metrics.width * metrics.scale)} × ${Math.round(metrics.height * metrics.scale)} px`
    }

    function exportPng() {
      const safeTitle = (state.windowTitle.trim() || 'code-snapshot').replace(/[^a-zA-Z0-9._-]+/g, '-')
      const filename = safeTitle.endsWith('.png') ? safeTitle : `${safeTitle}.png`

      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob(blob => {
          if (!blob) {
            showToast('导出 PNG 失败，请重试')
            return
          }
          downloadBlob(filename, blob)
        }, 'image/png')
      } else {
        const dataUrl = canvas.toDataURL('image/png')
        downloadBlob(filename, dataUrlToBlob(dataUrl))
      }
    }

    codeTextarea.addEventListener('input', redraw)
    titleInput.addEventListener('input', () => {
      state.windowTitle = titleInput.value
      redraw()
    })
    langSelect.addEventListener('change', () => {
      state.lang = langSelect.value
      redraw()
    })
    paddingRange.addEventListener('input', () => {
      state.padding = Number(paddingRange.value) || 48
      paddingValEl.textContent = `${state.padding}px`
      redraw()
    })
    fontSizeRange.addEventListener('input', () => {
      state.fontSize = Number(fontSizeRange.value) || 14
      fontSizeValEl.textContent = `${state.fontSize}px`
      redraw()
    })
    lineNumCheckbox.addEventListener('change', () => {
      state.showLineNumbers = lineNumCheckbox.checked
      redraw()
    })
    trafficLightsCheckbox.addEventListener('change', () => {
      state.showWindowControls = trafficLightsCheckbox.checked
      redraw()
    })

    const leftCol = createElement('div', { className: 'code-snap-left' }, [codeSection, styleSection])
    const rightCol = createElement('div', { className: 'code-snap-right' }, [previewSection])
    const layout = createElement('div', { className: 'code-snap-layout' }, [leftCol, rightCol])

    container.appendChild(layout)
    codeTextarea.value = SAMPLE_SNIPPET
    redraw()
  }
}
