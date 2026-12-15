import {
  createCopyButton,
  createElement,
  createSection,
  createSegmentedGroup,
  createTableScroll
} from '../../utils/dom.js'

const SAMPLE_CURL = `curl -X POST 'https://api.example.com/v2/orders?env=prod&notify=true' \\
  -H 'Content-Type: application/json' \\
  -H 'Authorization: Bearer tok_demo_9f8a7b6c' \\
  -H 'X-Request-Id: req-20261215-01' \\
  -b 'session_id=abc123; locale=zh-CN' \\
  -d '{"orderId":"ORD-2026-001","items":[{"sku":"PRO-1","qty":2}],"amount":199.5}' \\
  -L`

const TARGET_LANGUAGES = [
  { value: 'fetch', label: 'JavaScript fetch' },
  { value: 'axios', label: 'Axios' },
  { value: 'python', label: 'Python requests' },
  { value: 'go', label: 'Go net/http' }
]

const BOOLEAN_FLAGS = new Set([
  '-L', '--location',
  '-k', '--insecure',
  '--compressed',
  '-G', '--get',
  '-I', '--head',
  '-s', '--silent',
  '-S', '--show-error',
  '-v', '--verbose',
  '-i', '--include',
  '-f', '--fail',
  '-N', '--no-buffer',
  '-g', '--globoff',
  '--http1.1', '--http2', '--http3',
  '--raw', '--tr-encoding', '--tcp-nodelay'
])

const IGNORED_VALUE_FLAGS = new Set([
  '-o', '--output',
  '-m', '--max-time',
  '--connect-timeout',
  '-x', '--proxy',
  '--retry',
  '--retry-delay',
  '-w', '--write-out',
  '-c', '--cookie-jar',
  '--resolve',
  '--cacert',
  '--cert',
  '--key',
  '--interface',
  '--max-redirs'
])

const VALUE_SHORT_FLAGS = new Set(['X', 'H', 'd', 'u', 'b', 'A', 'e', 'F', 'o', 'm', 'x', 'w', 'c'])

function decodeAnsiC(str, startIndex) {
  let out = ''
  let i = startIndex
  while (i < str.length) {
    const ch = str[i]
    if (ch === '\'') return { value: out, nextIndex: i + 1 }
    if (ch === '\\' && i + 1 < str.length) {
      const next = str[i + 1]
      if (next === 'n') { out += '\n'; i += 2; continue }
      if (next === 'r') { out += '\r'; i += 2; continue }
      if (next === 't') { out += '\t'; i += 2; continue }
      if (next === '\\' || next === '\'' || next === '"') { out += next; i += 2; continue }
      if (next === 'x' && i + 3 < str.length && /^[0-9a-fA-F]{2}$/.test(str.slice(i + 2, i + 4))) {
        out += String.fromCharCode(parseInt(str.slice(i + 2, i + 4), 16))
        i += 4
        continue
      }
      out += next
      i += 2
      continue
    }
    out += ch
    i += 1
  }
  throw new Error('未闭合的 $\'...\' 字符串引号')
}

export function tokenizeShell(command) {
  if (typeof command !== 'string') throw new Error('cURL 命令必须是字符串')
  const normalized = command.replace(/\r\n/g, '\n')
  const tokens = []
  let current = ''
  let hasToken = false
  let i = 0

  while (i < normalized.length) {
    const ch = normalized[i]

    if (ch === '\\' && normalized[i + 1] === '\n') {
      i += 2
      continue
    }

    if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push(current)
        current = ''
        hasToken = false
      }
      i += 1
      continue
    }

    if (ch === '$' && normalized[i + 1] === '\'') {
      hasToken = true
      const decoded = decodeAnsiC(normalized, i + 2)
      current += decoded.value
      i = decoded.nextIndex
      continue
    }

    if (ch === '\'') {
      hasToken = true
      i += 1
      let closed = false
      while (i < normalized.length) {
        if (normalized[i] === '\'') {
          closed = true
          i += 1
          break
        }
        current += normalized[i]
        i += 1
      }
      if (!closed) throw new Error('未闭合的单引号')
      continue
    }

    if (ch === '"') {
      hasToken = true
      i += 1
      let closed = false
      while (i < normalized.length) {
        const inner = normalized[i]
        if (inner === '"') {
          closed = true
          i += 1
          break
        }
        if (inner === '\\' && i + 1 < normalized.length) {
          const next = normalized[i + 1]
          if (next === '\n') {
            i += 2
            continue
          }
          if (next === '"' || next === '\\' || next === '$' || next === '`') {
            current += next
            i += 2
            continue
          }
        }
        current += inner
        i += 1
      }
      if (!closed) throw new Error('未闭合的双引号')
      continue
    }

    if (ch === '\\' && i + 1 < normalized.length) {
      hasToken = true
      current += normalized[i + 1]
      i += 2
      continue
    }

    hasToken = true
    current += ch
    i += 1
  }

  if (hasToken) tokens.push(current)
  return tokens
}

