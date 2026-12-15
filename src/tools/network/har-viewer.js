import '../../styles/tools/drop-area.css'
import '../../styles/tools/har-viewer.css'
import {
  createCopyButton,
  createDropLabel,
  createElement,
  createSection,
  createSegmentedGroup,
  createTableScroll,
  showToast
} from '../../utils/dom.js'
import { downloadText } from '../../utils/download.js'

const SENSITIVE_HEADER_NAMES = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'api-key',
  'x-auth-token',
  'x-access-token',
  'x-csrf-token',
  'x-xsrf-token',
  'token'
])

const SENSITIVE_QUERY_NAMES = new Set([
  'token',
  'access_token',
  'api_key',
  'apikey',
  'secret',
  'password',
  'auth'
])

function isSensitiveHeader(name) {
  const lower = String(name ?? '').trim().toLowerCase()
  if (!lower) return false
  if (SENSITIVE_HEADER_NAMES.has(lower)) return true
  return lower.includes('token') || lower.includes('api-key') || lower.includes('secret')
}

function normalizeTimingValue(value) {
  const num = Number(value)
  return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : 0
}

function normalizeHeaders(headers) {
  if (!Array.isArray(headers)) return []
  return headers
    .filter(item => item && typeof item === 'object' && item.name != null)
    .map(item => ({
      name: String(item.name),
      value: item.value == null ? '' : String(item.value)
    }))
}

function parseUrlParts(rawUrl) {
  try {
    const parsed = new URL(rawUrl)
    return {
      host: parsed.host || '',
      path: `${parsed.pathname || '/'}${parsed.search || ''}`
    }
  } catch {
    return { host: '', path: String(rawUrl || '') }
  }
}

function extractEntrySize(response) {
  if (!response || typeof response !== 'object') return 0
  const bodySize = Number(response.bodySize)
  const contentSize = Number(response.content?.size)
  const transferSize = Number(response._transferSize)
  if (Number.isFinite(transferSize) && transferSize > 0) return transferSize
  if (Number.isFinite(bodySize) && bodySize > 0) return bodySize
  if (Number.isFinite(contentSize) && contentSize > 0) return contentSize
  if (typeof response.content?.text === 'string') return response.content.text.length
  return 0
}

