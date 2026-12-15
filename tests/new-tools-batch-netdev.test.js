import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyTwoColumnLayout } from '../src/utils/dom.js'
import curlToCode, {
  generateAxios,
  generateFetch,
  generateGoHttp,
  generatePythonRequests,
  parseCurl,
  tokenizeShell
} from '../src/tools/network/curl-to-code.js'
import harViewer, {
  parseHar,
  sanitizeHar,
  summarizeHar
} from '../src/tools/network/har-viewer.js'
import hexViewer, {
  detectMagicSignature,
  formatHexDump,
  searchHexPattern
} from '../src/tools/devtool/hex-viewer.js'
import snowflakeParser, {
  SNOWFLAKE_PRESETS,
  decodeSnowflake,
  encodeSnowflake,
  getSnowflakeRange
} from '../src/tools/devtool/snowflake-parser.js'

let root

beforeEach(() => {
  root = document.createElement('main')
  document.body.replaceChildren(root)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function findButton(label) {
  return [...root.querySelectorAll('button')].find(btn => btn.textContent.trim() === label)
}

/* ============================================================================
   1. curl-to-code.js
   ============================================================================ */
describe('curl-to-code', () => {
  it('tokenizes multiline continuations, quotes, ANSI-C quotes, and escapes', () => {
    const cmd = `curl -X POST 'https://api.example.com/a' \\\n  -H "X-Note: hello \\"world\\"" -d $'line1\\nline2\\t\\x41' unquoted\\ space`
    const tokens = tokenizeShell(cmd)
    expect(tokens).toEqual([
      'curl',
      '-X',
      'POST',
      'https://api.example.com/a',
      '-H',
      'X-Note: hello "world"',
      '-d',
      'line1\nline2\tA',
      'unquoted space'
    ])
  })

  it('rejects non-string input and unterminated quotes', () => {
    expect(() => tokenizeShell(123)).toThrow()
    expect(() => tokenizeShell("curl 'https://a.com")).toThrow('单引号')
    expect(() => tokenizeShell('curl "https://a.com')).toThrow('双引号')
    expect(() => tokenizeShell("curl $'abc")).toThrow()
  })

  it('parses headers, auth, cookies, data, form, flags, and query params', () => {
    const parsed = parseCurl(`curl -sSLk --compressed -u alice:secret \\
      -A 'CustomBot/1.0' -e 'https://ref.test' \\
      -b 'sid=123; lang=zh' \\
      -H 'Content-Type: application/json' \\
      --header='X-Trace: trace-9' \\
      --data-raw '{"ok":true}' \\
      'https://api.example.com/items?tag=a&tag=b&page=2'`)

    expect(parsed.method).toBe('POST')
    expect(parsed.url).toBe('https://api.example.com/items?tag=a&tag=b&page=2')
    expect(parsed.headers['Content-Type']).toBe('application/json')
    expect(parsed.headers['User-Agent']).toBe('CustomBot/1.0')
    expect(parsed.headers.Referer).toBe('https://ref.test')
    expect(parsed.headers['X-Trace']).toBe('trace-9')
    expect(parsed.auth).toEqual({ username: 'alice', password: 'secret' })
    expect(parsed.cookies).toEqual({ sid: '123', lang: 'zh' })
    expect(parsed.body).toBe('{"ok":true}')
    expect(parsed.flags).toMatchObject({
      followRedirects: true,
      insecure: true,
      compressed: true,
      get: false,
      isForm: false
    })
    expect(parsed.queryParams).toEqual({ tag: ['a', 'b'], page: '2' })
  })

  it('handles -G/--get with --data-urlencode, -F forms, attached flags, and -I/--head', () => {
    const getParsed = parseCurl(`curl -G --data-urlencode 'q=hello world' -d 'page=1' https://search.test/api`)
    expect(getParsed.method).toBe('GET')
    expect(getParsed.body).toBeNull()
    expect(getParsed.url).toBe('https://search.test/api?q=hello%20world&page=1')
    expect(getParsed.queryParams).toEqual({ q: 'hello world', page: '1' })

    const formParsed = parseCurl(`curl -F 'name=Alice' -F 'avatar=@photo.png' https://upload.test/profile`)
    expect(formParsed.method).toBe('POST')
    expect(formParsed.flags.isForm).toBe(true)
    expect(formParsed.flags.formFields).toEqual([
      { name: 'name', value: 'Alice' },
      { name: 'avatar', value: '@photo.png' }
    ])

    const headParsed = parseCurl(`curl -I -XPUT --url=https://example.com/res`)
    expect(headParsed.method).toBe('PUT')
    expect(headParsed.url).toBe('https://example.com/res')

    const onlyHead = parseCurl(`curl -I https://example.com/ping`)
    expect(onlyHead.method).toBe('HEAD')
  })

  it('throws on empty commands, missing URLs, or missing flag values', () => {
    expect(() => parseCurl('')).toThrow()
    expect(() => parseCurl('curl')).toThrow()
    expect(() => parseCurl('curl -X POST')).toThrow('URL')
    expect(() => parseCurl('curl -H')).toThrow('缺少值')
  })

  it('generates fetch, axios, python requests, and go net/http code cleanly', () => {
    const parsed = parseCurl(`curl -X POST 'https://api.example.com/v1/tasks?team=core' \\
      -u dev:pass123 -b 'sid=xyz' -k -L \\
      -H 'Content-Type: application/json' \\
      -d '{"title":"ship","priority":1}'`)

    const fetchCode = generateFetch(parsed)
    expect(fetchCode).toContain('await fetch("https://api.example.com/v1/tasks?team=core"')
    expect(fetchCode).toContain('Authorization')
    expect(fetchCode).toContain('Basic ')
    expect(fetchCode).toContain('Cookie')
    expect(fetchCode).toContain('redirect: "follow"')
    expect(fetchCode).toContain('JSON.stringify(')
    expect(fetchCode).toContain('response.json()')

    const axiosCode = generateAxios(parsed)
    expect(axiosCode).toContain("import axios from 'axios'")
    expect(axiosCode).toContain('method: "post"')
    expect(axiosCode).toContain('url: "https://api.example.com/v1/tasks"')
    expect(axiosCode).toContain('"team": "core"')
    expect(axiosCode).toContain('rejectUnauthorized: false')

    const pyCode = generatePythonRequests(parsed)
    expect(pyCode).toContain('import requests')
    expect(pyCode).toContain('requests.post(')
    expect(pyCode).toContain('json=payload')
    expect(pyCode).toContain('cookies=cookies')
    expect(pyCode).toContain('auth=("dev", "pass123")')
    expect(pyCode).toContain('allow_redirects=True')
    expect(pyCode).toContain('verify=False')

    const goCode = generateGoHttp(parsed)
    expect(goCode).toContain('package main')
    expect(goCode).toContain('"crypto/tls"')
    expect(goCode).toContain('http.NewRequest("POST"')
    expect(goCode).toContain('req.SetBasicAuth("dev", "pass123")')
    expect(goCode).toContain('InsecureSkipVerify: true')
  })

  it('generates multipart form code across all 4 targets', () => {
    const formParsed = parseCurl(`curl -F 'file=@doc.pdf' -F 'tag=v1' https://api.test/upload`)
    expect(generateFetch(formParsed)).toContain('new FormData()')
    expect(generateAxios(formParsed)).toContain('data: formData')
    expect(generatePythonRequests(formParsed)).toContain('files=files')
    expect(generateGoHttp(formParsed)).toContain('strings.NewReader')
  })

  it('renders cleanly, supports two-column layout, sample data, switching languages, and clear', () => {
    curlToCode.render(root)
    expect(applyTwoColumnLayout(root)).toBe(true)

    findButton('示例数据').click()
    const out = root.querySelector('textarea[readonly]')
    expect(out.value).toContain('await fetch(')
    expect(root.querySelector('.result-table')).not.toBeNull()

    root.querySelector('[data-value="axios"]').click()
    expect(out.value).toContain("import axios from 'axios'")

    root.querySelector('[data-value="python"]').click()
    expect(out.value).toContain('import requests')

    root.querySelector('[data-value="go"]').click()
    expect(out.value).toContain('http.NewRequest(')

    // Invalid input shows error and clears output
    const input = root.querySelector('textarea:not([readonly])')
    input.value = "curl 'unclosed"
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(root.querySelector('.error-text').textContent).toContain('未闭合')
    expect(out.value).toBe('')

    findButton('清空').click()
    expect(input.value).toBe('')
    expect(out.value).toBe('')
    expect(root.querySelector('.error-text').textContent).toBe('')
  })
})

/* ============================================================================
   2. har-viewer.js
   ============================================================================ */
describe('har-viewer', () => {
  const sampleHar = {
    log: {
      version: '1.2',
      entries: [
        {
          startedDateTime: '2026-12-15T10:00:00.000Z',
          time: 120.5,
          request: {
            method: 'POST',
            url: 'https://api.example.com/v1/login?api_key=k123&mode=fast',
            headers: [
              { name: 'Authorization', value: 'Bearer top_secret' },
              { name: 'Cookie', value: 'sid=abc' },
              { name: 'X-Api-Key', value: 'key-999' },
              { name: 'Content-Type', value: 'application/json' }
            ],
            cookies: [{ name: 'sid', value: 'abc' }],
            queryString: [
              { name: 'api_key', value: 'k123' },
              { name: 'mode', value: 'fast' }
            ],
            postData: { mimeType: 'application/json', text: '{"user":"alice"}' }
          },
          response: {
            status: 200,
            statusText: 'OK',
            headers: [
              { name: 'Set-Cookie', value: 'sid=xyz; HttpOnly' },
              { name: 'Token', value: 'tok_secret' },
              { name: 'Content-Type', value: 'application/json' }
            ],
            cookies: [{ name: 'sid', value: 'xyz' }],
            content: { size: 512, mimeType: 'application/json', text: '{"ok":true}' },
            bodySize: 512
          },
          timings: { blocked: 2, dns: 10, connect: 15, ssl: 8, send: 1.5, wait: 80, receive: 12 }
        },
        {
          startedDateTime: '2026-12-15T10:00:00.200Z',
          time: 450,
          request: {
            method: 'GET',
            url: 'https://api.example.com/v1/fail',
            headers: []
          },
          response: {
            status: 502,
            statusText: 'Bad Gateway',
            headers: [],
            content: { size: 128, mimeType: 'text/plain' },
            bodySize: -1
          },
          timings: { blocked: -1, dns: -1, connect: -1, send: 1, wait: 440, receive: 9 }
        }
      ]
    }
  }

  it('parses HAR 1.2 entries and validates malformed inputs', () => {
    const entries = parseHar(JSON.stringify(sampleHar))
    expect(entries).toHaveLength(2)
    expect(entries[0]).toMatchObject({
      method: 'POST',
      host: 'api.example.com',
      path: '/v1/login?api_key=k123&mode=fast',
      status: 200,
      mimeType: 'application/json',
      size: 512,
      time: 120.5,
      startOffsetMs: 0
    })
    expect(entries[1].size).toBe(128)
    expect(entries[1].startOffsetMs).toBe(200)
    expect(entries[1].timings.dns).toBe(0)

    expect(() => parseHar('')).toThrow()
    expect(() => parseHar('{bad')).toThrow()
    expect(() => parseHar('{}')).toThrow('log')
    expect(() => parseHar('{"log":{}}')).toThrow('entries')
  })

  it('summarizes entries including slowest and error counts', () => {
    const entries = parseHar(sampleHar)
    const summary = summarizeHar(entries)
    expect(summary.totalRequests).toBe(2)
    expect(summary.totalSize).toBe(640)
    expect(summary.totalTime).toBe(570.5)
    expect(summary.errorCount).toBe(1)
    expect(summary.slowest.url).toBe('https://api.example.com/v1/fail')

    expect(summarizeHar([])).toEqual({
      totalRequests: 0,
      totalSize: 0,
      totalTime: 0,
      errorCount: 0,
      slowest: null
    })
  })

  it('sanitizes sensitive headers, cookies, and query parameters without mutating input', () => {
    const sanitized = sanitizeHar(sampleHar)
    const reqHeaders = Object.fromEntries(sanitized.log.entries[0].request.headers.map(h => [h.name, h.value]))
    const resHeaders = Object.fromEntries(sanitized.log.entries[0].response.headers.map(h => [h.name, h.value]))

    expect(reqHeaders.Authorization).toBe('[REDACTED]')
    expect(reqHeaders.Cookie).toBe('[REDACTED]')
    expect(reqHeaders['X-Api-Key']).toBe('[REDACTED]')
    expect(reqHeaders['Content-Type']).toBe('application/json')
    expect(resHeaders['Set-Cookie']).toBe('[REDACTED]')
    expect(resHeaders.Token).toBe('[REDACTED]')
    expect(sanitized.log.entries[0].request.cookies[0].value).toBe('[REDACTED]')
    expect(sanitized.log.entries[0].response.cookies[0].value).toBe('[REDACTED]')
    expect(sanitized.log.entries[0].request.queryString[0].value).toBe('[REDACTED]')
    expect(sanitized.log.entries[0].request.queryString[1].value).toBe('fast')

    // Original object untouched
    expect(sampleHar.log.entries[0].request.headers[0].value).toBe('Bearer top_secret')
    expect(() => sanitizeHar({})).toThrow()
  })

  it('renders sample HAR, filters by status/search, sorts, selects detail, exports, and clears', async () => {
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:mock'),
      revokeObjectURL: vi.fn()
    })
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    harViewer.render(root)
    expect(root.classList.contains('tool-wide')).toBe(true)

    findButton('示例 HAR').click()
    expect(root.querySelectorAll('.har-table tbody tr')).toHaveLength(6)
    expect(root.querySelectorAll('.stats-row .stat-item').length).toBeGreaterThanOrEqual(4)

    // Filter 4xx
    root.querySelector('[data-value="4xx"]').click()
    expect(root.querySelectorAll('.har-table tbody tr')).toHaveLength(1)
    expect(root.querySelector('.har-table tbody tr').textContent).toContain('401')

    // Back to all & sort by time-desc
    root.querySelector('[data-value="all"]').click()
    const sortSelect = root.querySelector('.har-sort-select')
    sortSelect.value = 'time-desc'
    sortSelect.dispatchEvent(new Event('change'))
    const firstRow = root.querySelector('.har-table tbody tr')
    expect(firstRow.textContent).toContain('analytics/export')

    // Click second row to open detail panel
    const rows = root.querySelectorAll('.har-table tbody tr')
    rows[1].click()
    expect(root.querySelector('.har-detail-url').textContent).toContain('https://')

    // Search filter
    const search = root.querySelector('.har-search-input')
    search.value = 'orders'
    search.dispatchEvent(new Event('input'))
    expect(root.querySelectorAll('.har-table tbody tr')).toHaveLength(1)

    // No-match search & size-desc sort + 2xx/3xx/5xx filters
    search.value = 'non-existent-endpoint'
    search.dispatchEvent(new Event('input'))
    expect(root.querySelector('.har-table')).toBeNull()
    search.value = ''
    search.dispatchEvent(new Event('input'))

    sortSelect.value = 'size-desc'
    sortSelect.dispatchEvent(new Event('change'))
    expect(root.querySelector('.har-table tbody tr').textContent).toContain('analytics/export')

    root.querySelector('[data-value="2xx"]').click()
    expect(root.querySelectorAll('.har-table tbody tr')).toHaveLength(3)
    root.querySelector('[data-value="3xx"]').click()
    expect(root.querySelectorAll('.har-table tbody tr')).toHaveLength(1)
    root.querySelector('[data-value="5xx"]').click()
    expect(root.querySelectorAll('.har-table tbody tr')).toHaveLength(1)
    root.querySelector('[data-value="all"]').click()

    // Export sanitized HAR
    findButton('导出脱敏 HAR').click()
    expect(clickSpy).toHaveBeenCalledTimes(1)

    // Invalid file upload shows error
    const fileInput = root.querySelector('input[type="file"]')
    const badFile = { name: 'broken.har', text: vi.fn(async () => '{not json') }
    Object.defineProperty(fileInput, 'files', { value: [badFile], configurable: true })
    fileInput.dispatchEvent(new Event('change'))
    await vi.waitFor(() => expect(root.querySelector('.error-text').textContent).not.toBe(''))

    // Clear resets state
    findButton('清空').click()
    expect(root.querySelector('.har-table')).toBeNull()
    expect(findButton('导出脱敏 HAR').disabled).toBe(true)
  })
})