function parseCookiesString(raw) {
  const cookies = {}
  if (!raw) return cookies
  for (const segment of String(raw).split(';')) {
    const trimmed = segment.trim()
    if (!trimmed) continue
    const eqIndex = trimmed.indexOf('=')
    if (eqIndex < 0) {
      cookies[trimmed] = ''
    } else {
      const name = trimmed.slice(0, eqIndex).trim()
      const value = trimmed.slice(eqIndex + 1).trim()
      if (name) cookies[name] = value
    }
  }
  return cookies
}

function parseQueryParamsFromUrl(rawUrl) {
  const queryParams = {}
  try {
    const parsed = new URL(rawUrl)
    for (const [key, value] of parsed.searchParams.entries()) {
      if (Object.hasOwn(queryParams, key)) {
        queryParams[key] = Array.isArray(queryParams[key])
          ? [...queryParams[key], value]
          : [queryParams[key], value]
      } else {
        queryParams[key] = value
      }
    }
  } catch {
    const qIndex = rawUrl.indexOf('?')
    if (qIndex >= 0) {
      const search = new URLSearchParams(rawUrl.slice(qIndex + 1).split('#')[0])
      for (const [key, value] of search.entries()) {
        if (Object.hasOwn(queryParams, key)) {
          queryParams[key] = Array.isArray(queryParams[key])
            ? [...queryParams[key], value]
            : [queryParams[key], value]
        } else {
          queryParams[key] = value
        }
      }
    }
  }
  return queryParams
}

function encodeDataUrlencode(value) {
  const eqIndex = value.indexOf('=')
  if (eqIndex >= 0) {
    const key = value.slice(0, eqIndex)
    const val = value.slice(eqIndex + 1)
    return key ? `${encodeURIComponent(key)}=${encodeURIComponent(val)}` : encodeURIComponent(val)
  }
  return encodeURIComponent(value)
}

function findHeaderKey(headers, targetLower) {
  return Object.keys(headers).find(k => k.toLowerCase() === targetLower) || null
}

function expandShortFlags(tokens) {
  const expanded = []
  for (const token of tokens) {
    if (token.startsWith('--') || !token.startsWith('-') || token.length <= 2) {
      expanded.push(token)
      continue
    }
    const first = token[1]
    if (VALUE_SHORT_FLAGS.has(first)) {
      expanded.push(`-${first}`, token.slice(2))
      continue
    }
    const chars = token.slice(1)
    let split = false
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i]
      if (VALUE_SHORT_FLAGS.has(ch)) {
        for (let j = 0; j < i; j++) expanded.push(`-${chars[j]}`)
        expanded.push(`-${ch}`)
        const rest = chars.slice(i + 1)
        if (rest) expanded.push(rest)
        split = true
        break
      }
    }
    if (!split) {
      if ([...chars].every(ch => BOOLEAN_FLAGS.has(`-${ch}`))) {
        for (const ch of chars) expanded.push(`-${ch}`)
      } else {
        expanded.push(token)
      }
    }
  }
  return expanded
}