export function parseHar(jsonText) {
  let harObject
  if (typeof jsonText === 'string') {
    const trimmed = jsonText.trim()
    if (!trimmed) throw new Error('HAR 内容不能为空')
    try {
      harObject = JSON.parse(trimmed)
    } catch {
      throw new Error('无法解析 HAR JSON 文件，请确认格式有效')
    }
  } else if (jsonText && typeof jsonText === 'object') {
    harObject = jsonText
  } else {
    throw new Error('请提供有效的 HAR 文本或对象')
  }

  if (!harObject || typeof harObject !== 'object' || !harObject.log || typeof harObject.log !== 'object') {
    throw new Error('无效的 HAR 1.2 文件：缺少 log 字段')
  }
  if (!Array.isArray(harObject.log.entries)) {
    throw new Error('无效的 HAR 1.2 文件：缺少 log.entries 数组')
  }

  const rawEntries = harObject.log.entries
  const startTimestamps = rawEntries
    .map(entry => Date.parse(entry?.startedDateTime || ''))
    .filter(ts => Number.isFinite(ts))
  const earliestTs = startTimestamps.length ? Math.min(...startTimestamps) : null

  return rawEntries.map((entry, index) => {
    const req = entry?.request && typeof entry.request === 'object' ? entry.request : {}
    const res = entry?.response && typeof entry.response === 'object' ? entry.response : {}
    const rawTimings = entry?.timings && typeof entry.timings === 'object' ? entry.timings : {}

    const url = String(req.url || '')
    const { host, path } = parseUrlParts(url)
    const timings = {
      blocked: normalizeTimingValue(rawTimings.blocked),
      dns: normalizeTimingValue(rawTimings.dns),
      connect: normalizeTimingValue(rawTimings.connect),
      ssl: normalizeTimingValue(rawTimings.ssl),
      send: normalizeTimingValue(rawTimings.send),
      wait: normalizeTimingValue(rawTimings.wait),
      receive: normalizeTimingValue(rawTimings.receive)
    }

    const timingSum =
      timings.blocked + timings.dns + timings.connect + timings.send + timings.wait + timings.receive
    const rawTime = Number(entry?.time)
    const time = Number.isFinite(rawTime) && rawTime >= 0
      ? Math.round(rawTime * 100) / 100
      : Math.round(timingSum * 100) / 100

    const startedDateTime = String(entry?.startedDateTime || '')
    const parsedTs = Date.parse(startedDateTime)
    const startOffsetMs =
      earliestTs !== null && Number.isFinite(parsedTs) ? Math.max(0, parsedTs - earliestTs) : 0

    const postData = req.postData && typeof req.postData === 'object'
      ? {
          mimeType: String(req.postData.mimeType || ''),
          text: req.postData.text == null ? '' : String(req.postData.text),
          params: Array.isArray(req.postData.params) ? req.postData.params : []
        }
      : null

    return {
      index,
      url,
      host,
      path,
      method: String(req.method || 'GET').toUpperCase(),
      status: Number.isFinite(Number(res.status)) ? Number(res.status) : 0,
      statusText: String(res.statusText || ''),
      mimeType: String(res.content?.mimeType || ''),
      time,
      size: extractEntrySize(res),
      startedDateTime,
      startOffsetMs,
      requestHeaders: normalizeHeaders(req.headers),
      responseHeaders: normalizeHeaders(res.headers),
      postData,
      responseText: typeof res.content?.text === 'string' ? res.content.text : '',
      timings
    }
  })
}

export function summarizeHar(entries) {
  const list = Array.isArray(entries) ? entries : []
  if (!list.length) {
    return {
      totalRequests: 0,
      totalSize: 0,
      totalTime: 0,
      errorCount: 0,
      slowest: null
    }
  }

  let totalSize = 0
  let totalTime = 0
  let errorCount = 0
  let slowest = list[0]

  for (const entry of list) {
    const size = Number(entry.size) || 0
    const time = Number(entry.time) || 0
    const status = Number(entry.status) || 0
    totalSize += size
    totalTime += time
    if (status >= 400 || status === 0) errorCount += 1
    if (time > (Number(slowest.time) || 0)) slowest = entry
  }

  return {
    totalRequests: list.length,
    totalSize,
    totalTime: Math.round(totalTime * 100) / 100,
    errorCount,
    slowest
  }
}

export function sanitizeHar(harObject) {
  const source = typeof harObject === 'string' ? JSON.parse(harObject) : harObject
  if (!source || typeof source !== 'object' || !source.log || !Array.isArray(source.log.entries)) {
    throw new Error('无效的 HAR 对象，无法脱敏')
  }

  const cloned = JSON.parse(JSON.stringify(source))

  for (const entry of cloned.log.entries) {
    if (Array.isArray(entry?.request?.headers)) {
      for (const header of entry.request.headers) {
        if (header && isSensitiveHeader(header.name)) {
          header.value = '[REDACTED]'
        }
      }
    }
    if (Array.isArray(entry?.response?.headers)) {
      for (const header of entry.response.headers) {
        if (header && isSensitiveHeader(header.name)) {
          header.value = '[REDACTED]'
        }
      }
    }
    if (Array.isArray(entry?.request?.cookies)) {
      for (const cookie of entry.request.cookies) {
        if (cookie && 'value' in cookie) cookie.value = '[REDACTED]'
      }
    }
    if (Array.isArray(entry?.response?.cookies)) {
      for (const cookie of entry.response.cookies) {
        if (cookie && 'value' in cookie) cookie.value = '[REDACTED]'
      }
    }
    if (Array.isArray(entry?.request?.queryString)) {
      for (const param of entry.request.queryString) {
        if (param && SENSITIVE_QUERY_NAMES.has(String(param.name || '').toLowerCase())) {
          param.value = '[REDACTED]'
        }
      }
    }
  }

  return cloned
}