/* ============================================================================
   3. hex-viewer.js
   ============================================================================ */
describe('hex-viewer', () => {
  it('identifies magic signatures across common binary and text formats', () => {
    expect(detectMagicSignature(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])).format).toBe('PNG')
    expect(detectMagicSignature(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])).format).toBe('JPEG')
    expect(detectMagicSignature(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])).format).toBe('GIF')
    expect(detectMagicSignature(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])).format).toBe('WebP')
    expect(detectMagicSignature(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45])).format).toBe('WAV / RIFF')
    expect(detectMagicSignature(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])).format).toBe('PDF')
    expect(detectMagicSignature(new Uint8Array([0x50, 0x4b, 0x03, 0x04])).format).toBe('ZIP / JAR / DOCX')
    expect(detectMagicSignature(new Uint8Array([0x1f, 0x8b, 0x08])).format).toBe('GZIP')
    expect(detectMagicSignature(new Uint8Array([0x7f, 0x45, 0x4c, 0x46])).format).toBe('ELF')
    expect(detectMagicSignature(new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00])).format).toBe('WASM')
    expect(detectMagicSignature(new TextEncoder().encode('SQLite format 3\0')).format).toBe('SQLite')
    expect(detectMagicSignature(new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70])).format).toBe('MP4 / ISO-BMFF')
    expect(detectMagicSignature(new Uint8Array([0x49, 0x44, 0x33, 0x03])).format).toBe('MP3 / ID3')
    expect(detectMagicSignature(new Uint8Array([0x4f, 0x67, 0x67, 0x53])).format).toBe('OGG')
    expect(detectMagicSignature(new Uint8Array([0xef, 0xbb, 0xbf, 0x41])).format).toBe('UTF-8 BOM')
    expect(detectMagicSignature(new TextEncoder().encode('Hello, plain text!\n')).format).toBe('Plain Text')
    expect(detectMagicSignature(new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x00])).format).toBe('Unknown Binary')
    expect(detectMagicSignature(new Uint8Array(0)).format).toBe('Empty')
  })

  it('formats hex dumps with configurable offset, length, and bytesPerRow', () => {
    const data = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x41, 0x42])
    const dump16 = formatHexDump(data, { offset: 0, length: 10, bytesPerRow: 16 })
    expect(dump16).toContain('00000000  89 50 4E 47 0D 0A 1A 0A  41 42')
    expect(dump16).toContain('|.PNG....AB      |')

    const dump8 = formatHexDump(data, { offset: 2, length: 8, bytesPerRow: 8 })
    expect(dump8).toBe('00000002  4E 47 0D 0A 1A 0A 41 42  |NG....AB|')
    expect(formatHexDump(data, { offset: 100 })).toBe('')
  })

  it('searches both hex byte patterns and ASCII strings', () => {
    const bytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x00, 0x49, 0x48, 0x44, 0x52, 0x89, 0x50, 0x4e, 0x47
    ])
    const hexRes = searchHexPattern(bytes, '89 50 4E 47')
    expect(hexRes.mode).toBe('hex')
    expect(hexRes.matches).toEqual([0, 9])

    const asciiRes = searchHexPattern(bytes, 'IHDR')
    expect(asciiRes.mode).toBe('ascii')
    expect(asciiRes.matches).toEqual([5])

    const explicitHex = searchHexPattern(bytes, '49484452', { mode: 'hex' })
    expect(explicitHex.matches).toEqual([5])

    expect(() => searchHexPattern(bytes, 'ZZZ', { mode: 'hex' })).toThrow()
    expect(searchHexPattern(bytes, '').matches).toEqual([])
  })

  it('renders sample binary, searches matches, paginates large buffers, toggles columns, jumps offset, and clears', async () => {
    hexViewer.render(root)
    expect(root.classList.contains('tool-wide')).toBe(true)

    findButton('示例二进制').click()
    expect(root.querySelector('.hex-dump-table')).not.toBeNull()
    expect(root.querySelector('.stats-row').textContent).toContain('PNG')

    // Search hex signature
    const search = root.querySelector('.hex-search-input')
    search.value = '89 50 4E 47'
    search.dispatchEvent(new Event('input'))
    expect(root.querySelector('.hex-match-badge').textContent).toContain('1 / 1 (Hex)')
    expect(root.querySelectorAll('.hex-match-active').length).toBeGreaterThan(0)

    // Search ASCII payload & switch mode select
    const modeSelect = root.querySelector('select')
    modeSelect.value = 'ascii'
    modeSelect.dispatchEvent(new Event('change'))
    search.value = 'e'
    search.dispatchEvent(new Event('input'))
    expect(findButton('下一处').disabled).toBe(false)
    findButton('下一处').click()
    findButton('上一处').click()

    // Switch to 8 bytes per row
    root.querySelector('[data-value="8"]').click()
    expect(root.querySelectorAll('.hex-dump-table tbody tr').length).toBeGreaterThan(8)

    // Upload a 6KB file to verify 4KB pagination + offset jump
    const bigBytes = new Uint8Array(6000)
    bigBytes.set([0x25, 0x50, 0x44, 0x46, 0x2d], 0) // PDF magic
    const fileInput = root.querySelector('input[type="file"]')
    const mockFile = { name: 'big.pdf', arrayBuffer: vi.fn(async () => bigBytes.buffer) }
    Object.defineProperty(fileInput, 'files', { value: [mockFile], configurable: true })
    fileInput.dispatchEvent(new Event('change'))
    await vi.waitFor(() => expect(root.querySelector('.hex-pager-info').textContent).toContain('1 / 2'))

    findButton('下一页').click()
    expect(root.querySelector('.hex-pager-info').textContent).toContain('2 / 2')
    findButton('上一页').click()
    expect(root.querySelector('.hex-pager-info').textContent).toContain('1 / 2')

    const offsetInput = root.querySelector('.hex-offset-input')
    offsetInput.value = '0x1000'
    findButton('跳转').click()
    expect(root.querySelector('.hex-pager-info').textContent).toContain('2 / 2')

    offsetInput.value = '0x99999'
    findButton('跳转').click()
    expect(root.querySelector('.error-text').textContent).toContain('超出范围')

    // Clear resets viewer
    findButton('清空').click()
    expect(root.querySelector('.hex-dump-table')).toBeNull()
  })
})