export function parseCurl(command) {
  const raw = String(command ?? '').trim()
  if (!raw) throw new Error('请输入 cURL 命令')

  const rawTokens = tokenizeShell(raw)
  if (!rawTokens.length) throw new Error('请输入有效的 cURL 命令')

  let start = 0
  if (/^curl(?:\.exe)?$/i.test(rawTokens[0])) start = 1
  const tokens = expandShortFlags(rawTokens.slice(start))
  if (!tokens.length) throw new Error('未在 cURL 命令中找到请求参数')

  let method = 'GET'
  let explicitMethod = false
  let url = ''
  const headers = {}
  const dataParts = []
  const formFields = []
  let auth = null
  const cookies = {}
  const flags = {
    get: false,
    followRedirects: false,
    insecure: false,
    compressed: false,
    isForm: false,
    formFields: []
  }

  const nextValue = (index, flag) => {
    if (index + 1 >= tokens.length) throw new Error(`参数 ${flag} 缺少值`)
    return tokens[index + 1]
  }

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]

    if (token === '--') {
      if (!url && i + 1 < tokens.length) url = tokens[i + 1]
      break
    }

    if (token === '-X' || token === '--request') {
      method = nextValue(i, token).toUpperCase()
      explicitMethod = true
      i += 1
      continue
    }
    if (token.startsWith('--request=')) {
      method = token.slice('--request='.length).toUpperCase()
      explicitMethod = true
      continue
    }

    if (token === '-H' || token === '--header') {
      const headerLine = nextValue(i, token)
      i += 1
      const colon = headerLine.indexOf(':')
      if (colon > 0) {
        const name = headerLine.slice(0, colon).trim()
        const value = headerLine.slice(colon + 1).trim()
        if (name.toLowerCase() === 'cookie') {
          Object.assign(cookies, parseCookiesString(value))
        }
        headers[name] = value
      }
      continue
    }
    if (token.startsWith('--header=')) {
      const headerLine = token.slice('--header='.length)
      const colon = headerLine.indexOf(':')
      if (colon > 0) {
        const name = headerLine.slice(0, colon).trim()
        const value = headerLine.slice(colon + 1).trim()
        if (name.toLowerCase() === 'cookie') {
          Object.assign(cookies, parseCookiesString(value))
        }
        headers[name] = value
      }
      continue
    }

    if (
      token === '-d' ||
      token === '--data' ||
      token === '--data-raw' ||
      token === '--data-binary' ||
      token === '--data-ascii'
    ) {
      dataParts.push(nextValue(i, token))
      i += 1
      continue
    }
    if (/^--data(?:-(?:raw|binary|ascii))?=/.test(token)) {
      dataParts.push(token.slice(token.indexOf('=') + 1))
      continue
    }

    if (token === '--data-urlencode') {
      dataParts.push(encodeDataUrlencode(nextValue(i, token)))
      i += 1
      continue
    }
    if (token.startsWith('--data-urlencode=')) {
      dataParts.push(encodeDataUrlencode(token.slice('--data-urlencode='.length)))
      continue
    }

    if (token === '-F' || token === '--form' || token === '--form-string') {
      const entry = nextValue(i, token)
      i += 1
      const eq = entry.indexOf('=')
      if (eq > 0) {
        formFields.push({ name: entry.slice(0, eq), value: entry.slice(eq + 1) })
      } else {
        formFields.push({ name: entry, value: '' })
      }
      flags.isForm = true
      continue
    }

    if (token === '-u' || token === '--user') {
      const cred = nextValue(i, token)
      i += 1
      const colon = cred.indexOf(':')
      auth = colon >= 0
        ? { username: cred.slice(0, colon), password: cred.slice(colon + 1) }
        : { username: cred, password: '' }
      continue
    }
    if (token.startsWith('--user=')) {
      const cred = token.slice('--user='.length)
      const colon = cred.indexOf(':')
      auth = colon >= 0
        ? { username: cred.slice(0, colon), password: cred.slice(colon + 1) }
        : { username: cred, password: '' }
      continue
    }

    if (token === '-b' || token === '--cookie') {
      Object.assign(cookies, parseCookiesString(nextValue(i, token)))
      i += 1
      continue
    }
    if (token.startsWith('--cookie=')) {
      Object.assign(cookies, parseCookiesString(token.slice('--cookie='.length)))
      continue
    }

    if (token === '-A' || token === '--user-agent') {
      headers['User-Agent'] = nextValue(i, token)
      i += 1
      continue
    }
    if (token.startsWith('--user-agent=')) {
      headers['User-Agent'] = token.slice('--user-agent='.length)
      continue
    }

    if (token === '-e' || token === '--referer') {
      headers.Referer = nextValue(i, token)
      i += 1
      continue
    }

    if (token === '--url') {
      url = nextValue(i, token)
      i += 1
      continue
    }
    if (token.startsWith('--url=')) {
      url = token.slice('--url='.length)
      continue
    }

    if (token === '-G' || token === '--get') {
      flags.get = true
      continue
    }
    if (token === '-L' || token === '--location') {
      flags.followRedirects = true
      continue
    }
    if (token === '-k' || token === '--insecure') {
      flags.insecure = true
      continue
    }
    if (token === '--compressed') {
      flags.compressed = true
      continue
    }
    if (token === '-I' || token === '--head') {
      if (!explicitMethod) method = 'HEAD'
      continue
    }

    if (BOOLEAN_FLAGS.has(token)) continue
    if (IGNORED_VALUE_FLAGS.has(token)) {
      i += 1
      continue
    }
    if (token.startsWith('--') && token.includes('=')) continue
    if (token.startsWith('-')) continue

    if (!url) url = token
  }

  if (!url) throw new Error('未在 cURL 命令中找到请求 URL')

  let body = null
  if (flags.get && dataParts.length > 0) {
    const queryAppend = dataParts.join('&')
    const hashIdx = url.indexOf('#')
    const basePart = hashIdx >= 0 ? url.slice(0, hashIdx) : url
    const hashPart = hashIdx >= 0 ? url.slice(hashIdx) : ''
    const sep = basePart.includes('?') ? '&' : '?'
    url = `${basePart}${sep}${queryAppend}${hashPart}`
  } else if (dataParts.length > 0) {
    body = dataParts.join('&')
    if (!explicitMethod) method = 'POST'
  } else if (formFields.length > 0) {
    flags.formFields = formFields
    if (!explicitMethod) method = 'POST'
  }

  const queryParams = parseQueryParamsFromUrl(url)

  return {
    method,
    url,
    headers,
    body,
    auth,
    cookies,
    flags,
    queryParams
  }
}