function buildSampleHarObject() {
  return {
    log: {
      version: '1.2',
      creator: { name: 'OnlineToolbox Sample', version: '1.0' },
      entries: [
        {
          startedDateTime: '2026-12-15T08:00:00.000Z',
          time: 142.4,
          request: {
            method: 'GET',
            url: 'https://api.example.com/v2/profile',
            httpVersion: 'HTTP/2.0',
            headers: [
              { name: 'Accept', value: 'application/json' },
              { name: 'Authorization', value: 'Bearer secret_live_token_abc123' },
              { name: 'Cookie', value: 'sid=session_secret_987; theme=dark' },
              { name: 'User-Agent', value: 'Mozilla/5.0 OnlineToolbox' }
            ]
          },
          response: {
            status: 200,
            statusText: 'OK',
            headers: [
              { name: 'Content-Type', value: 'application/json; charset=utf-8' },
              { name: 'Cache-Control', value: 'private, max-age=60' },
              { name: 'Set-Cookie', value: 'sid=rotated_secret_456; HttpOnly; Secure' }
            ],
            content: {
              size: 1840,
              mimeType: 'application/json',
              text: '{"id":1024,"name":"Alice Chen","role":"admin","plan":"pro"}'
            },
            bodySize: 1840
          },
          timings: { blocked: 4.2, dns: 18.5, connect: 32.1, ssl: 24.0, send: 1.6, wait: 72.0, receive: 14.0 }
        },
        {
          startedDateTime: '2026-12-15T08:00:00.120Z',
          time: 38.6,
          request: {
            method: 'GET',
            url: 'https://cdn.example.com/assets/app-bundle.js',
            httpVersion: 'HTTP/2.0',
            headers: [
              { name: 'If-None-Match', value: '"etag-20261215"' },
              { name: 'Accept', value: '*/*' }
            ]
          },
          response: {
            status: 304,
            statusText: 'Not Modified',
            headers: [
              { name: 'ETag', value: '"etag-20261215"' },
              { name: 'Cache-Control', value: 'public, max-age=31536000' }
            ],
            content: { size: 0, mimeType: 'application/javascript' },
            bodySize: 0
          },
          timings: { blocked: 1.5, dns: 0, connect: 0, ssl: 0, send: 0.8, wait: 33.1, receive: 3.2 }
        },
        {
          startedDateTime: '2026-12-15T08:00:00.210Z',
          time: 268.9,
          request: {
            method: 'POST',
            url: 'https://api.example.com/v2/orders',
            httpVersion: 'HTTP/2.0',
            headers: [
              { name: 'Content-Type', value: 'application/json' },
              { name: 'Authorization', value: 'Bearer secret_live_token_abc123' },
              { name: 'X-Api-Key', value: 'key_live_0192837465' }
            ],
            postData: {
              mimeType: 'application/json',
              text: '{"sku":"CLOUD-PRO","quantity":2,"coupon":"WINTER26"}'
            }
          },
          response: {
            status: 201,
            statusText: 'Created',
            headers: [
              { name: 'Content-Type', value: 'application/json' },
              { name: 'X-Request-Id', value: 'req_98f7a65b' }
            ],
            content: {
              size: 4280,
              mimeType: 'application/json',
              text: '{"orderId":"ORD-2026-8841","status":"confirmed","total":399.0}'
            },
            bodySize: 4280
          },
          timings: { blocked: 2.1, dns: 0, connect: 0, ssl: 0, send: 4.8, wait: 244.0, receive: 18.0 }
        },
        {
          startedDateTime: '2026-12-15T08:00:00.380Z',
          time: 412.5,
          request: {
            method: 'GET',
            url: 'https://api.example.com/v2/analytics/export?range=30d&format=json',
            httpVersion: 'HTTP/2.0',
            headers: [
              { name: 'Accept', value: 'application/json' },
              { name: 'X-Auth-Token', value: 'tok_analytics_secret_009' }
            ]
          },
          response: {
            status: 200,
            statusText: 'OK',
            headers: [
              { name: 'Content-Type', value: 'application/json' },
              { name: 'Content-Encoding', value: 'br' }
            ],
            content: {
              size: 48200,
              mimeType: 'application/json',
              text: '{"rows":1280,"generatedAt":"2026-12-15T08:00:00Z"}'
            },
            bodySize: 48200
          },
          timings: { blocked: 3.0, dns: 0, connect: 12.0, ssl: 0, send: 1.5, wait: 342.0, receive: 54.0 }
        },
        {
          startedDateTime: '2026-12-15T08:00:00.520Z',
          time: 95.3,
          request: {
            method: 'GET',
            url: 'https://api.example.com/v2/admin/audit-logs',
            httpVersion: 'HTTP/2.0',
            headers: [
              { name: 'Authorization', value: 'Bearer expired_token_000' }
            ]
          },
          response: {
            status: 401,
            statusText: 'Unauthorized',
            headers: [
              { name: 'Content-Type', value: 'application/json' },
              { name: 'WWW-Authenticate', value: 'Bearer error="invalid_token"' }
            ],
            content: {
              size: 164,
              mimeType: 'application/json',
              text: '{"error":"token_expired","message":"Access token has expired"}'
            },
            bodySize: 164
          },
          timings: { blocked: 1.2, dns: 0, connect: 0, ssl: 0, send: 0.9, wait: 89.2, receive: 4.0 }
        },
        {
          startedDateTime: '2026-12-15T08:00:00.640Z',
          time: 325.0,
          request: {
            method: 'POST',
            url: 'https://api.example.com/v2/webhooks/test',
            httpVersion: 'HTTP/2.0',
            headers: [
              { name: 'Content-Type', value: 'application/json' },
              { name: 'Token', value: 'webhook_signing_secret_xyz' }
            ],
            postData: {
              mimeType: 'application/json',
              text: '{"event":"order.paid","target":"https://hooks.partner.test/cb"}'
            }
          },
          response: {
            status: 500,
            statusText: 'Internal Server Error',
            headers: [
              { name: 'Content-Type', value: 'application/json' }
            ],
            content: {
              size: 218,
              mimeType: 'application/json',
              text: '{"error":"upstream_timeout","message":"Partner webhook returned 504"}'
            },
            bodySize: 218
          },
          timings: { blocked: 2.0, dns: 0, connect: 0, ssl: 0, send: 2.0, wait: 315.0, receive: 6.0 }
        }
      ]
    }
  }
}

