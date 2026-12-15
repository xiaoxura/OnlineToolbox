import { parse as parseToml } from 'smol-toml'
import {
  createCopyButton,
  createElement,
  createSection,
  createSegmentedGroup,
  createTableScroll
} from '../../utils/dom.js'

export const MCP_CLIENTS = {
  claude: {
    id: 'claude',
    label: 'Claude Desktop',
    format: 'json',
    rootKey: 'mcpServers',
    filePath: 'claude_desktop_config.json'
  },
  cursor: {
    id: 'cursor',
    label: 'Cursor',
    format: 'json',
    rootKey: 'mcpServers',
    filePath: '.cursor/mcp.json'
  },
  vscode: {
    id: 'vscode',
    label: 'VS Code',
    format: 'json',
    rootKey: 'servers',
    filePath: '.vscode/mcp.json'
  },
  codex: {
    id: 'codex',
    label: 'Codex TOML',
    format: 'toml',
    rootKey: 'mcp_servers',
    filePath: '~/.codex/config.toml'
  }
}

const CLIENT_OPTIONS = Object.values(MCP_CLIENTS).map(client => ({
  value: client.id,
  label: client.label
}))

const SECRET_KEY_PATTERN = /key|token|secret|pass|auth/i
const PLACEHOLDER_VALUE_PATTERN =
  /^\$\{[^}]+\}$|^\$[A-Z0-9_]+$|^\*+$|^<[^>]+>$|^your[-_]|^replace[-_]|^changeme$|^example/i
const INLINE_SECRET_PATTERN =
  /(?:ghp_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|sk-[A-Za-z0-9_-]{10,}|xox[baprs]-[A-Za-z0-9-]{10,}|[a-z]+:\/\/[^:\s/]+:[^@\s/]+@)/i

const PRESET_TEMPLATES = {
  filesystem: {
    label: 'Filesystem',
    server: {
      name: 'filesystem',
      transport: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-filesystem', '/workspace'],
      url: '',
      headers: {},
      env: {}
    }
  },
  github: {
    label: 'GitHub',
    server: {
      name: 'github',
      transport: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-github'],
      url: '',
      headers: {},
      env: {
        GITHUB_PERSONAL_ACCESS_TOKEN: 'ghp_exampleTokenValue123456'
      }
    }
  },
  postgres: {
    label: 'Postgres',
    server: {
      name: 'postgres',
      transport: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-postgres', 'postgresql://readonly:devpass@localhost:5432/appdb'],
      url: '',
      headers: {},
      env: {
        PGPASSWORD: 'dev_secret_password'
      }
    }
  },
  fetch: {
    label: 'Fetch HTTP',
    server: {
      name: 'fetch-remote',
      transport: 'http',
      command: '',
      args: [],
      url: 'https://mcp.example.com/mcp',
      headers: {
        Authorization: 'Bearer sk-example-live-token-987654'
      },
      env: {}
    }
  }
}

const SAMPLE_CONFIG = JSON.stringify(
  {
    mcpServers: {
      filesystem: {
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-filesystem', '/workspace']
      },
      github: {
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-github'],
        env: {
          GITHUB_PERSONAL_ACCESS_TOKEN: 'ghp_exampleTokenValue123456',
          GITHUB_API_URL: 'https://api.github.com'
        }
      },
      'docs-remote': {
        type: 'http',
        url: 'https://mcp.example.com/mcp',
        headers: {
          Authorization: 'Bearer sk-example-live-token-987654',
          'X-Client-Name': 'local-workbench'
        }
      }
    }
  },
  null,
  2
)

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function toStringRecord(record) {
  if (!isPlainObject(record)) return {}
  const result = {}
  for (const [key, value] of Object.entries(record)) {
    const cleanKey = String(key).trim()
    if (!cleanKey) continue
    result[cleanKey] = value === undefined || value === null ? '' : String(value)
  }
  return result
}