function tryParseJson(text) {
  if (typeof text !== 'string') return { ok: false, value: null }
  const trimmed = text.trim()
  if (!trimmed || (!trimmed.startsWith('{') && !trimmed.startsWith('['))) {
    return { ok: false, value: null }
  }
  try {
    return { ok: true, value: JSON.parse(trimmed) }
  } catch {
    return { ok: false, value: null }
  }
}

function buildEffectiveHeaders(parsed, { includeAuth = true, includeCookie = true } = {}) {
  const headers = { ...parsed.headers }
  if (includeCookie && Object.keys(parsed.cookies).length > 0 && !findHeaderKey(headers, 'cookie')) {
    headers.Cookie = Object.entries(parsed.cookies)
      .map(([k, v]) => (v === '' ? k : `${k}=${v}`))
      .join('; ')
  }
  if (includeAuth && parsed.auth && !findHeaderKey(headers, 'authorization')) {
    const rawCred = `${parsed.auth.username}:${parsed.auth.password}`
    const encoded = typeof btoa === 'function' ? btoa(rawCred) : rawCred
    headers.Authorization = `Basic ${encoded}`
  }
  return headers
}

function indentLines(text, spaces) {
  const pad = ' '.repeat(spaces)
  return text
    .split('\n')
    .map((line, idx) => (idx === 0 ? line : `${pad}${line}`))
    .join('\n')
}

function jsString(value) {
  return JSON.stringify(String(value))
}

function pyString(value) {
  return JSON.stringify(String(value))
}