/* ============================================================================
   4. snowflake-parser.js
   ============================================================================ */
describe('snowflake-parser', () => {
  it('round-trips encodeSnowflake and decodeSnowflake for Twitter, Discord, and Instagram presets', () => {
    const twitterId = encodeSnowflake(
      { timestampMs: 1700000000000, datacenterId: 19, workerId: 27, sequence: 3456 },
      SNOWFLAKE_PRESETS.twitter
    )
    const decodedTw = decodeSnowflake(twitterId, SNOWFLAKE_PRESETS.twitter)
    expect(decodedTw).toMatchObject({
      id: twitterId,
      timestampMs: 1700000000000,
      isoTime: new Date(1700000000000).toISOString(),
      datacenterId: 19,
      workerId: 27,
      sequence: 3456
    })
    expect(decodedTw.binary64).toHaveLength(64)
    expect(decodedTw.bitSegments.map(s => s.length)).toEqual([1, 41, 5, 5, 12])

    const discordId = encodeSnowflake(
      { timestampMs: 1715000000000, datacenterId: 4, workerId: 11, sequence: 99 },
      'discord'
    )
    const decodedDc = decodeSnowflake(discordId, 'discord')
    expect(decodedDc.timestampMs).toBe(1715000000000)
    expect(decodedDc.datacenterId).toBe(4)
    expect(decodedDc.workerId).toBe(11)
    expect(decodedDc.sequence).toBe(99)

    const igId = encodeSnowflake(
      { timestampMs: 1720000000000, datacenterId: 0, workerId: 4097, sequence: 511 },
      'instagram'
    )
    const decodedIg = decodeSnowflake(igId, 'instagram')
    expect(decodedIg.timestampMs).toBe(1720000000000)
    expect(decodedIg.datacenterId).toBe(0)
    expect(decodedIg.workerId).toBe(4097)
    expect(decodedIg.sequence).toBe(511)
    expect(decodedIg.bitSegments.map(s => s.length)).toEqual([41, 13, 10])
  })

  it('computes accurate SQL min/max Snowflake ID ranges for a time window', () => {
    const startMs = 1700000000000
    const endMs = 1700086400000
    const range = getSnowflakeRange(startMs, endMs, SNOWFLAKE_PRESETS.twitter)
    expect(BigInt(range.minId) < BigInt(range.maxId)).toBe(true)
    expect(decodeSnowflake(range.minId).timestampMs).toBe(startMs)
    expect(decodeSnowflake(range.minId).sequence).toBe(0)
    expect(decodeSnowflake(range.maxId).timestampMs).toBe(endMs)
    expect(decodeSnowflake(range.maxId).datacenterId).toBe(31)
    expect(decodeSnowflake(range.maxId).workerId).toBe(31)
    expect(decodeSnowflake(range.maxId).sequence).toBe(4095)
    expect(range.sqlClause).toBe(`WHERE id >= ${range.minId} AND id <= ${range.maxId}`)
  })

  it('rejects invalid IDs, negative/early timestamps, and out-of-range fields', () => {
    expect(() => decodeSnowflake('')).toThrow()
    expect(() => decodeSnowflake('abc123')).toThrow()
    expect(() => decodeSnowflake('-5')).toThrow()
    expect(() => decodeSnowflake('99999999999999999999')).toThrow()
    expect(() => encodeSnowflake({ timestampMs: 1000 }, SNOWFLAKE_PRESETS.twitter)).toThrow('Epoch')
    expect(() => encodeSnowflake({ timestampMs: 1700000000000, datacenterId: 32 })).toThrow('机房')
    expect(() => encodeSnowflake({ timestampMs: 1700000000000, workerId: 32 })).toThrow('机器')
    expect(() => encodeSnowflake({ timestampMs: 1700000000000, sequence: 4096 })).toThrow('序列号')
    expect(() => getSnowflakeRange(1700086400000, 1700000000000)).toThrow('结束时间')
  })

  it('renders presets, sample batch decoding, current-time generation, bit breakdown, range lookup, and clear', () => {
    snowflakeParser.render(root)
    expect(root.classList.contains('tool-wide')).toBe(true)

    // Initial range calculation is populated
    expect(root.querySelectorAll('.inline-result')).toHaveLength(3)

    // Sample data populates 3 rows & bit visualization
    findButton('示例数据').click()
    const rows = root.querySelectorAll('.result-table tbody tr')
    expect(rows).toHaveLength(3)
    expect(root.querySelectorAll('code').length).toBeGreaterThanOrEqual(5)

    // Click second row to inspect its bits
    rows[1].click()
    expect(root.querySelector('.stats-row').textContent).toContain(rows[1].querySelector('td').textContent)

    // Switch preset to Discord & custom epoch edit
    root.querySelector('[data-value="discord"]').click()
    const epochInput = root.querySelector('input[type="text"]')
    expect(epochInput.value).toBe('1420070400000')
    epochInput.value = '1577836800000'
    epochInput.dispatchEvent(new Event('input'))
    expect(root.querySelector('[data-value="custom"]').getAttribute('aria-checked')).toBe('true')

    // Generate current-time ID & recent 24h range lookup
    findButton('生成当前时间雪花 ID').click()
    expect(root.querySelectorAll('.result-table tbody tr')).toHaveLength(1)
    findButton('最近 24 小时').click()
    expect(root.querySelectorAll('.inline-result')).toHaveLength(3)

    // Invalid ID shows error
    const ta = root.querySelector('textarea')
    ta.value = 'not-a-snowflake'
    ta.dispatchEvent(new Event('input'))
    expect(root.querySelector('.error-text').textContent).toContain('无效')

    // Clear resets input & table
    findButton('清空').click()
    expect(ta.value).toBe('')
    expect(root.querySelector('.result-table')).toBeNull()
  })
})