function formatBytes(bytes) {
  const num = Number(bytes) || 0
  if (num < 1024) return `${num} B`
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`
  return `${(num / (1024 * 1024)).toFixed(2)} MB`
}

function formatMs(ms) {
  const num = Number(ms) || 0
  if (num >= 1000) return `${(num / 1000).toFixed(2)} s`
  return `${num.toFixed(1)} ms`
}

function getStatusClass(status) {
  if (status >= 200 && status < 300) return 'har-status har-status-2xx'
  if (status >= 300 && status < 400) return 'har-status har-status-3xx'
  if (status >= 400 && status < 500) return 'har-status har-status-4xx'
  if (status >= 500 || status === 0) return 'har-status har-status-5xx'
  return 'har-status'
}

function prettyJsonIfPossible(text) {
  if (!text) return ''
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

function buildHeadersTable(headers, emptyLabel) {
  if (!headers.length) {
    return createElement('div', { className: 'form-hint', textContent: emptyLabel })
  }
  const table = createElement('table', { className: 'result-table' })
  table.appendChild(
    createElement('thead', {}, [
      createElement('tr', {}, [
        createElement('th', { textContent: 'Header 名称' }),
        createElement('th', { textContent: '值' })
      ])
    ])
  )
  const tbody = createElement('tbody')
  for (const header of headers) {
    tbody.appendChild(
      createElement('tr', {}, [
        createElement('td', { textContent: header.name }),
        createElement('td', { textContent: header.value })
      ])
    )
  }
  table.appendChild(tbody)
  return table
}

export default {
  render(container) {
    container.classList.add('tool-wide')

    let rawHarObject = null
    let allEntries = []
    let selectedIndex = -1
    let statusFilter = 'all'
    let sortMode = 'default'
    let keyword = ''
    let loadedFileName = 'sanitized.har'

    const fileInput = createElement('input', {
      className: 'input',
      type: 'file',
      accept: '.har,application/json',
      'aria-label': '选择本地 HAR 抓包文件'
    })

    const errorEl = createElement('div', { className: 'error-text' })

    const exportBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '导出脱敏 HAR',
      disabled: true,
      onClick: () => {
        if (!rawHarObject) return
        const sanitized = sanitizeHar(rawHarObject)
        const baseName = loadedFileName.replace(/\.har$/i, '')
        downloadText(
          `${baseName}-sanitized.har`,
          JSON.stringify(sanitized, null, 2),
          'application/json;charset=utf-8'
        )
      }
    })

    const statsRow = createElement('div', { className: 'stats-row' })

    const searchInput = createElement('input', {
      className: 'input har-search-input',
      type: 'search',
      placeholder: '按 URL、域名、方法或 MIME 过滤…',
      'aria-label': '搜索 HAR 请求'
    })

    const statusGroup = createSegmentedGroup(
      [
        { value: 'all', label: '全部' },
        { value: '2xx', label: '2xx' },
        { value: '3xx', label: '3xx' },
        { value: '4xx', label: '4xx' },
        { value: '5xx', label: '5xx' }
      ],
      value => {
        statusFilter = value
        renderTable()
      },
      { label: '按状态码筛选' }
    )

    const sortSelect = createElement(
      'select',
      { className: 'select har-sort-select', 'aria-label': '排序方式' },
      [
        createElement('option', { value: 'default', textContent: '默认顺序' }),
        createElement('option', { value: 'time-desc', textContent: '耗时降序' }),
        createElement('option', { value: 'size-desc', textContent: '体积降序' })
      ]
    )

    const tableContainer = createElement('div', { className: 'tool-stack' })
    const detailContainer = createElement('div', { className: 'har-detail-panel' })

    const renderStats = () => {
      statsRow.replaceChildren()
      if (!allEntries.length) return
      const summary = summarizeHar(allEntries)
      const items = [
        { label: '请求总数', value: String(summary.totalRequests) },
        { label: '总大小', value: formatBytes(summary.totalSize) },
        { label: '总耗时', value: formatMs(summary.totalTime) },
        { label: '失败数 (4xx/5xx)', value: String(summary.errorCount) }
      ]
      if (summary.slowest) {
        items.push({ label: '最慢请求', value: formatMs(summary.slowest.time) })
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

    const renderDetail = entry => {
      detailContainer.replaceChildren()
      if (!entry) {
        detailContainer.appendChild(
          createElement('div', {
            className: 'har-empty-hint',
            textContent: '点击上方瀑布流中的任意请求行，查看完整请求头、响应头、耗时分解与请求体。'
          })
        )
        return
      }

      const urlRow = createElement('div', { className: 'har-payload-header' }, [
        createElement('span', { className: 'har-detail-subtitle', textContent: `${entry.method} ${entry.status} ${entry.statusText}`.trim() }),
        createCopyButton(() => entry.url)
      ])
      const urlBox = createElement('div', { className: 'har-detail-url', textContent: entry.url })

      const timingDefs = [
        ['阻塞 Blocked', entry.timings.blocked],
        ['DNS', entry.timings.dns],
        ['连接 Connect', entry.timings.connect],
        ['SSL / TLS', entry.timings.ssl],
        ['发送 Send', entry.timings.send],
        ['等待 TTFB', entry.timings.wait],
        ['接收 Receive', entry.timings.receive],
        ['总耗时 Total', entry.time]
      ]
      const timingsGrid = createElement(
        'div',
        { className: 'har-timings-grid' },
        timingDefs.map(([label, val]) =>
          createElement('div', { className: 'har-timing-chip' }, [
            createElement('span', { className: 'har-timing-label', textContent: label }),
            createElement('span', { className: 'har-timing-value', textContent: formatMs(val) })
          ])
        )
      )

      const reqHeadersText = entry.requestHeaders.map(h => `${h.name}: ${h.value}`).join('\n')
      const resHeadersText = entry.responseHeaders.map(h => `${h.name}: ${h.value}`).join('\n')

      const reqHeadersBlock = createElement('div', {}, [
        createElement('div', { className: 'har-payload-header' }, [
          createElement('h3', { className: 'har-detail-subtitle', textContent: `请求头 (${entry.requestHeaders.length})` }),
          createCopyButton(() => reqHeadersText)
        ]),
        buildHeadersTable(entry.requestHeaders, '无请求头记录')
      ])

      const resHeadersBlock = createElement('div', {}, [
        createElement('div', { className: 'har-payload-header' }, [
          createElement('h3', { className: 'har-detail-subtitle', textContent: `响应头 (${entry.responseHeaders.length})` }),
          createCopyButton(() => resHeadersText)
        ]),
        buildHeadersTable(entry.responseHeaders, '无响应头记录')
      ])

      detailContainer.append(urlRow, urlBox, timingsGrid, reqHeadersBlock, resHeadersBlock)

      if (entry.postData && entry.postData.text) {
        const formattedPost = prettyJsonIfPossible(entry.postData.text)
        detailContainer.appendChild(
          createElement('div', {}, [
            createElement('div', { className: 'har-payload-header' }, [
              createElement('h3', {
                className: 'har-detail-subtitle',
                textContent: `请求 Body (${entry.postData.mimeType || 'text/plain'})`
              }),
              createCopyButton(() => formattedPost)
            ]),
            createElement('pre', { className: 'code-block', textContent: formattedPost })
          ])
        )
      }

      if (entry.responseText) {
        const formattedRes = prettyJsonIfPossible(entry.responseText)
        detailContainer.appendChild(
          createElement('div', {}, [
            createElement('div', { className: 'har-payload-header' }, [
              createElement('h3', {
                className: 'har-detail-subtitle',
                textContent: `响应内容预览 (${entry.mimeType || 'text/plain'})`
              }),
              createCopyButton(() => formattedRes)
            ]),
            createElement('pre', {
              className: 'code-block',
              textContent: formattedRes.length > 4000 ? `${formattedRes.slice(0, 4000)}\n…(已截断)` : formattedRes
            })
          ])
        )
      }
    }

    const getFilteredEntries = () => {
      const q = keyword.trim().toLowerCase()
      let list = allEntries.filter(entry => {
        if (statusFilter === '2xx' && (entry.status < 200 || entry.status >= 300)) return false
        if (statusFilter === '3xx' && (entry.status < 300 || entry.status >= 400)) return false
        if (statusFilter === '4xx' && (entry.status < 400 || entry.status >= 500)) return false
        if (statusFilter === '5xx' && entry.status < 500 && entry.status !== 0) return false
        if (q) {
          const hay = `${entry.method} ${entry.url} ${entry.mimeType} ${entry.status}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })

      if (sortMode === 'time-desc') {
        list = [...list].sort((a, b) => b.time - a.time)
      } else if (sortMode === 'size-desc') {
        list = [...list].sort((a, b) => b.size - a.size)
      }
      return list
    }

    const renderTable = () => {
      tableContainer.replaceChildren()
      if (!allEntries.length) {
        tableContainer.appendChild(
          createElement('div', {
            className: 'har-empty-hint',
            textContent: '拖入本地 .har 文件或点击「示例 HAR」开始分析抓包瀑布流。'
          })
        )
        renderDetail(null)
        return
      }

      const filtered = getFilteredEntries()
      if (!filtered.length) {
        tableContainer.appendChild(
          createElement('div', {
            className: 'har-empty-hint',
            textContent: '当前筛选条件下没有匹配的请求。'
          })
        )
        renderDetail(null)
        return
      }

      const maxSpan = Math.max(
        1,
        ...allEntries.map(entry => entry.startOffsetMs + Math.max(entry.time, 1))
      )

      const table = createElement('table', { className: 'result-table har-table' })
      table.appendChild(
        createElement('thead', {}, [
          createElement('tr', {}, [
            createElement('th', { textContent: '#' }),
            createElement('th', { textContent: '方法' }),
            createElement('th', { textContent: '状态' }),
            createElement('th', { textContent: '路径 / 域名' }),
            createElement('th', { textContent: '类型' }),
            createElement('th', { textContent: '大小' }),
            createElement('th', { textContent: '耗时 / 瀑布图' })
          ])
        ])
      )

      const tbody = createElement('tbody')
      let selectedEntry = null

      for (const entry of filtered) {
        const isSelected = entry.index === selectedIndex
        if (isSelected) selectedEntry = entry

        const leftPct = Math.min(96, (entry.startOffsetMs / maxSpan) * 100)
        const widthPct = Math.max(2, Math.min(100 - leftPct, (Math.max(entry.time, 1) / maxSpan) * 100))

        const totalT = Math.max(entry.time, 0.01)
        const connectPct = ((entry.timings.dns + entry.timings.connect + entry.timings.blocked) / totalT) * 100
        const waitPct = ((entry.timings.send + entry.timings.wait) / totalT) * 100
        const recvPct = Math.max(0, 100 - connectPct - waitPct)

        const isError = entry.status >= 400 || entry.status === 0
        const barChildren = isError
          ? [createElement('span', { className: 'har-bar-error', style: { width: '100%' } })]
          : [
              createElement('span', { className: 'har-bar-connect', style: { width: `${connectPct.toFixed(1)}%` } }),
              createElement('span', { className: 'har-bar-wait', style: { width: `${waitPct.toFixed(1)}%` } }),
              createElement('span', { className: 'har-bar-receive', style: { width: `${recvPct.toFixed(1)}%` } })
            ]

        const bar = createElement(
          'div',
          {
            className: 'har-waterfall-bar',
            title: `开始 +${formatMs(entry.startOffsetMs)} | 耗时 ${formatMs(entry.time)}`,
            style: { left: `${leftPct.toFixed(2)}%`, width: `${widthPct.toFixed(2)}%` }
          },
          barChildren
        )

        const tr = createElement(
          'tr',
          {
            className: isSelected ? 'har-row-selected' : '',
            onClick: () => {
              selectedIndex = entry.index
              renderTable()
            }
          },
          [
            createElement('td', { textContent: String(entry.index + 1) }),
            createElement('td', {}, [createElement('span', { className: 'har-method', textContent: entry.method })]),
            createElement('td', {}, [
              createElement('span', {
                className: getStatusClass(entry.status),
                textContent: entry.status ? String(entry.status) : 'ERR'
              })
            ]),
            createElement('td', { className: 'har-url-cell' }, [
              createElement('div', { className: 'har-path', textContent: entry.path || entry.url }),
              createElement('div', { className: 'har-host', textContent: entry.host })
            ]),
            createElement('td', { textContent: entry.mimeType.split(';')[0] || '-' }),
            createElement('td', { textContent: formatBytes(entry.size) }),
            createElement('td', { className: 'har-waterfall-cell' }, [
              createElement('div', { className: 'har-waterfall-wrap' }, [
                createElement('div', { className: 'har-waterfall-track' }, [bar]),
                createElement('span', { className: 'har-waterfall-time', textContent: formatMs(entry.time) })
              ])
            ])
          ]
        )
        tbody.appendChild(tr)
      }

      table.appendChild(tbody)
      tableContainer.appendChild(table)
      createTableScroll(table, 'HAR 请求瀑布流列表')
      renderDetail(selectedEntry || filtered[0])
    }

    const loadHarText = (text, fileName = 'session.har') => {
      errorEl.textContent = ''
      try {
        const parsedObj = typeof text === 'string' ? JSON.parse(text) : text
        const entries = parseHar(parsedObj)
        rawHarObject = parsedObj
        allEntries = entries
        loadedFileName = fileName
        selectedIndex = entries.length ? entries[0].index : -1
        exportBtn.disabled = false
        renderStats()
        renderTable()
      } catch (err) {
        rawHarObject = null
        allEntries = []
        selectedIndex = -1
        exportBtn.disabled = true
        statsRow.replaceChildren()
        renderTable()
        errorEl.textContent = err instanceof Error ? err.message : String(err)
      }
    }

    const handleFile = async file => {
      if (!file) return
      try {
        const text = await file.text()
        loadHarText(text, file.name || 'capture.har')
        showToast(`已加载 ${file.name}`)
      } catch (err) {
        errorEl.textContent = `读取文件失败：${err instanceof Error ? err.message : String(err)}`
      }
    }

    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0]
      if (file) handleFile(file)
    })

    const dropLabel = createDropLabel(fileInput, {
      title: '选择或拖入 .har 抓包文件',
      hint: '支持 Chrome / Edge / Firefox / Charles / Fiddler 导出的 HAR 1.2 文件',
      onFile: handleFile
    })

    const sampleBtn = createElement('button', {
      className: 'btn btn-primary',
      type: 'button',
      textContent: '示例 HAR',
      onClick: () => {
        loadHarText(buildSampleHarObject(), 'sample-api.har')
      }
    })

    const clearBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '清空',
      onClick: () => {
        rawHarObject = null
        allEntries = []
        selectedIndex = -1
        keyword = ''
        searchInput.value = ''
        statusFilter = 'all'
        statusGroup.setValue('all')
        sortMode = 'default'
        sortSelect.value = 'default'
        fileInput.value = ''
        exportBtn.disabled = true
        errorEl.textContent = ''
        statsRow.replaceChildren()
        renderTable()
      }
    })

    searchInput.addEventListener('input', () => {
      keyword = searchInput.value
      renderTable()
    })

    sortSelect.addEventListener('change', () => {
      sortMode = sortSelect.value
      renderTable()
    })

    const uploadBody = createElement('div', { className: 'tool-stack' }, [
      dropLabel,
      createElement('div', { className: 'btn-group' }, [sampleBtn, exportBtn, clearBtn]),
      errorEl
    ])

    const toolbar = createElement('div', { className: 'har-toolbar' }, [
      searchInput,
      statusGroup,
      sortSelect
    ])

    const waterfallBody = createElement('div', { className: 'tool-stack' }, [
      toolbar,
      tableContainer
    ])

    container.append(
      createElement('div', {
        className: 'privacy-notice',
        textContent: 'HAR 文件仅在当前浏览器本地解析与脱敏，不会上传到服务器；导出脱敏 HAR 会自动掩码 Authorization、Cookie、Set-Cookie、X-Api-Key、Token 等敏感头。'
      }),
      createSection('加载 HAR 文件', uploadBody),
      statsRow,
      createSection('请求瀑布流', waterfallBody),
      createSection('请求详情检查器', detailContainer)
    )

    renderTable()
  }
}