function toPythonLiteral(value, indent = 0) {
  const pad = ' '.repeat(indent)
  const innerPad = ' '.repeat(indent + 2)
  if (value === null) return 'None'
  if (typeof value === 'boolean') return value ? 'True' : 'False'
  if (typeof value === 'number') return String(value)
  if (typeof value === 'string') return pyString(value)
  if (Array.isArray(value)) {
    if (!value.length) return '[]'
    const items = value.map(item => `${innerPad}${toPythonLiteral(item, indent + 2)}`)
    return `[\n${items.join(',\n')}\n${pad}]`
  }
  const entries = Object.entries(value)
  if (!entries.length) return '{}'
  const lines = entries.map(([k, v]) => `${innerPad}${pyString(k)}: ${toPythonLiteral(v, indent + 2)}`)
  return `{\n${lines.join(',\n')}\n${pad}}`
}

function splitBaseUrlAndParams(rawUrl) {
  try {
    const parsed = new URL(rawUrl)
    const params = {}
    let count = 0
    for (const [k, v] of parsed.searchParams.entries()) {
      count += 1
      if (Object.hasOwn(params, k)) {
        params[k] = Array.isArray(params[k]) ? [...params[k], v] : [params[k], v]
      } else {
        params[k] = v
      }
    }
    if (!count) return { baseUrl: rawUrl, params: null }
    parsed.search = ''
    return { baseUrl: parsed.toString(), params }
  } catch {
    return { baseUrl: rawUrl, params: null }
  }
}

export function generateFetch(parsed) {
  const lines = []
  const headers = buildEffectiveHeaders(parsed, { includeAuth: true, includeCookie: true })
  const hasForm = parsed.flags?.isForm && parsed.flags.formFields?.length > 0
  const jsonBody = tryParseJson(parsed.body)

  if (parsed.flags?.insecure) {
    lines.push('// 注意：浏览器 fetch 不支持跳过 TLS 证书校验（-k/--insecure），请在受信任环境或 Node.js 中配置')
  }

  if (hasForm) {
    lines.push('const formData = new FormData()')
    for (const field of parsed.flags.formFields) {
      lines.push(`formData.append(${jsString(field.name)}, ${jsString(field.value)})`)
    }
    lines.push('')
  }

  const optionsEntries = []
  optionsEntries.push(`  method: ${jsString(parsed.method)}`)

  const headerKeys = Object.keys(headers)
  if (headerKeys.length > 0) {
    const formattedHeaders = indentLines(JSON.stringify(headers, null, 2), 2)
    optionsEntries.push(`  headers: ${formattedHeaders}`)
  }

  if (hasForm) {
    optionsEntries.push('  body: formData')
  } else if (parsed.body !== null) {
    if (jsonBody.ok) {
      optionsEntries.push(`  body: JSON.stringify(${indentLines(JSON.stringify(jsonBody.value, null, 2), 2)})`)
    } else {
      optionsEntries.push(`  body: ${jsString(parsed.body)}`)
    }
  }

  if (parsed.flags?.followRedirects) {
    optionsEntries.push('  redirect: "follow"')
  }

  lines.push(`const response = await fetch(${jsString(parsed.url)}, {`)
  lines.push(optionsEntries.join(',\n'))
  lines.push('})')
  lines.push('')
  const contentTypeKey = findHeaderKey(headers, 'content-type')
  const acceptKey = findHeaderKey(headers, 'accept')
  const expectsJson =
    (contentTypeKey && /json/i.test(headers[contentTypeKey])) ||
    (acceptKey && /json/i.test(headers[acceptKey])) ||
    jsonBody.ok
  lines.push(expectsJson ? 'const data = await response.json()' : 'const data = await response.text()')
  lines.push('console.log(response.status, data)')
  return lines.join('\n')
}

