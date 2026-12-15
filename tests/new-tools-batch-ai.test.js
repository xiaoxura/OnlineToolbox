import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import mcpConfig, {
  MCP_CLIENTS,
  parseMcpConfig,
  formatMcpConfig,
  validateMcpConfig
} from '../src/tools/ai/mcp-config.js'
import structuredOutputSchema, {
  SCHEMA_PROVIDERS,
  SAMPLE_SCHEMA,
  convertToStrictSchema
} from '../src/tools/ai/structured-output-schema.js'
import { applyTwoColumnLayout, enhanceFormAccessibility } from '../src/utils/dom.js'

let root

beforeEach(() => {
  root = document.createElement('main')
  document.body.replaceChildren(root)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function buttonByText(text, container = root) {
  return [...container.querySelectorAll('button')].find(btn => btn.textContent.trim().includes(text))
}

function expectSmokeInvariants(container) {
  enhanceFormAccessibility(container)
  expect(container.childElementCount).toBeGreaterThan(0)
  for (const control of container.querySelectorAll('input, textarea, select')) {
    const named =
      control.labels?.length ||
      control.getAttribute('aria-label') ||
      control.getAttribute('aria-labelledby')
    expect(Boolean(named), `unnamed ${control.tagName}`).toBe(true)
  }
  expect(container.querySelector('select.input')).toBeNull()
  expect(container.querySelector('button[class="btn"]')).toBeNull()
  for (const choice of container.querySelectorAll('input[type="checkbox"], input[type="radio"]')) {
    expect(choice.closest('label')).not.toBeNull()
  }
  expect(
    container.querySelector('.tool-section .tool-section, .result-box .tool-section, .tool-section.result-box')
  ).toBeNull()
  for (const table of container.querySelectorAll('table.result-table')) {
    expect(table.parentElement?.classList.contains('table-scroll')).toBe(true)
  }
  for (const group of container.querySelectorAll('[role="radiogroup"]')) {
    expect(group.querySelectorAll('[role="radio"][aria-checked="true"]')).toHaveLength(1)
  }
}

describe('MCP 配置生成与互转 (mcp-config.js)', () => {
  it('exports ONLY render on default export and exposes expected MCP_CLIENTS', () => {
    expect(Object.keys(mcpConfig)).toEqual(['render'])
    expect(typeof mcpConfig.render).toBe('function')
    expect(Object.keys(MCP_CLIENTS)).toEqual(['claude', 'cursor', 'vscode', 'codex'])
    expect(MCP_CLIENTS.claude.rootKey).toBe('mcpServers')
    expect(MCP_CLIENTS.vscode.rootKey).toBe('servers')
    expect(MCP_CLIENTS.codex.format).toBe('toml')
  })

  it('parses Claude Desktop, Cursor, VS Code JSON and Codex TOML into normalized structure', () => {
    const claude = parseMcpConfig(
      JSON.stringify({
        mcpServers: {
          fs: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', '/tmp'], env: { DEBUG: '1' } }
        }
      })
    )
    expect(claude.detectedClient).toBe('claude')
    expect(claude.servers).toEqual([
      {
        name: 'fs',
        transport: 'stdio',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-filesystem', '/tmp'],
        url: '',
        headers: {},
        env: { DEBUG: '1' }
      }
    ])

    const cursor = parseMcpConfig(
      JSON.stringify({
        mcpServers: {
          remoteSse: { serverUrl: 'https://mcp.example.com/sse', headers: { Authorization: 'Bearer abc' } },
          remoteHttp: { type: 'streamable-http', url: 'https://mcp.example.com/mcp' },
          localStrArgs: { command: 'node', args: 'server.js --port 3000' }
        }
      })
    )
    expect(cursor.detectedClient).toBe('cursor')
    expect(cursor.servers[0].transport).toBe('sse')
    expect(cursor.servers[0].url).toBe('https://mcp.example.com/sse')
    expect(cursor.servers[1].transport).toBe('http')
    expect(cursor.servers[2].args).toEqual(['server.js', '--port', '3000'])

    const vscode = parseMcpConfig(
      JSON.stringify({
        servers: {
          docs: { type: 'http', url: 'https://docs.example.com/mcp', headers: { 'X-API-Key': 'secret123' } }
        }
      })
    )
    expect(vscode.detectedClient).toBe('vscode')
    expect(vscode.servers[0]).toMatchObject({
      name: 'docs',
      transport: 'http',
      url: 'https://docs.example.com/mcp',
      headers: { 'X-API-Key': 'secret123' }
    })

    const codexToml = `
[mcp_servers.github]
command = "npx"
args = ["-y", "@modelcontextprotocol/server-github"]

[mcp_servers.github.env]
GITHUB_TOKEN = "ghp_secret12345"

[mcp_servers."remote.api"]
url = "https://mcp.example.com/mcp"

[mcp_servers."remote.api".http_headers]
Authorization = "Bearer tok_999"
`
    const codex = parseMcpConfig(codexToml)
    expect(codex.detectedClient).toBe('codex')
    expect(codex.servers).toHaveLength(2)
    expect(codex.servers[0]).toMatchObject({
      name: 'github',
      transport: 'stdio',
      command: 'npx',
      env: { GITHUB_TOKEN: 'ghp_secret12345' }
    })
    expect(codex.servers[1]).toMatchObject({
      name: 'remote.api',
      transport: 'http',
      url: 'https://mcp.example.com/mcp',
      headers: { Authorization: 'Bearer tok_999' }
    })
  })

  it('rejects empty, malformed, or unrecognized configs', () => {
    expect(() => parseMcpConfig('')).toThrow(/请输入/)
    expect(() => parseMcpConfig('{ bad json')).toThrow(/JSON 解析失败/)
    expect(() => parseMcpConfig('[mcp_servers\nbad =')).toThrow(/TOML 解析失败/)
    expect(() => parseMcpConfig('[]')).toThrow(/顶层配置必须是对象/)
    expect(() => parseMcpConfig('{"other": {}}')).toThrow(/未找到/)
  })

  it('formats configs across all 4 clients and masks sensitive env/headers cleanly', () => {
    const normalized = {
      servers: [
        {
          name: 'github',
          transport: 'stdio',
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-github'],
          url: '',
          headers: {},
          env: {
            GITHUB_TOKEN: 'ghp_liveSecretValue999',
            ALREADY_MASKED: '${MY_SECRET}',
            API_HOST: 'https://api.github.com'
          }
        },
        {
          name: 'my.remote',
          transport: 'http',
          command: '',
          args: [],
          url: 'https://mcp.example.com/mcp',
          headers: {
            Authorization: 'Bearer sk-live-123456',
            'X-Api-Key': 'raw-key-value',
            'X-Client': 'web'
          },
          env: {}
        }
      ]
    }

    const vsMasked = JSON.parse(formatMcpConfig(normalized, 'vscode', { maskSecrets: true }))
    expect(vsMasked.servers.github.type).toBe('stdio')
    expect(vsMasked.servers.github.env.GITHUB_TOKEN).toBe('${GITHUB_TOKEN}')
    expect(vsMasked.servers.github.env.ALREADY_MASKED).toBe('${MY_SECRET}')
    expect(vsMasked.servers.github.env.API_HOST).toBe('https://api.github.com')
    expect(vsMasked.servers['my.remote'].type).toBe('http')
    expect(vsMasked.servers['my.remote'].headers.Authorization).toBe('Bearer ***')
    expect(vsMasked.servers['my.remote'].headers['X-Api-Key']).toBe('***')
    expect(vsMasked.servers['my.remote'].headers['X-Client']).toBe('web')

    const claudeUnmasked = JSON.parse(formatMcpConfig(normalized, 'claude', { maskSecrets: false }))
    expect(claudeUnmasked.mcpServers.github.env.GITHUB_TOKEN).toBe('ghp_liveSecretValue999')
    expect(claudeUnmasked.mcpServers.github.type).toBeUndefined()

    const cursorOut = JSON.parse(formatMcpConfig(normalized, 'cursor', { maskSecrets: true }))
    expect(cursorOut.mcpServers['my.remote'].type).toBe('http')
    expect(cursorOut.mcpServers.github.type).toBeUndefined()

    const codexOut = formatMcpConfig(normalized, 'codex', { maskSecrets: true })
    expect(codexOut).toContain('[mcp_servers.github]')
    expect(codexOut).toContain('GITHUB_TOKEN = "${GITHUB_TOKEN}"')
    expect(codexOut).toContain('[mcp_servers."my.remote"]')
    expect(codexOut).toContain('[mcp_servers."my.remote".http_headers]')
    expect(codexOut).toContain('Authorization = "Bearer ***"')

    // Round-trip Codex TOML back through parser
    const roundTripped = parseMcpConfig(codexOut)
    expect(roundTripped.servers).toHaveLength(2)
    expect(roundTripped.servers[1].name).toBe('my.remote')
    expect(roundTripped.servers[1].transport).toBe('http')
  })

  it('validates missing fields, invalid URLs, duplicate args, duplicate names, and plaintext secrets', () => {
    expect(validateMcpConfig({ servers: [] })[0].code).toBe('no-servers')

    const issues = validateMcpConfig({
      servers: [
        { name: '', transport: 'stdio', command: '', args: ['-y', '-y'], url: 'https://unused.example.com', env: { API_KEY: 'live_secret', EMPTY_VAR: '' }, headers: {} },
        { name: 'dup', transport: 'sse', command: '', args: [], url: '', env: {}, headers: { Authorization: 'Bearer sk-abc123456' } },
        { name: 'dup', transport: 'http', command: '', args: ['postgresql://admin:pass123@db.internal:5432/prod'], url: 'http://remote.example.com/mcp', env: {}, headers: {} },
        { name: 'bad-proto', transport: 'http', command: '', args: [], url: 'ftp://example.com/mcp', env: {}, headers: {} },
        { name: 'bad-url', transport: 'http', command: '', args: [], url: 'not-a-valid-url', env: {}, headers: {} }
      ]
    })

    const codes = issues.map(item => item.code)
    expect(codes).toContain('missing-name')
    expect(codes).toContain('missing-command')
    expect(codes).toContain('unused-url')
    expect(codes).toContain('duplicate-args')
    expect(codes).toContain('empty-env')
    expect(codes).toContain('plaintext-secret')
    expect(codes).toContain('missing-url')
    expect(codes).toContain('duplicate-server')
    expect(codes).toContain('insecure-http')
    expect(codes).toContain('invalid-url')

    const cleanIssues = validateMcpConfig({
      servers: [
        {
          name: 'clean',
          transport: 'stdio',
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-filesystem', '/workspace'],
          url: '',
          env: { GITHUB_TOKEN: '${GITHUB_TOKEN}' },
          headers: {}
        },
        {
          name: 'local-http',
          transport: 'http',
          command: '',
          args: [],
          url: 'http://localhost:8080/mcp',
          env: {},
          headers: { Authorization: 'Bearer ***' }
        }
      ]
    })
    expect(cleanIssues).toEqual([])
  })

  it('renders UI cleanly, supports convert/validate and visual builder modes, and passes smoke invariants', () => {
    mcpConfig.render(root)
    expectSmokeInvariants(root)
    expect(root.classList.contains('tool-wide')).toBe(true)

    const notice = root.querySelector('.privacy-notice')
    expect(notice?.textContent).toContain('配置只在浏览器本地解析和脱敏')
    expect(notice?.textContent).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u)

    const inputTA = root.querySelector('textarea[aria-label="待转换的 MCP 配置"]')
    const outputTA = root.querySelector('textarea[aria-label="转换后的 MCP 配置"]')
    expect(inputTA.value).toContain('mcpServers')
    expect(outputTA.value).toContain('"servers"')
    expect(outputTA.value).toContain('${GITHUB_PERSONAL_ACCESS_TOKEN}')

    // Toggle secret masking off -> real sample token appears
    const maskCheckbox = root.querySelector('input[type="checkbox"]')
    maskCheckbox.checked = false
    maskCheckbox.dispatchEvent(new Event('change', { bubbles: true }))
    expect(outputTA.value).toContain('ghp_exampleTokenValue123456')

    // Switch target client to Codex TOML
    const clientSelect = root.querySelector('select[aria-label="目标客户端格式"]')
    clientSelect.value = 'codex'
    clientSelect.dispatchEvent(new Event('change', { bubbles: true }))
    expect(outputTA.value).toContain('[mcp_servers.filesystem]')

    // Clear and restore sample data
    buttonByText('清空').click()
    expect(inputTA.value).toBe('')
    expect(outputTA.value).toBe('')

    buttonByText('示例数据').click()
    expect(outputTA.value).toContain('[mcp_servers.github]')

    // Invalid input shows error
    inputTA.value = '{ invalid'
    inputTA.dispatchEvent(new Event('input', { bubbles: true }))
    expect(root.querySelector('.error-text').textContent).toContain('JSON 解析失败')

    // Switch to Visual Builder mode
    buttonByText('可视化构建').click()
    const builderOutput = root.querySelector('textarea[aria-label="可视化构建生成的配置"]')
    expect(builderOutput.value).toContain('[mcp_servers.filesystem]')

    // Click preset templates (including duplicate click to test auto-suffix)
    buttonByText('+ GitHub').click()
    buttonByText('+ GitHub').click()
    buttonByText('+ Postgres').click()
    buttonByText('+ Fetch HTTP').click()
    expect(builderOutput.value).toContain('[mcp_servers.github]')
    expect(builderOutput.value).toContain('[mcp_servers.github-2]')
    expect(builderOutput.value).toContain('[mcp_servers.postgres]')
    expect(builderOutput.value).toContain('[mcp_servers.fetch-remote]')

    // Form validation & custom server add (stdio & http)
    const addBtn = buttonByText('添加到配置')
    addBtn.click()
    expect(root.textContent).toContain('请先填写服务名称')

    const nameInput = root.querySelector('input[aria-label="服务名称"]')
    const commandInput = root.querySelector('input[aria-label="启动命令"]')
    const argsInput = root.querySelector('input[aria-label="命令参数"]')
    const envInput = root.querySelector('textarea[aria-label="环境变量或请求头"]')
    nameInput.value = 'custom-cli'
    addBtn.click()
    expect(root.textContent).toContain('stdio 模式必须填写启动命令')

    commandInput.value = 'uvx'
    argsInput.value = 'mcp-server-sqlite --db ./app.db'
    envInput.value = 'SQLITE_API_KEY=plain_secret\nLOG_LEVEL=info'
    addBtn.click()
    expect(builderOutput.value).toContain('[mcp_servers.custom-cli]')

    // Switch transport to http and add remote server
    const transportSelect = root.querySelector('select[aria-label="传输方式"]')
    transportSelect.value = 'http'
    transportSelect.dispatchEvent(new Event('change', { bubbles: true }))
    nameInput.value = 'custom-http'
    addBtn.click()
    expect(root.textContent).toContain('http 模式必须填写远程 URL')

    const urlInput = root.querySelector('input[aria-label="远程服务 URL"]')
    urlInput.value = 'https://api.example.com/mcp'
    envInput.value = 'Authorization: Bearer token123'
    addBtn.click()
    expect(builderOutput.value).toContain('[mcp_servers.custom-http]')

    // Remove one server and clear all
    buttonByText('移除').click()
    buttonByText('清空全部').click()
    expect(builderOutput.value).toBe('')
  })
})

describe('Structured Outputs Schema 转换器 (structured-output-schema.js)', () => {
  it('exports ONLY render on default export and exposes providers', () => {
    expect(Object.keys(structuredOutputSchema)).toEqual(['render'])
    expect(typeof structuredOutputSchema.render).toBe('function')
    expect(Object.keys(SCHEMA_PROVIDERS)).toEqual(['openai', 'anthropic', 'gemini'])
  })

  it('converts standard JSON Schema to OpenAI Strict response_format and tracks all changes', () => {
    const snapshot = JSON.stringify(SAMPLE_SCHEMA)
    const { output, changes, warnings } = convertToStrictSchema(SAMPLE_SCHEMA, 'openai', {
      rootName: 'order_extraction'
    })

    // Input must not be mutated
    expect(JSON.stringify(SAMPLE_SCHEMA)).toBe(snapshot)
    expect(warnings).toEqual([])
    expect(output.type).toBe('json_schema')
    expect(output.json_schema.name).toBe('order_extraction')
    expect(output.json_schema.strict).toBe(true)

    const schema = output.json_schema.schema
    expect(schema.$schema).toBeUndefined()
    expect(schema.additionalProperties).toBe(false)
    expect(schema.required).toEqual(['order_id', 'customer', 'items', 'discount_code', 'status'])
    expect(schema.properties.discount_code.type).toEqual(['string', 'null'])
    expect(schema.properties.discount_code.maxLength).toBeUndefined()
    expect(schema.properties.order_id.pattern).toBeUndefined()

    // Nested object checks
    expect(schema.properties.customer.additionalProperties).toBe(false)
    expect(schema.properties.customer.required).toEqual(['name', 'email', 'phone'])
    expect(schema.properties.customer.properties.email.type).toEqual(['string', 'null'])
    expect(schema.properties.customer.properties.email.format).toBeUndefined()
    expect(schema.properties.customer.properties.phone.type).toEqual(['string', 'null'])

    // Array item object checks
    expect(schema.properties.items.minItems).toBeUndefined()
    const itemSchema = schema.properties.items.items
    expect(itemSchema.additionalProperties).toBe(false)
    expect(itemSchema.required).toEqual(['sku', 'quantity', 'unit_price', 'note'])
    expect(itemSchema.properties.quantity.minimum).toBeUndefined()
    expect(itemSchema.properties.quantity.maximum).toBeUndefined()
    expect(itemSchema.properties.note.default).toBeUndefined()
    expect(itemSchema.properties.note.type).toEqual(['string', 'null'])

    // Changes array records stripped keywords and rewrites
    expect(changes.length).toBeGreaterThan(10)
    expect(changes.some(c => c.path.includes('email') && c.action.includes('移除 format'))).toBe(true)
    expect(changes.some(c => c.path.includes('quantity') && c.action.includes('移除 minimum'))).toBe(true)
    expect(changes.some(c => c.path === '$' && c.action.includes('additionalProperties: false'))).toBe(true)
  })

  it('handles OpenAI edge cases: oneOf, $ref, enum, $defs, missing object type, invalid rootName and non-object root', () => {
    const complex = {
      properties: {
        choice: {
          oneOf: [{ type: 'string' }, { type: 'integer' }]
        },
        refField: {
          $ref: '#/$defs/Tag',
          description: '标签'
        },
        tier: {
          type: 'string',
          enum: ['free', 'pro']
        }
      },
      required: ['ghost_key'],
      $defs: {
        Tag: {
          type: 'object',
          properties: { label: { type: 'string' } }
        }
      }
    }

    const res = convertToStrictSchema(complex, 'openai', { rootName: 'My Schema!' })
    expect(res.output.json_schema.name).toBe('My_Schema_')
    expect(res.warnings.some(w => w.includes('ghost_key'))).toBe(true)
    expect(res.warnings.some(w => w.includes('规范化'))).toBe(true)

    const s = res.output.json_schema.schema
    expect(s.type).toBe('object')
    expect(s.properties.choice.anyOf).toEqual([{ type: 'string' }, { type: 'integer' }, { type: 'null' }])
    expect(s.properties.refField).toEqual({
      anyOf: [{ $ref: '#/$defs/Tag' }, { type: 'null' }],
      description: '标签'
    })
    expect(s.properties.tier.enum).toEqual(['free', 'pro', null])
    expect(s.$defs.Tag.additionalProperties).toBe(false)
    expect(s.$defs.Tag.required).toEqual(['label'])

    const arrayRoot = convertToStrictSchema({ type: 'array', items: { type: 'string' } }, 'openai')
    expect(arrayRoot.warnings.some(w => w.includes('type: "object"'))).toBe(true)
  })

  it('converts schema to Anthropic strict format', () => {
    const { output, changes } = convertToStrictSchema(SAMPLE_SCHEMA, 'anthropic')
    expect(output.type).toBe('object')
    expect(output.json_schema).toBeUndefined()
    expect(output.additionalProperties).toBe(false)
    expect(output.required).toEqual(['order_id', 'customer', 'items', 'discount_code', 'status'])
    expect(output.properties.discount_code.type).toEqual(['string', 'null'])
    expect(output.properties.customer.properties.email.format).toBeUndefined()
    expect(changes.length).toBeGreaterThan(5)
  })

  it('converts schema to Google Gemini OpenAPI 3.0 responseSchema', () => {
    const geminiInput = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      additionalProperties: false,
      $defs: {
        Address: {
          type: 'object',
          properties: {
            city: { type: 'string' }
          },
          required: ['city']
        },
        Node: {
          type: 'object',
          properties: {
            next: { $ref: '#/$defs/Node' }
          }
        }
      },
      properties: {
        email: { type: 'string', format: 'email' },
        created_at: { type: 'string', format: 'date-time' },
        nickname: { type: ['string', 'null'] },
        optScore: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
        version: { const: 'v1' },
        address: { $ref: '#/$defs/Address' },
        tree: { $ref: '#/$defs/Node' },
        mixed: { type: ['string', 'number', 'null'] },
        onlyNull: { type: 'null' },
        branch: { oneOf: [{ type: 'string' }, { type: 'boolean' }] },
        combined: { allOf: [{ type: 'object', properties: { a: { type: 'string' } } }] }
      },
      required: ['email', 'missing_field']
    }

    const { output, changes, warnings } = convertToStrictSchema(geminiInput, 'gemini')
    expect(output.$schema).toBeUndefined()
    expect(output.additionalProperties).toBeUndefined()
    expect(output.$defs).toBeUndefined()
    expect(output.type).toBe('OBJECT')
    expect(output.required).toEqual(['email'])

    expect(output.properties.email).toEqual({ type: 'STRING' })
    expect(output.properties.created_at).toEqual({ type: 'STRING', format: 'date-time' })
    expect(output.properties.nickname).toEqual({ type: 'STRING', nullable: true })
    expect(output.properties.optScore).toEqual({ type: 'INTEGER', nullable: true })
    expect(output.properties.version).toEqual({ enum: ['v1'] })
    expect(output.properties.address).toEqual({
      type: 'OBJECT',
      properties: { city: { type: 'STRING' } },
      required: ['city']
    })
    expect(output.properties.mixed).toEqual({
      anyOf: [{ type: 'STRING' }, { type: 'NUMBER' }],
      nullable: true
    })
    expect(output.properties.onlyNull).toEqual({ type: 'STRING', nullable: true })
    expect(output.properties.branch).toEqual({ anyOf: [{ type: 'STRING' }, { type: 'BOOLEAN' }] })

    expect(changes.length).toBeGreaterThan(8)
    expect(warnings.some(w => w.includes('循环引用'))).toBe(true)
    expect(warnings.some(w => w.includes('未定义的字段'))).toBe(true)
    expect(warnings.some(w => w.includes('allOf'))).toBe(true)
  })

  it('rejects invalid inputs and unknown providers', () => {
    expect(() => convertToStrictSchema('', 'openai')).toThrow(/请输入/)
    expect(() => convertToStrictSchema('{ bad', 'openai')).toThrow(/JSON 解析失败/)
    expect(() => convertToStrictSchema([], 'openai')).toThrow(/JSON Schema 对象/)
    expect(() => convertToStrictSchema({}, 'unknown')).toThrow(/不支持的目标平台/)
  })

  it('splits cleanly with applyTwoColumnLayout, passes smoke invariants, and updates live', () => {
    structuredOutputSchema.render(root)
    const didSplit = applyTwoColumnLayout(root)
    expect(didSplit).toBe(true)
    expectSmokeInvariants(root)

    // Verify input is on the left, output & changes table are on the right
    expect(root.querySelector('.tool-io-input textarea:not([readonly])')).not.toBeNull()
    expect(root.querySelector('.tool-io-output textarea[readonly]')).not.toBeNull()
    expect(root.querySelector('.tool-io-output table.result-table')).not.toBeNull()
    expect(root.querySelector('.tool-io-input table.result-table')).toBeNull()

    const inputTA = root.querySelector('textarea:not([readonly])')
    const outputTA = root.querySelector('textarea[readonly]')
    const rootNameInput = root.querySelector('input[aria-label="根 Schema 名称"]')

    expect(JSON.parse(outputTA.value).json_schema.name).toBe('order_extraction')

    // Change root name
    rootNameInput.value = 'custom_order'
    rootNameInput.dispatchEvent(new Event('input', { bubbles: true }))
    expect(JSON.parse(outputTA.value).json_schema.name).toBe('custom_order')

    // Switch to Anthropic
    buttonByText('Anthropic').click()
    expect(rootNameInput.disabled).toBe(true)
    expect(JSON.parse(outputTA.value).additionalProperties).toBe(false)

    // Switch to Google Gemini
    buttonByText('Google Gemini').click()
    const geminiOut = JSON.parse(outputTA.value)
    expect(geminiOut.type).toBe('OBJECT')
    expect(geminiOut.properties.customer.properties.phone).toEqual({
      type: 'STRING',
      nullable: true,
      description: '联系电话'
    })

    // Clear and restore sample data
    buttonByText('清空').click()
    expect(inputTA.value).toBe('')
    expect(outputTA.value).toBe('')

    buttonByText('示例数据').click()
    expect(JSON.parse(outputTA.value).type).toBe('OBJECT')

    // Invalid JSON displays error
    inputTA.value = '{ nope'
    inputTA.dispatchEvent(new Event('input', { bubbles: true }))
    expect(root.querySelector('.error-text').textContent).toContain('JSON 解析失败')

    // Warnings display for OpenAI non-object root
    buttonByText('OpenAI Strict').click()
    inputTA.value = JSON.stringify({ type: 'array', items: { type: 'string' } })
    inputTA.dispatchEvent(new Event('input', { bubbles: true }))
    expect(root.textContent).toContain('OpenAI Structured Outputs 要求顶层 Schema 为 type: "object"')
  })
})