function normalizeTransport(rawType, command, url) {
  const lowered = typeof rawType === 'string' ? rawType.trim().toLowerCase() : ''
  if (lowered === 'stdio') return 'stdio'
  if (lowered === 'sse') return 'sse'
  if (lowered === 'http' || lowered === 'streamable-http' || lowered === 'streamable_http' || lowered === 'streamablehttp') {
    return 'http'
  }
  if (url && !command) {
    return /(?:^|\/)sse(?:[/?#]|$)/i.test(url) ? 'sse' : 'http'
  }
  return 'stdio'
}

function normalizeArgs(rawArgs) {
  if (Array.isArray(rawArgs)) return rawArgs.map(item => String(item))
  if (typeof rawArgs === 'string' && rawArgs.trim()) return rawArgs.trim().split(/\s+/)
  return []
}

function normalizeServerEntry(name, entry) {
  const source = isPlainObject(entry) ? entry : {}
  const command = typeof source.command === 'string' ? source.command.trim() : ''
  const url = typeof source.url === 'string'
    ? source.url.trim()
    : typeof source.serverUrl === 'string'
      ? source.serverUrl.trim()
      : ''
  const transport = normalizeTransport(source.type || source.transport, command, url)
  const args = normalizeArgs(source.args)
  const env = toStringRecord(source.env)
  const headers = toStringRecord(source.headers || source.http_headers)
  return {
    name: String(name ?? '').trim(),
    transport,
    command,
    args,
    url,
    headers,
    env
  }
}

function toEnvPlaceholder(key) {
  const normalized = String(key)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return `\${${normalized || 'SECRET'}}`
}

function isPlaceholderValue(value) {
  const trimmed = String(value ?? '').trim()
  if (!trimmed) return true
  const withoutBearer = trimmed.replace(/^(?:Bearer|Basic|Token)\s+/i, '').trim()
  if (!withoutBearer) return true
  return PLACEHOLDER_VALUE_PATTERN.test(trimmed) || PLACEHOLDER_VALUE_PATTERN.test(withoutBearer)
}

function maskEnvValue(key, value) {
  if (!SECRET_KEY_PATTERN.test(key) || isPlaceholderValue(value)) return value
  return toEnvPlaceholder(key)
}

function maskHeaderValue(key, value) {
  if (!SECRET_KEY_PATTERN.test(key) || isPlaceholderValue(value)) return value
  const schemeMatch = /^(Bearer|Basic|Token)\s+(.+)$/i.exec(String(value).trim())
  if (schemeMatch) return `${schemeMatch[1]} ***`
  return '***'
}

function maskRecord(record, masker) {
  const result = {}
  for (const [key, value] of Object.entries(record || {})) {
    result[key] = masker(key, value)
  }
  return result
}

function formatTomlKey(key) {
  return /^[A-Za-z0-9_-]+$/.test(key) ? key : JSON.stringify(key)
}

function formatTomlString(value) {
  return JSON.stringify(String(value ?? ''))
}

function serializeCodexToml(servers) {
  const blocks = []
  for (const server of servers) {
    const key = formatTomlKey(server.name || 'unnamed')
    const lines = [`[mcp_servers.${key}]`]
    if (server.transport === 'stdio') {
      if (server.command) lines.push(`command = ${formatTomlString(server.command)}`)
      if (server.args.length) {
        lines.push(`args = [${server.args.map(formatTomlString).join(', ')}]`)
      }
    } else {
      if (server.url) lines.push(`url = ${formatTomlString(server.url)}`)
      lines.push(`type = ${formatTomlString(server.transport)}`)
    }
    const envEntries = Object.entries(server.env || {})
    if (envEntries.length) {
      lines.push('')
      lines.push(`[mcp_servers.${key}.env]`)
      for (const [envKey, envVal] of envEntries) {
        lines.push(`${formatTomlKey(envKey)} = ${formatTomlString(envVal)}`)
      }
    }
    const headerEntries = Object.entries(server.headers || {})
    if (headerEntries.length) {
      lines.push('')
      lines.push(`[mcp_servers.${key}.http_headers]`)
      for (const [headerKey, headerVal] of headerEntries) {
        lines.push(`${formatTomlKey(headerKey)} = ${formatTomlString(headerVal)}`)
      }
    }
    blocks.push(lines.join('\n'))
  }
  return blocks.join('\n\n')
}

export function parseMcpConfig(text) {
  const source = String(text ?? '').replace(/^\uFEFF/, '').trim()
  if (!source) {
    throw new Error('请输入 JSON 或 TOML 格式的 MCP 配置')
  }

  let parsed = null
  let detectedFormat = 'json'

  if (source.startsWith('{')) {
    try {
      parsed = JSON.parse(source)
    } catch (cause) {
      throw new Error(`JSON 解析失败：${cause instanceof Error ? cause.message : String(cause)}`)
    }
  } else {
    let parsedAsJsonArray = false
    if (source.startsWith('[')) {
      try {
        parsed = JSON.parse(source)
        parsedAsJsonArray = true
      } catch {
        // Fall through to TOML parsing for [mcp_servers.*] headers.
      }
    }
    if (!parsedAsJsonArray) {
      detectedFormat = 'toml'
      try {
        parsed = parseToml(source)
      } catch (cause) {
        throw new Error(`TOML 解析失败：${cause instanceof Error ? cause.message : String(cause)}`)
      }
    }
  }

  if (!isPlainObject(parsed)) {
    throw new Error('顶层配置必须是对象（包含 mcpServers、servers 或 [mcp_servers.*]）')
  }

  let rawMap = null
  let detectedClient = 'unknown'

  if (isPlainObject(parsed.mcpServers)) {
    rawMap = parsed.mcpServers
    const hasRemoteType = Object.values(rawMap).some(
      entry => isPlainObject(entry) && (entry.type || entry.url || entry.headers)
    )
    detectedClient = hasRemoteType ? 'cursor' : 'claude'
  } else if (isPlainObject(parsed.servers)) {
    rawMap = parsed.servers
    detectedClient = 'vscode'
  } else if (isPlainObject(parsed.mcp_servers)) {
    rawMap = parsed.mcp_servers
    detectedClient = detectedFormat === 'toml' ? 'codex' : 'claude'
  } else {
    throw new Error('未找到 mcpServers、servers 或 mcp_servers 配置节点')
  }

  const servers = Object.entries(rawMap).map(([name, entry]) => normalizeServerEntry(name, entry))
  return { detectedClient, servers }
}

export function formatMcpConfig(normalized, client = 'claude', { maskSecrets = false } = {}) {
  const target = MCP_CLIENTS[client] ? client : 'claude'
  const rawServers = Array.isArray(normalized) ? normalized : normalized?.servers || []
  const prepared = rawServers.map(server => {
    const clean = normalizeServerEntry(server.name, server)
    return {
      ...clean,
      env: maskSecrets ? maskRecord(clean.env, maskEnvValue) : { ...clean.env },
      headers: maskSecrets ? maskRecord(clean.headers, maskHeaderValue) : { ...clean.headers }
    }
  })

  if (target === 'codex') {
    return serializeCodexToml(prepared)
  }

  const map = {}
  for (const server of prepared) {
    const serverName = server.name || 'unnamed'
    const entry = {}
    if (target === 'vscode') {
      entry.type = server.transport
    } else if (target === 'cursor' && server.transport !== 'stdio') {
      entry.type = server.transport
    }

    if (server.transport === 'stdio') {
      if (server.command) entry.command = server.command
      if (server.args.length || target === 'claude' || target === 'cursor' || target === 'vscode') {
        entry.args = [...server.args]
      }
    } else {
      if (server.url) entry.url = server.url
      if (Object.keys(server.headers).length) entry.headers = server.headers
    }

    if (Object.keys(server.env).length) {
      entry.env = server.env
    }

    map[serverName] = entry
  }

  const rootKey = MCP_CLIENTS[target].rootKey
  return JSON.stringify({ [rootKey]: map }, null, 2)
}

export function validateMcpConfig(normalized) {
  const servers = Array.isArray(normalized) ? normalized : normalized?.servers || []
  const issues = []

  if (!servers.length) {
    issues.push({
      severity: 'warning',
      server: '-',
      code: 'no-servers',
      message: '未检测到任何 MCP 服务配置'
    })
    return issues
  }

  const seenNames = new Set()

  for (const rawServer of servers) {
    const server = normalizeServerEntry(rawServer.name, rawServer)
    const label = server.name || '(未命名)'

    if (!server.name) {
      issues.push({
        severity: 'error',
        server: label,
        code: 'missing-name',
        message: '服务名称不能为空'
      })
    } else if (seenNames.has(server.name)) {
      issues.push({
        severity: 'error',
        server: label,
        code: 'duplicate-server',
        message: `存在重复的服务名称「${server.name}」`
      })
    } else {
      seenNames.add(server.name)
    }

    if (server.transport === 'stdio') {
      if (!server.command) {
        issues.push({
          severity: 'error',
          server: label,
          code: 'missing-command',
          message: 'stdio 服务缺少 command 启动命令'
        })
      }
      if (server.url) {
        issues.push({
          severity: 'warning',
          server: label,
          code: 'unused-url',
          message: 'stdio 模式下配置了 url，若要使用远程服务请将 transport 改为 sse 或 http'
        })
      }
    } else {
      if (!server.url) {
        issues.push({
          severity: 'error',
          server: label,
          code: 'missing-url',
          message: `${server.transport} 远程服务缺少 url 地址`
        })
      } else {
        try {
          const parsedUrl = new URL(server.url)
          if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
            issues.push({
              severity: 'error',
              server: label,
              code: 'invalid-url',
              message: `url 协议不受支持（${parsedUrl.protocol}），请使用 http:// 或 https://`
            })
          } else if (
            parsedUrl.protocol === 'http:' &&
            parsedUrl.hostname !== 'localhost' &&
            parsedUrl.hostname !== '127.0.0.1'
          ) {
            issues.push({
              severity: 'warning',
              server: label,
              code: 'insecure-http',
              message: '非本地远程 MCP 服务建议使用 HTTPS 加密传输'
            })
          }
        } catch {
          issues.push({
            severity: 'error',
            server: label,
            code: 'invalid-url',
            message: `url 格式无效：${server.url}`
          })
        }
      }
    }

    // Duplicate args check
    const argCounts = new Map()
    for (const arg of server.args) {
      argCounts.set(arg, (argCounts.get(arg) || 0) + 1)
    }
    const duplicates = [...argCounts.entries()].filter(([, count]) => count > 1).map(([arg]) => arg)
    if (duplicates.length) {
      issues.push({
        severity: 'warning',
        server: label,
        code: 'duplicate-args',
        message: `args 中存在重复参数：${duplicates.join(', ')}`
      })
    }

    // Inline secret check in args / url
    if (server.args.some(arg => INLINE_SECRET_PATTERN.test(arg)) || INLINE_SECRET_PATTERN.test(server.url)) {
      issues.push({
        severity: 'warning',
        server: label,
        code: 'plaintext-secret',
        message: '在 args 或 url 中检测到疑似明文凭据，建议改用环境变量传入'
      })
    }

    // Plaintext secrets in env
    for (const [key, value] of Object.entries(server.env)) {
      if (!value.trim()) {
        issues.push({
          severity: 'warning',
          server: label,
          code: 'empty-env',
          message: `环境变量 ${key} 的值为空`
        })
      } else if (SECRET_KEY_PATTERN.test(key) && !isPlaceholderValue(value)) {
        issues.push({
          severity: 'warning',
          server: label,
          code: 'plaintext-secret',
          message: `环境变量 ${key} 疑似包含明文密钥，分享前请开启脱敏或改为占位符`
        })
      }
    }

    // Plaintext secrets in headers
    for (const [key, value] of Object.entries(server.headers)) {
      if (SECRET_KEY_PATTERN.test(key) && !isPlaceholderValue(value)) {
        issues.push({
          severity: 'warning',
          server: label,
          code: 'plaintext-secret',
          message: `HTTP Header ${key} 疑似包含明文密钥，分享前请开启脱敏`
        })
      }
    }
  }

  return issues
}

function parseKeyValueLines(text) {
  const result = {}
  for (const rawLine of String(text ?? '').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eqIndex = line.indexOf('=')
    const colonIndex = line.indexOf(':')
    const splitIndex = eqIndex >= 0 ? eqIndex : colonIndex
    if (splitIndex <= 0) continue
    const key = line.slice(0, splitIndex).trim()
    const value = line.slice(splitIndex + 1).trim()
    if (key) result[key] = value
  }
  return result
}

function createSeverityBadge(severity) {
  const isError = severity === 'error'
  return createElement('span', {
    textContent: isError ? '错误' : '警告',
    style: {
      display: 'inline-block',
      padding: '2px 8px',
      borderRadius: 'var(--radius-sm)',
      fontSize: 'var(--font-size-xs)',
      fontWeight: '600',
      color: isError ? 'var(--color-danger-text)' : 'var(--color-warning-text)',
      background: isError ? 'var(--color-danger-soft)' : 'var(--color-warning-soft)',
      border: `1px solid ${isError ? 'var(--color-danger-border)' : 'var(--color-warning-border)'}`
    }
  })
}

function renderValidationReport(host, issues, serverCount) {
  const errorCount = issues.filter(item => item.severity === 'error').length
  const warningCount = issues.filter(item => item.severity === 'warning').length

  const stats = createElement('div', { className: 'stats-row' }, [
    createElement('div', { className: 'stat-item' }, [
      createElement('span', { className: 'stat-label', textContent: '服务数' }),
      createElement('span', { className: 'stat-value', textContent: String(serverCount) })
    ]),
    createElement('div', { className: 'stat-item' }, [
      createElement('span', { className: 'stat-label', textContent: '错误' }),
      createElement('span', {
        className: 'stat-value',
        textContent: String(errorCount),
        style: { color: errorCount ? 'var(--color-danger-text)' : 'var(--color-success-text)' }
      })
    ]),
    createElement('div', { className: 'stat-item' }, [
      createElement('span', { className: 'stat-label', textContent: '警告' }),
      createElement('span', {
        className: 'stat-value',
        textContent: String(warningCount),
        style: { color: warningCount ? 'var(--color-warning-text)' : 'var(--color-success-text)' }
      })
    ])
  ])

  if (!issues.length) {
    const okHint = createElement('div', {
      className: 'form-hint',
      textContent: '配置校验通过，未发现结构错误或明文密钥风险。',
      style: { color: 'var(--color-success-text)' }
    })
    host.replaceChildren(createElement('div', { className: 'tool-stack' }, [stats, okHint]))
    return
  }

  const table = createElement('table', { className: 'result-table' }, [
    createElement('thead', {}, [
      createElement('tr', {}, ['级别', '服务', '规则', '说明'].map(text => createElement('th', { textContent: text })))
    ]),
    createElement(
      'tbody',
      {},
      issues.map(issue =>
        createElement('tr', {}, [
          createElement('td', {}, [createSeverityBadge(issue.severity)]),
          createElement('td', { className: 'code-text', textContent: issue.server }),
          createElement('td', { className: 'code-text', textContent: issue.code }),
          createElement('td', { textContent: issue.message })
        ])
      )
    )
  ])

  const tableHost = createElement('div', {}, [table])
  createTableScroll(table, 'MCP 配置校验结果表格')
  host.replaceChildren(createElement('div', { className: 'tool-stack' }, [stats, tableHost]))
}

export default {
  render(container) {
    container.classList.add('tool-wide')

    let activeMode = 'convert'
    let targetClient = 'vscode'
    let maskSecrets = true
    let builderServers = [
      { ...PRESET_TEMPLATES.filesystem.server, args: [...PRESET_TEMPLATES.filesystem.server.args], env: {}, headers: {} }
    ]

    const notice = createElement('div', {
      className: 'privacy-notice',
      textContent: '配置只在浏览器本地解析和脱敏，不会上传；建议开启密钥脱敏后再分享配置。'
    })

    const modeGroup = createSegmentedGroup(
      [
        { value: 'convert', label: '配置互转与校验' },
        { value: 'builder', label: '可视化构建' }
      ],
      value => {
        activeMode = value
        convertPanel.hidden = activeMode !== 'convert'
        builderPanel.hidden = activeMode !== 'builder'
        if (activeMode === 'convert') runConvert()
        else runBuilder()
      },
      { label: '工作模式' }
    )

    const clientSelect = createElement(
      'select',
      {
        className: 'select',
        'aria-label': '目标客户端格式',
        onChange: () => {
          targetClient = clientSelect.value
          updateClientHint()
          runConvert()
          runBuilder()
        }
      },
      CLIENT_OPTIONS.map(opt => createElement('option', { value: opt.value, textContent: opt.label }))
    )
    clientSelect.value = targetClient

    const maskCheckbox = createElement('input', {
      type: 'checkbox',
      checked: maskSecrets,
      onChange: () => {
        maskSecrets = maskCheckbox.checked
        runConvert()
        runBuilder()
      }
    })

    const clientPathHint = createElement('span', { className: 'sub-label code-text' })

    function updateClientHint() {
      const info = MCP_CLIENTS[targetClient]
      clientPathHint.textContent = info ? `推荐路径：${info.filePath}` : ''
    }
    updateClientHint()

    const topBar = createElement('div', { className: 'option-row' }, [
      modeGroup,
      createElement('div', { className: 'form-row', style: { alignItems: 'center', gap: 'var(--space-sm)' } }, [
        createElement('span', { className: 'option-label', textContent: '目标客户端' }),
        clientSelect,
        clientPathHint
      ]),
      createElement('label', { className: 'checkbox-label' }, [
        maskCheckbox,
        createElement('span', { textContent: '脱敏敏感环境变量/Header' })
      ])
    ])

    // --- Convert & Validate panel ---
    const inputTextarea = createElement('textarea', {
      className: 'textarea large',
      rows: 14,
      placeholder: '粘贴 Claude Desktop / Cursor / VS Code (JSON) 或 Codex (TOML) 的 MCP 配置…',
      'aria-label': '待转换的 MCP 配置'
    })
    const detectedHint = createElement('div', { className: 'form-hint' })
    const convertError = createElement('div', { className: 'error-text' })

    const outputTextarea = createElement('textarea', {
      className: 'textarea large',
      readOnly: true,
      rows: 14,
      placeholder: '转换后的目标客户端配置将显示在此…',
      'aria-label': '转换后的 MCP 配置'
    })

    const validationHost = createElement('div')

    function runConvert() {
      convertError.textContent = ''
      const raw = inputTextarea.value.trim()
      if (!raw) {
        outputTextarea.value = ''
        detectedHint.textContent = '支持自动识别 mcpServers、servers（JSON）及 [mcp_servers.*]（TOML）。'
        validationHost.replaceChildren(
          createElement('div', { className: 'form-hint', textContent: '输入配置或点击「示例数据」后将显示实时校验与密钥风险报告。' })
        )
        return
      }
      try {
        const normalized = parseMcpConfig(raw)
        const sourceLabel = MCP_CLIENTS[normalized.detectedClient]?.label || '通用 MCP 配置'
        detectedHint.textContent = `已自动识别来源：${sourceLabel}（共 ${normalized.servers.length} 个服务）`
        outputTextarea.value = formatMcpConfig(normalized, targetClient, { maskSecrets })
        renderValidationReport(validationHost, validateMcpConfig(normalized), normalized.servers.length)
      } catch (cause) {
        outputTextarea.value = ''
        detectedHint.textContent = ''
        convertError.textContent = cause instanceof Error ? cause.message : String(cause)
        validationHost.replaceChildren(
          createElement('div', { className: 'form-hint form-hint-warn', textContent: '配置解析失败，请先修正语法错误。' })
        )
      }
    }

    inputTextarea.addEventListener('input', runConvert)

    const sampleBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '示例数据',
      onClick: () => {
        inputTextarea.value = SAMPLE_CONFIG
        runConvert()
      }
    })

    const clearBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '清空',
      onClick: () => {
        inputTextarea.value = ''
        runConvert()
      }
    })

    const convertInputSection = createSection(
      '源配置（JSON / TOML）',
      createElement('div', { className: 'tool-stack' }, [inputTextarea, detectedHint, convertError]),
      [sampleBtn, clearBtn]
    )

    const convertOutputSection = createSection('转换结果', outputTextarea, [
      createCopyButton(() => outputTextarea.value)
    ])

    const convertValidationSection = createSection('校验与安全检查', validationHost)

    const convertPanel = createElement('div', { className: 'tool-stack' }, [
      createElement('div', { className: 'grid-2' }, [convertInputSection, convertOutputSection]),
      convertValidationSection
    ])

    // --- Visual Builder panel ---
    const nameInput = createElement('input', {
      className: 'input',
      placeholder: '例如 filesystem / github',
      'aria-label': '服务名称'
    })
    const transportSelect = createElement(
      'select',
      {
        className: 'select',
        'aria-label': '传输方式',
        onChange: syncBuilderFormVisibility
      },
      [
        createElement('option', { value: 'stdio', textContent: 'stdio（本地命令）' }),
        createElement('option', { value: 'sse', textContent: 'sse（Server-Sent Events）' }),
        createElement('option', { value: 'http', textContent: 'http（Streamable HTTP）' })
      ]
    )
    const commandInput = createElement('input', {
      className: 'input',
      placeholder: '例如 npx / uvx / node',
      'aria-label': '启动命令'
    })
    const argsInput = createElement('input', {
      className: 'input',
      placeholder: '空格分隔，例如 -y @modelcontextprotocol/server-filesystem /workspace',
      'aria-label': '命令参数'
    })
    const urlInput = createElement('input', {
      className: 'input',
      placeholder: '例如 https://mcp.example.com/mcp',
      'aria-label': '远程服务 URL'
    })
    const envTextarea = createElement('textarea', {
      className: 'textarea',
      rows: 4,
      placeholder: '每行一条 KEY=VALUE（stdio 作为 env，sse/http 作为 HTTP Headers）',
      'aria-label': '环境变量或请求头'
    })
    const builderFormError = createElement('div', { className: 'error-text' })

    const commandGroup = createElement('div', { className: 'form-group' }, [
      createElement('label', { className: 'label', textContent: '启动命令（command）' }),
      commandInput
    ])
    const argsGroup = createElement('div', { className: 'form-group' }, [
      createElement('label', { className: 'label', textContent: '启动参数（args）' }),
      argsInput
    ])
    const urlGroup = createElement('div', { className: 'form-group' }, [
      createElement('label', { className: 'label', textContent: '远程地址（url）' }),
      urlInput
    ])

    function syncBuilderFormVisibility() {
      const isStdio = transportSelect.value === 'stdio'
      commandGroup.hidden = !isStdio
      argsGroup.hidden = !isStdio
      urlGroup.hidden = isStdio
    }
    syncBuilderFormVisibility()

    const serversListHost = createElement('div', { className: 'tool-stack' })
    const builderOutputTextarea = createElement('textarea', {
      className: 'textarea large',
      readOnly: true,
      rows: 14,
      placeholder: '添加服务后将实时生成目标客户端配置…',
      'aria-label': '可视化构建生成的配置'
    })
    const builderValidationHost = createElement('div')

    function renderServersList() {
      if (!builderServers.length) {
        serversListHost.replaceChildren(
          createElement('div', { className: 'form-hint', textContent: '当前暂无服务，可点击上方快捷模板或通过表单添加。' })
        )
        return
      }
      serversListHost.replaceChildren(
        ...builderServers.map((server, index) => {
          const detailText =
            server.transport === 'stdio'
              ? [server.command, ...server.args].filter(Boolean).join(' ')
              : server.url || '(未填写 URL)'
          return createElement(
            'div',
            {
              style: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 'var(--space-sm)',
                padding: '10px 12px',
                background: 'var(--color-bg)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-sm)'
              }
            },
            [
              createElement('div', { style: { minWidth: '0', flex: '1' } }, [
                createElement('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } }, [
                  createElement('strong', { className: 'code-text', textContent: server.name }),
                  createElement('span', {
                    textContent: server.transport.toUpperCase(),
                    style: {
                      padding: '1px 6px',
                      fontSize: 'var(--font-size-xs)',
                      color: 'var(--color-primary)',
                      background: 'var(--color-primary-light)',
                      border: '1px solid var(--color-primary-border)',
                      borderRadius: 'var(--radius-sm)'
                    }
                  })
                ]),
                createElement('div', {
                  className: 'sub-label code-text',
                  textContent: detailText,
                  style: { marginTop: '4px', overflowWrap: 'anywhere' }
                })
              ]),
              createElement('button', {
                className: 'btn btn-danger btn-sm',
                type: 'button',
                textContent: '移除',
                onClick: () => {
                  builderServers = builderServers.filter((_, i) => i !== index)
                  runBuilder()
                }
              })
            ]
          )
        })
      )
    }

    function runBuilder() {
      renderServersList()
      const normalized = { servers: builderServers }
      builderOutputTextarea.value = builderServers.length
        ? formatMcpConfig(normalized, targetClient, { maskSecrets })
        : ''
      renderValidationReport(builderValidationHost, validateMcpConfig(normalized), builderServers.length)
    }

    function addPreset(key) {
      const preset = PRESET_TEMPLATES[key]
      if (!preset) return
      const existingNames = new Set(builderServers.map(item => item.name))
      let finalName = preset.server.name
      let suffix = 2
      while (existingNames.has(finalName)) {
        finalName = `${preset.server.name}-${suffix}`
        suffix += 1
      }
      builderServers = [
        ...builderServers,
        {
          ...preset.server,
          name: finalName,
          args: [...preset.server.args],
          env: { ...preset.server.env },
          headers: { ...preset.server.headers }
        }
      ]
      runBuilder()
    }

    const presetRow = createElement('div', { className: 'btn-group' }, [
      ...Object.entries(PRESET_TEMPLATES).map(([key, preset]) =>
        createElement('button', {
          className: 'btn btn-secondary btn-sm',
          type: 'button',
          textContent: `+ ${preset.label}`,
          onClick: () => addPreset(key)
        })
      ),
      createElement('button', {
        className: 'btn btn-secondary btn-sm',
        type: 'button',
        textContent: '清空全部',
        onClick: () => {
          builderServers = []
          runBuilder()
        }
      })
    ])

    const addServerBtn = createElement('button', {
      className: 'btn btn-primary',
      type: 'button',
      textContent: '添加到配置',
      onClick: () => {
        builderFormError.textContent = ''
        const name = nameInput.value.trim()
        const transport = transportSelect.value
        if (!name) {
          builderFormError.textContent = '请先填写服务名称'
          return
        }
        const kv = parseKeyValueLines(envTextarea.value)
        const server = {
          name,
          transport,
          command: transport === 'stdio' ? commandInput.value.trim() : '',
          args: transport === 'stdio' ? normalizeArgs(argsInput.value) : [],
          url: transport !== 'stdio' ? urlInput.value.trim() : '',
          env: transport === 'stdio' ? kv : {},
          headers: transport !== 'stdio' ? kv : {}
        }
        if (transport === 'stdio' && !server.command) {
          builderFormError.textContent = 'stdio 模式必须填写启动命令（command）'
          return
        }
        if (transport !== 'stdio' && !server.url) {
          builderFormError.textContent = `${transport} 模式必须填写远程 URL`
          return
        }
        builderServers = [...builderServers, server]
        nameInput.value = ''
        commandInput.value = ''
        argsInput.value = ''
        urlInput.value = ''
        envTextarea.value = ''
        runBuilder()
      }
    })

    const builderFormSection = createSection(
      '快捷模板与添加服务',
      createElement('div', { className: 'tool-stack' }, [
        createElement('div', { className: 'form-group' }, [
          createElement('span', { className: 'label', textContent: '常用 MCP 模板（一键追加）' }),
          presetRow
        ]),
        createElement('div', { className: 'form-row' }, [
          createElement('div', { className: 'form-group' }, [
            createElement('label', { className: 'label', textContent: '服务名称' }),
            nameInput
          ]),
          createElement('div', { className: 'form-group' }, [
            createElement('label', { className: 'label', textContent: '传输方式' }),
            transportSelect
          ])
        ]),
        createElement('div', { className: 'form-row' }, [commandGroup, argsGroup, urlGroup]),
        createElement('div', { className: 'form-group' }, [
          createElement('label', { className: 'label', textContent: '环境变量 / HTTP Headers（每行 KEY=VALUE）' }),
          envTextarea
        ]),
        createElement('div', { className: 'btn-group' }, [addServerBtn]),
        builderFormError
      ])
    )

    const builderListSection = createSection('已配置服务', serversListHost)
    const builderOutputSection = createSection('实时生成配置', builderOutputTextarea, [
      createCopyButton(() => builderOutputTextarea.value)
    ])
    const builderValidationSection = createSection('构建配置校验', builderValidationHost)

    const builderPanel = createElement('div', { className: 'tool-stack', hidden: true }, [
      builderFormSection,
      createElement('div', { className: 'grid-2' }, [builderListSection, builderOutputSection]),
      builderValidationSection
    ])

    // Initialize with sample data so both panels produce immediate valid output
    inputTextarea.value = SAMPLE_CONFIG
    runConvert()
    runBuilder()

    container.append(notice, topBar, convertPanel, builderPanel)
  }
}