export function generateAxios(parsed) {
  const lines = ["import axios from 'axios'"]
  const hasForm = parsed.flags?.isForm && parsed.flags.formFields?.length > 0
  const headers = buildEffectiveHeaders(parsed, { includeAuth: false, includeCookie: true })
  const jsonBody = tryParseJson(parsed.body)
  const { baseUrl, params } = splitBaseUrlAndParams(parsed.url)

  if (parsed.flags?.insecure) {
    lines.push("import https from 'node:https'")
  }
  lines.push('')

  if (hasForm) {
    lines.push('const formData = new FormData()')
    for (const field of parsed.flags.formFields) {
      lines.push(`formData.append(${jsString(field.name)}, ${jsString(field.value)})`)
    }
    lines.push('')
  }

  const configEntries = [
    `  method: ${jsString(parsed.method.toLowerCase())}`,
    `  url: ${jsString(baseUrl)}`
  ]

  if (params) {
    configEntries.push(`  params: ${indentLines(JSON.stringify(params, null, 2), 2)}`)
  }

  if (Object.keys(headers).length > 0) {
    configEntries.push(`  headers: ${indentLines(JSON.stringify(headers, null, 2), 2)}`)
  }

  if (parsed.auth) {
    configEntries.push(`  auth: ${indentLines(JSON.stringify(parsed.auth, null, 2), 2)}`)
  }

  if (hasForm) {
    configEntries.push('  data: formData')
  } else if (parsed.body !== null) {
    if (jsonBody.ok) {
      configEntries.push(`  data: ${indentLines(JSON.stringify(jsonBody.value, null, 2), 2)}`)
    } else {
      configEntries.push(`  data: ${jsString(parsed.body)}`)
    }
  }

  if (parsed.flags?.insecure) {
    configEntries.push('  httpsAgent: new https.Agent({ rejectUnauthorized: false })')
  }

  lines.push('const response = await axios({')
  lines.push(configEntries.join(',\n'))
  lines.push('})')
  lines.push('')
  lines.push('console.log(response.status, response.data)')
  return lines.join('\n')
}

export function generatePythonRequests(parsed) {
  const lines = ['import requests', '']
  const { baseUrl, params } = splitBaseUrlAndParams(parsed.url)
  const headers = { ...parsed.headers }
  const cookieHeaderKey = findHeaderKey(headers, 'cookie')
  const hasCookies = Object.keys(parsed.cookies).length > 0
  if (hasCookies && cookieHeaderKey) {
    delete headers[cookieHeaderKey]
  }
  const hasForm = parsed.flags?.isForm && parsed.flags.formFields?.length > 0
  const jsonBody = tryParseJson(parsed.body)

  lines.push(`url = ${pyString(baseUrl)}`)

  const callArgs = ['url']

  if (params) {
    lines.push(`params = ${toPythonLiteral(params)}`)
    callArgs.push('params=params')
  }

  if (Object.keys(headers).length > 0) {
    lines.push(`headers = ${toPythonLiteral(headers)}`)
    callArgs.push('headers=headers')
  }

  if (hasCookies) {
    lines.push(`cookies = ${toPythonLiteral(parsed.cookies)}`)
    callArgs.push('cookies=cookies')
  }

  if (parsed.auth) {
    callArgs.push(`auth=(${pyString(parsed.auth.username)}, ${pyString(parsed.auth.password)})`)
  }

  if (hasForm) {
    const formObj = {}
    for (const field of parsed.flags.formFields) {
      formObj[field.name] = field.value
    }
    lines.push(`files = ${toPythonLiteral(formObj)}`)
    callArgs.push('files=files')
  } else if (parsed.body !== null) {
    if (jsonBody.ok) {
      lines.push(`payload = ${toPythonLiteral(jsonBody.value)}`)
      callArgs.push('json=payload')
    } else {
      lines.push(`payload = ${pyString(parsed.body)}`)
      callArgs.push('data=payload')
    }
  }

  if (parsed.flags?.followRedirects) {
    callArgs.push('allow_redirects=True')
  }
  if (parsed.flags?.insecure) {
    callArgs.push('verify=False')
  }

  const standardMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])
  lines.push('')
  if (standardMethods.has(parsed.method)) {
    lines.push(`response = requests.${parsed.method.toLowerCase()}(`)
    lines.push(`  ${callArgs.join(',\n  ')}`)
    lines.push(')')
  } else {
    lines.push('response = requests.request(')
    lines.push(`  ${pyString(parsed.method)},`)
    lines.push(`  ${callArgs.join(',\n  ')}`)
    lines.push(')')
  }
  lines.push('print(response.status_code, response.text)')
  return lines.join('\n')
}

export function generateGoHttp(parsed) {
  const headers = buildEffectiveHeaders(parsed, { includeAuth: false, includeCookie: true })
  const hasForm = parsed.flags?.isForm && parsed.flags.formFields?.length > 0
  const hasBody = parsed.body !== null || hasForm
  const imports = ['fmt', 'io', 'net/http']
  if (hasBody) imports.push('strings')
  if (parsed.flags?.insecure) imports.push('crypto/tls')
  imports.sort()

  const lines = [
    'package main',
    '',
    'import (',
    ...imports.map(pkg => `\t${jsString(pkg)}`),
    ')',
    '',
    'func main() {'
  ]

  let bodyExpr = 'nil'
  if (hasForm) {
    const encoded = parsed.flags.formFields
      .map(f => `${encodeURIComponent(f.name)}=${encodeURIComponent(f.value)}`)
      .join('&')
    lines.push(`\tbody := strings.NewReader(${jsString(encoded)})`)
    bodyExpr = 'body'
  } else if (parsed.body !== null) {
    lines.push(`\tbody := strings.NewReader(${jsString(parsed.body)})`)
    bodyExpr = 'body'
  }

  lines.push(`\treq, err := http.NewRequest(${jsString(parsed.method)}, ${jsString(parsed.url)}, ${bodyExpr})`)
  lines.push('\tif err != nil {')
  lines.push('\t\tpanic(err)')
  lines.push('\t}')

  for (const [key, value] of Object.entries(headers)) {
    lines.push(`\treq.Header.Set(${jsString(key)}, ${jsString(value)})`)
  }

  if (parsed.auth) {
    lines.push(`\treq.SetBasicAuth(${jsString(parsed.auth.username)}, ${jsString(parsed.auth.password)})`)
  }

  lines.push('')
  if (parsed.flags?.insecure) {
    lines.push('\tclient := &http.Client{')
    lines.push('\t\tTransport: &http.Transport{')
    lines.push('\t\t\tTLSClientConfig: &tls.Config{InsecureSkipVerify: true},')
    lines.push('\t\t},')
    lines.push('\t}')
  } else {
    lines.push('\tclient := &http.Client{}')
  }

  lines.push('\tresp, err := client.Do(req)')
  lines.push('\tif err != nil {')
  lines.push('\t\tpanic(err)')
  lines.push('\t}')
  lines.push('\tdefer resp.Body.Close()')
  lines.push('')
  lines.push('\trespBody, err := io.ReadAll(resp.Body)')
  lines.push('\tif err != nil {')
  lines.push('\t\tpanic(err)')
  lines.push('\t}')
  lines.push('\tfmt.Println(resp.StatusCode, string(respBody))')
  lines.push('}')
  return lines.join('\n')
}

const GENERATORS = {
  fetch: generateFetch,
  axios: generateAxios,
  python: generatePythonRequests,
  go: generateGoHttp
}

export default {
  render(container) {
    let currentLang = 'fetch'

    const langSelector = createSegmentedGroup(
      TARGET_LANGUAGES,
      value => {
        currentLang = value
        convert()
      },
      { label: '目标代码语言' }
    )

    const inputTextarea = createElement('textarea', {
      className: 'textarea large',
      rows: 10,
      'aria-label': '输入 cURL 命令',
      placeholder: "粘贴 cURL 命令，例如：\ncurl -X POST 'https://api.example.com/users' -H 'Content-Type: application/json' -d '{\"name\":\"Alice\"}'"
    })

    const errorEl = createElement('div', { className: 'error-text' })

    const outputTextarea = createElement('textarea', {
      className: 'textarea large',
      rows: 14,
      readOnly: true,
      'aria-label': '生成的代码',
      placeholder: '生成的代码将在这里显示…'
    })

    const breakdownBody = createElement('div', { className: 'tool-stack' })

    const renderBreakdown = parsed => {
      breakdownBody.replaceChildren()
      if (!parsed) return

      const headerEntries = Object.entries(parsed.headers)
      const cookieEntries = Object.entries(parsed.cookies)
      const queryEntries = Object.entries(parsed.queryParams)
      const activeFlags = [
        parsed.flags.get && '-G (Query 模式)',
        parsed.flags.followRedirects && '-L (跟随重定向)',
        parsed.flags.insecure && '-k (跳过 TLS 校验)',
        parsed.flags.compressed && '--compressed',
        parsed.flags.isForm && `-F (表单 ${parsed.flags.formFields.length} 项)`
      ].filter(Boolean)

      const statsRow = createElement('div', { className: 'stats-row' }, [
        createElement('div', { className: 'stat-item' }, [
          createElement('span', { className: 'stat-label', textContent: '请求方法' }),
          createElement('span', { className: 'stat-value', textContent: parsed.method })
        ]),
        createElement('div', { className: 'stat-item' }, [
          createElement('span', { className: 'stat-label', textContent: '请求头' }),
          createElement('span', { className: 'stat-value', textContent: `${headerEntries.length} 项` })
        ]),
        createElement('div', { className: 'stat-item' }, [
          createElement('span', { className: 'stat-label', textContent: 'Query 参数' }),
          createElement('span', { className: 'stat-value', textContent: `${queryEntries.length} 项` })
        ]),
        createElement('div', { className: 'stat-item' }, [
          createElement('span', { className: 'stat-label', textContent: 'Cookies' }),
          createElement('span', { className: 'stat-value', textContent: `${cookieEntries.length} 项` })
        ])
      ])

      const table = createElement('table', { className: 'result-table' })
      const tbody = createElement('tbody')

      const appendRow = (label, value) => {
        tbody.appendChild(
          createElement('tr', {}, [
            createElement('th', { textContent: label }),
            createElement('td', { textContent: value })
          ])
        )
      }

      appendRow('目标 URL', parsed.url)
      if (parsed.auth) {
        appendRow('Basic Auth', `${parsed.auth.username}:${parsed.auth.password ? '••••••' : '(空密码)'}`)
      }
      if (headerEntries.length > 0) {
        appendRow('Headers', headerEntries.map(([k, v]) => `${k}: ${v}`).join('\n'))
      }
      if (cookieEntries.length > 0) {
        appendRow('Cookies', cookieEntries.map(([k, v]) => `${k}=${v}`).join('; '))
      }
      if (parsed.body !== null) {
        const preview = parsed.body.length > 240 ? `${parsed.body.slice(0, 240)}…` : parsed.body
        appendRow('Body 预览', preview)
      } else if (parsed.flags.isForm && parsed.flags.formFields.length > 0) {
        appendRow('表单字段', parsed.flags.formFields.map(f => `${f.name}=${f.value}`).join(', '))
      }
      if (activeFlags.length > 0) {
        appendRow('已识别标志', activeFlags.join(' · '))
      }

      table.appendChild(tbody)
      breakdownBody.append(statsRow, table)
      createTableScroll(table, 'cURL 请求解析详情')
    }

    const convert = () => {
      errorEl.textContent = ''
      const raw = inputTextarea.value.trim()
      if (!raw) {
        outputTextarea.value = ''
        renderBreakdown(null)
        return
      }
      try {
        const parsed = parseCurl(raw)
        const generator = GENERATORS[currentLang] || generateFetch
        outputTextarea.value = generator(parsed)
        renderBreakdown(parsed)
      } catch (err) {
        outputTextarea.value = ''
        renderBreakdown(null)
        errorEl.textContent = err instanceof Error ? err.message : String(err)
      }
    }

    const sampleBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '示例数据',
      onClick: () => {
        inputTextarea.value = SAMPLE_CURL
        convert()
      }
    })

    const clearBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '清空',
      onClick: () => {
        inputTextarea.value = ''
        outputTextarea.value = ''
        errorEl.textContent = ''
        renderBreakdown(null)
      }
    })

    inputTextarea.addEventListener('input', convert)

    const inputWrap = createElement('div', { className: 'tool-stack' }, [inputTextarea, errorEl])

    container.append(
      langSelector,
      createSection('输入 cURL 命令', inputWrap, [sampleBtn, clearBtn]),
      createSection('生成代码', outputTextarea, [createCopyButton(() => outputTextarea.value)]),
      createSection('请求解析摘要', breakdownBody)
    )
  }
}
