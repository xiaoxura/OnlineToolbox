import {
  createCopyButton,
  createElement,
  createSection,
  createSegmentedGroup,
  createTableScroll
} from '../../utils/dom.js'

export const SCHEMA_PROVIDERS = {
  openai: {
    id: 'openai',
    label: 'OpenAI Strict',
    description: '生成 response_format（json_schema + strict: true），补全 required 并将可选字段转为可空类型。'
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic',
    description: '生成干净的严格模式 JSON Schema，补全 additionalProperties: false 与全量 required。'
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    description: '生成兼容 OpenAPI 3.0 的 responseSchema，类型大写化并将可空联合类型转为 nullable: true。'
  }
}

const PROVIDER_OPTIONS = Object.values(SCHEMA_PROVIDERS).map(provider => ({
  value: provider.id,
  label: provider.label
}))

const STRICT_UNSUPPORTED_KEYWORDS = [
  '$schema',
  '$id',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minLength',
  'maxLength',
  'pattern',
  'format',
  'minItems',
  'maxItems',
  'uniqueItems',
  'contains',
  'minContains',
  'maxContains',
  'minProperties',
  'maxProperties',
  'patternProperties',
  'dependentRequired',
  'dependentSchemas',
  'unevaluatedProperties',
  'default',
  'examples',
  'readOnly',
  'writeOnly',
  'deprecated',
  'contentEncoding',
  'contentMediaType'
]

const GEMINI_UNSUPPORTED_KEYWORDS = [
  '$schema',
  '$id',
  'additionalProperties',
  '$defs',
  'definitions',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minLength',
  'maxLength',
  'pattern',
  'uniqueItems',
  'contains',
  'minContains',
  'maxContains',
  'minProperties',
  'maxProperties',
  'patternProperties',
  'dependentRequired',
  'dependentSchemas',
  'unevaluatedProperties',
  'default',
  'examples',
  'readOnly',
  'writeOnly',
  'deprecated',
  'contentEncoding',
  'contentMediaType'
]

const GEMINI_SUPPORTED_FORMATS = new Set(['enum', 'date-time', 'float', 'double', 'int32', 'int64'])

const GEMINI_TYPE_MAP = {
  object: 'OBJECT',
  array: 'ARRAY',
  string: 'STRING',
  number: 'NUMBER',
  integer: 'INTEGER',
  boolean: 'BOOLEAN'
}

export const SAMPLE_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  type: 'object',
  title: 'OrderExtraction',
  description: '从非结构化文本中提取的订单信息',
  properties: {
    order_id: {
      type: 'string',
      pattern: '^ORD-[0-9]{6}$',
      description: '订单唯一编号'
    },
    customer: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          minLength: 1,
          maxLength: 64,
          description: '客户姓名'
        },
        email: {
          type: 'string',
          format: 'email',
          description: '联系邮箱'
        },
        phone: {
          type: ['string', 'null'],
          description: '联系电话'
        }
      },
      required: ['name']
    },
    items: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        properties: {
          sku: { type: 'string' },
          quantity: { type: 'integer', minimum: 1, maximum: 99 },
          unit_price: { type: 'number', minimum: 0 },
          note: { type: 'string', default: '' }
        },
        required: ['sku', 'quantity', 'unit_price']
      }
    },
    discount_code: {
      type: 'string',
      maxLength: 32,
      description: '优惠码（可选）'
    },
    status: {
      type: 'string',
      enum: ['pending', 'paid', 'shipped']
    }
  },
  required: ['order_id', 'customer', 'items', 'status']
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isObjectSchema(node) {
  if (!isPlainObject(node)) return false
  if (node.type === 'object') return true
  if (Array.isArray(node.type) && node.type.includes('object')) return true
  return isPlainObject(node.properties)
}

function makeNullableStrict(node) {
  if (!isPlainObject(node)) return node
  const next = { ...node }

  if (typeof next.type === 'string') {
    if (next.type !== 'null') {
      next.type = [next.type, 'null']
    }
  } else if (Array.isArray(next.type)) {
    if (!next.type.includes('null')) {
      next.type = [...next.type, 'null']
    }
  } else if (Array.isArray(next.anyOf)) {
    if (!next.anyOf.some(branch => isPlainObject(branch) && branch.type === 'null')) {
      next.anyOf = [...next.anyOf, { type: 'null' }]
    }
  } else if (Array.isArray(next.oneOf)) {
    if (!next.oneOf.some(branch => isPlainObject(branch) && branch.type === 'null')) {
      next.oneOf = [...next.oneOf, { type: 'null' }]
    }
  } else if (typeof next.$ref === 'string') {
    const wrapped = { anyOf: [{ $ref: next.$ref }, { type: 'null' }] }
    if (next.description) wrapped.description = next.description
    return wrapped
  }

  if (Array.isArray(next.enum) && !next.enum.includes(null)) {
    next.enum = [...next.enum, null]
  }

  return next
}

function transformStrictNode(node, path, provider, changes, warnings) {
  if (!isPlainObject(node)) return node

  const providerLabel = provider === 'openai' ? 'OpenAI Strict' : 'Anthropic Strict'
  const out = {}

  for (const [key, value] of Object.entries(node)) {
    if (STRICT_UNSUPPORTED_KEYWORDS.includes(key)) {
      changes.push({
        path: `${path}.${key}`,
        action: `移除 ${key}`,
        reason: `${providerLabel} 模式不支持 ${key} 关键字`
      })
      continue
    }

    if (key === 'oneOf' && provider === 'openai' && Array.isArray(value)) {
      changes.push({
        path: `${path}.oneOf`,
        action: '重写 oneOf → anyOf',
        reason: 'OpenAI Structured Outputs 仅支持 anyOf，不支持 oneOf'
      })
      const existingAnyOf = Array.isArray(out.anyOf) ? out.anyOf : []
      out.anyOf = [
        ...existingAnyOf,
        ...value.map((branch, idx) => transformStrictNode(branch, `${path}.anyOf[${idx}]`, provider, changes, warnings))
      ]
      continue
    }

    if (key === 'properties' || key === 'required' || key === 'additionalProperties') {
      continue
    }

    if (key === 'items') {
      if (isPlainObject(value)) {
        out.items = transformStrictNode(value, `${path}[]`, provider, changes, warnings)
      } else if (Array.isArray(value)) {
        out.items = value.map((item, idx) => transformStrictNode(item, `${path}[${idx}]`, provider, changes, warnings))
      }
      continue
    }

    if ((key === 'anyOf' || key === 'oneOf' || key === 'allOf') && Array.isArray(value)) {
      out[key] = value.map((branch, idx) =>
        transformStrictNode(branch, `${path}.${key}[${idx}]`, provider, changes, warnings)
      )
      continue
    }

    if ((key === '$defs' || key === 'definitions') && isPlainObject(value)) {
      const nextDefs = {}
      for (const [defName, defSchema] of Object.entries(value)) {
        nextDefs[defName] = transformStrictNode(defSchema, `${path}.${key}.${defName}`, provider, changes, warnings)
      }
      out[key] = nextDefs
      continue
    }

    out[key] = value
  }

  if (isObjectSchema(node)) {
    if (!out.type) {
      out.type = 'object'
      changes.push({
        path,
        action: '补全 type: "object"',
        reason: '包含 properties 的对象节点需显式声明 type: "object"'
      })
    }

    if (isPlainObject(node.properties)) {
      const origRequired = new Set(Array.isArray(node.required) ? node.required : [])
      const propKeys = Object.keys(node.properties)

      for (const reqKey of origRequired) {
        if (!Object.prototype.hasOwnProperty.call(node.properties, reqKey)) {
          warnings.push(`${path}: required 中包含未在 properties 定义的字段「${reqKey}」，已忽略`)
        }
      }

      const nextProperties = {}
      for (const propKey of propKeys) {
        const propPath = `${path}.${propKey}`
        let transformedProp = transformStrictNode(node.properties[propKey], propPath, provider, changes, warnings)
        if (!origRequired.has(propKey)) {
          transformedProp = makeNullableStrict(transformedProp)
          changes.push({
            path: propPath,
            action: '加入 required 并转为可空',
            reason: `${providerLabel} 要求所有属性出现在 required 中，原可选字段已允许 null`
          })
        }
        nextProperties[propKey] = transformedProp
      }

      out.properties = nextProperties
      out.required = propKeys
    } else if (Array.isArray(node.required)) {
      out.required = [...node.required]
    }

    if (node.additionalProperties !== false) {
      changes.push({
        path,
        action: '设置 additionalProperties: false',
        reason: `${providerLabel} 要求每个 object 节点显式关闭额外属性`
      })
    }
    out.additionalProperties = false
  }

  return out
}

function resolveLocalRef(ref, rootSchema) {
  if (typeof ref !== 'string' || !ref.startsWith('#/')) return null
  const segments = ref
    .slice(2)
    .split('/')
    .map(part => part.replace(/~1/g, '/').replace(/~0/g, '~'))
  let current = rootSchema
  for (const segment of segments) {
    if (!isPlainObject(current) || !Object.prototype.hasOwnProperty.call(current, segment)) return null
    current = current[segment]
  }
  return isPlainObject(current) ? current : null
}

function transformGeminiNode(node, path, rootSchema, changes, warnings, refStack) {
  if (!isPlainObject(node)) return node

  if (typeof node.$ref === 'string') {
    const ref = node.$ref
    if (refStack.has(ref)) {
      warnings.push(`${path}: 检测到循环引用 ${ref}，Gemini OpenAPI 3.0 responseSchema 无法直接内联循环 $ref`)
      return { type: 'OBJECT', description: node.description || `Circular ref: ${ref}` }
    }
    const target = resolveLocalRef(ref, rootSchema)
    if (target) {
      changes.push({
        path,
        action: `内联 $ref（${ref}）`,
        reason: 'Gemini responseSchema 不支持本地 $ref/$defs，已自动内联展开'
      })
      const nextStack = new Set(refStack)
      nextStack.add(ref)
      const merged = { ...target }
      if (node.description && !merged.description) merged.description = node.description
      return transformGeminiNode(merged, path, rootSchema, changes, warnings, nextStack)
    }
    warnings.push(`${path}: 无法解析外部或无效的 $ref（${ref}）`)
  }

  const out = {}

  for (const [key, value] of Object.entries(node)) {
    if (GEMINI_UNSUPPORTED_KEYWORDS.includes(key)) {
      changes.push({
        path: `${path}.${key}`,
        action: `移除 ${key}`,
        reason: `Gemini OpenAPI 3.0 responseSchema 不支持 ${key} 关键字`
      })
      continue
    }

    if (key === 'format') {
      if (typeof value === 'string' && GEMINI_SUPPORTED_FORMATS.has(value)) {
        out.format = value
      } else {
        changes.push({
          path: `${path}.format`,
          action: `移除 format: "${value}"`,
          reason: 'Gemini responseSchema 仅支持 enum、date-time 及数值位宽 format'
        })
      }
      continue
    }

    if (key === 'const') {
      out.enum = [value]
      changes.push({
        path: `${path}.const`,
        action: '重写 const → enum',
        reason: 'Gemini responseSchema 不支持 const，已转换为单值 enum'
      })
      continue
    }

    if (key === 'type') {
      if (Array.isArray(value)) {
        const hasNull = value.includes('null')
        const nonNull = value.filter(item => item !== 'null')
        if (nonNull.length === 1) {
          const upper = GEMINI_TYPE_MAP[String(nonNull[0]).toLowerCase()] || String(nonNull[0]).toUpperCase()
          out.type = upper
          if (hasNull) out.nullable = true
          changes.push({
            path,
            action: hasNull ? `转为 ${upper} + nullable: true` : `转为 ${upper}`,
            reason: 'Gemini responseSchema 不支持数组形式的 type 联合类型'
          })
        } else if (nonNull.length > 1) {
          out.anyOf = nonNull.map(item => ({
            type: GEMINI_TYPE_MAP[String(item).toLowerCase()] || String(item).toUpperCase()
          }))
          if (hasNull) out.nullable = true
          changes.push({
            path,
            action: '拆分多类型数组为 anyOf',
            reason: 'Gemini responseSchema 不支持多类型数组 type'
          })
          warnings.push(`${path}: 多类型联合（${nonNull.join(' | ')}）在部分 Gemini 模型上兼容性有限`)
        } else {
          out.type = 'STRING'
          out.nullable = true
          warnings.push(`${path}: Gemini 不支持纯 null 类型，已回退为可空 STRING`)
        }
      } else if (typeof value === 'string') {
        const lowered = value.toLowerCase()
        if (lowered === 'null') {
          out.type = 'STRING'
          out.nullable = true
          warnings.push(`${path}: Gemini 不支持纯 null 类型，已回退为可空 STRING`)
        } else {
          const upper = GEMINI_TYPE_MAP[lowered] || value.toUpperCase()
          out.type = upper
          if (value !== upper) {
            changes.push({
              path,
              action: `类型大写化（${value} → ${upper}）`,
              reason: 'Gemini OpenAPI 3.0 responseSchema 要求类型名大写'
            })
          }
        }
      }
      continue
    }

    if (key === 'properties' && isPlainObject(value)) {
      const nextProps = {}
      for (const [propKey, propSchema] of Object.entries(value)) {
        nextProps[propKey] = transformGeminiNode(
          propSchema,
          `${path}.${propKey}`,
          rootSchema,
          changes,
          warnings,
          refStack
        )
      }
      out.properties = nextProps
      continue
    }

    if (key === 'required' && Array.isArray(value)) {
      if (isPlainObject(node.properties)) {
        const valid = value.filter(reqKey => Object.prototype.hasOwnProperty.call(node.properties, reqKey))
        if (valid.length !== value.length) {
          warnings.push(`${path}: required 中包含未定义的字段，已自动过滤`)
        }
        if (valid.length) out.required = valid
      } else if (value.length) {
        out.required = [...value]
      }
      continue
    }

    if (key === 'items') {
      if (isPlainObject(value)) {
        out.items = transformGeminiNode(value, `${path}[]`, rootSchema, changes, warnings, refStack)
      }
      continue
    }

    if ((key === 'anyOf' || key === 'oneOf') && Array.isArray(value)) {
      const nonNullBranches = value.filter(branch => !(isPlainObject(branch) && branch.type === 'null'))
      const hasNullBranch = nonNullBranches.length < value.length
      if (hasNullBranch && nonNullBranches.length === 1) {
        const inner = transformGeminiNode(nonNullBranches[0], path, rootSchema, changes, warnings, refStack)
        Object.assign(out, inner, { nullable: true })
        changes.push({
          path,
          action: `简化 ${key} 可空分支为 nullable: true`,
          reason: 'Gemini responseSchema 推荐使用 nullable: true 表示可空字段'
        })
      } else {
        if (key === 'oneOf') {
          changes.push({
            path: `${path}.oneOf`,
            action: '重写 oneOf → anyOf',
            reason: 'Gemini responseSchema 优先使用 anyOf 表示多分支类型'
          })
        }
        out.anyOf = nonNullBranches.map((branch, idx) =>
          transformGeminiNode(branch, `${path}.anyOf[${idx}]`, rootSchema, changes, warnings, refStack)
        )
        if (hasNullBranch) out.nullable = true
      }
      continue
    }

    if (key === 'allOf' && Array.isArray(value)) {
      warnings.push(`${path}: Gemini responseSchema 对 allOf 支持有限，建议手动合并属性`)
      out.allOf = value.map((branch, idx) =>
        transformGeminiNode(branch, `${path}.allOf[${idx}]`, rootSchema, changes, warnings, refStack)
      )
      continue
    }

    out[key] = value
  }

  if (!out.type && isPlainObject(out.properties)) {
    out.type = 'OBJECT'
    changes.push({
      path,
      action: '补全 type: "OBJECT"',
      reason: '包含 properties 的对象节点需显式声明 OBJECT 类型'
    })
  }

  return out
}

export function convertToStrictSchema(schema, provider = 'openai', { rootName = 'response_schema' } = {}) {
  let parsed = schema
  if (typeof schema === 'string') {
    const trimmed = schema.trim()
    if (!trimmed) throw new Error('请输入 JSON Schema')
    try {
      parsed = JSON.parse(trimmed)
    } catch (cause) {
      throw new Error(`JSON 解析失败：${cause instanceof Error ? cause.message : String(cause)}`)
    }
  }

  if (!isPlainObject(parsed)) {
    throw new Error('输入必须是 JSON Schema 对象（顶层为 { ... }）')
  }

  if (!SCHEMA_PROVIDERS[provider]) {
    throw new Error(`不支持的目标平台：${provider}`)
  }

  const changes = []
  const warnings = []

  if (provider === 'gemini') {
    const output = transformGeminiNode(parsed, '$', parsed, changes, warnings, new Set())
    return { output, changes, warnings }
  }

  const transformed = transformStrictNode(parsed, '$', provider, changes, warnings)

  if (provider === 'openai') {
    if (transformed.type !== 'object') {
      warnings.push('OpenAI Structured Outputs 要求顶层 Schema 为 type: "object"')
    }
    const rawName = String(rootName ?? '').trim() || 'response_schema'
    const sanitizedName = rawName.replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 64) || 'response_schema'
    if (sanitizedName !== rawName) {
      warnings.push(`Schema 名称已规范化为「${sanitizedName}」（仅允许字母、数字、下划线与连字符）`)
    }
    return {
      output: {
        type: 'json_schema',
        json_schema: {
          name: sanitizedName,
          strict: true,
          schema: transformed
        }
      },
      changes,
      warnings
    }
  }

  // anthropic
  return {
    output: transformed,
    changes,
    warnings
  }
}

export default {
  render(container) {
    let provider = 'openai'

    const providerGroup = createSegmentedGroup(
      PROVIDER_OPTIONS,
      value => {
        provider = value
        syncProviderUi()
        run()
      },
      { label: '目标平台' }
    )

    const rootNameInput = createElement('input', {
      className: 'option-input',
      value: 'order_extraction',
      placeholder: 'response_schema',
      'aria-label': '根 Schema 名称',
      style: { width: '190px', fontFamily: 'var(--font-mono)' }
    })

    const rootNameWrap = createElement(
      'div',
      { style: { display: 'inline-flex', alignItems: 'center', gap: 'var(--space-sm)' } },
      [
        createElement('span', { className: 'option-label', textContent: 'Schema 名称' }),
        rootNameInput
      ]
    )

    const providerDesc = createElement('span', { className: 'sub-label' })

    function syncProviderUi() {
      const info = SCHEMA_PROVIDERS[provider]
      providerDesc.textContent = info?.description || ''
      rootNameInput.disabled = provider !== 'openai'
      rootNameWrap.style.opacity = provider === 'openai' ? '1' : '0.55'
    }

    const optionBar = createElement('div', { className: 'option-row' }, [
      providerGroup,
      rootNameWrap,
      providerDesc
    ])

    const inputTextarea = createElement('textarea', {
      className: 'textarea large',
      rows: 16,
      placeholder: '粘贴标准 JSON Schema（Draft-07 / 2020-12）…',
      'aria-label': '原始 JSON Schema'
    })
    const errorEl = createElement('div', { className: 'error-text' })

    const outputTextarea = createElement('textarea', {
      className: 'textarea large',
      readOnly: true,
      rows: 16,
      placeholder: '转换后的目标平台 Schema 将显示在此…',
      'aria-label': '转换后的严格 Schema'
    })

    const warningsHost = createElement('div')
    const changesHost = createElement('div')

    function renderWarnings(warnings) {
      if (!warnings.length) {
        warningsHost.replaceChildren()
        return
      }
      warningsHost.replaceChildren(
        createElement(
          'ul',
          {
            style: {
              margin: '0',
              padding: '10px 14px 10px 28px',
              fontSize: 'var(--font-size-xs)',
              lineHeight: '1.6',
              color: 'var(--color-warning-text)',
              background: 'var(--color-warning-soft)',
              border: '1px solid var(--color-warning-border)',
              borderRadius: 'var(--radius-sm)'
            }
          },
          warnings.map(msg => createElement('li', { textContent: msg }))
        )
      )
    }

    function renderChanges(changes) {
      if (!changes.length) {
        changesHost.replaceChildren(
          createElement('div', {
            className: 'form-hint',
            textContent: '当前 Schema 无需兼容性改写，或尚未输入内容。'
          })
        )
        return
      }

      const summary = createElement('div', {
        className: 'form-hint',
        textContent: `共执行 ${changes.length} 项自动兼容改写：`
      })

      const table = createElement('table', { className: 'result-table' }, [
        createElement('thead', {}, [
          createElement('tr', {}, ['路径', '操作', '原因'].map(title => createElement('th', { textContent: title })))
        ]),
        createElement(
          'tbody',
          {},
          changes.map(item =>
            createElement('tr', {}, [
              createElement('td', { className: 'code-text', textContent: item.path }),
              createElement('td', {}, [
                createElement('span', {
                  textContent: item.action,
                  style: {
                    display: 'inline-block',
                    padding: '2px 7px',
                    fontSize: 'var(--font-size-xs)',
                    color: 'var(--color-primary)',
                    background: 'var(--color-primary-light)',
                    border: '1px solid var(--color-primary-border)',
                    borderRadius: 'var(--radius-sm)'
                  }
                })
              ]),
              createElement('td', { textContent: item.reason })
            ])
          )
        )
      ])

      const tableWrap = createElement('div', {}, [table])
      createTableScroll(table, '兼容性变更清单表格')
      changesHost.replaceChildren(createElement('div', { className: 'tool-stack' }, [summary, tableWrap]))
    }

    function run() {
      errorEl.textContent = ''
      const raw = inputTextarea.value.trim()
      if (!raw) {
        outputTextarea.value = ''
        renderWarnings([])
        renderChanges([])
        return
      }
      try {
        const result = convertToStrictSchema(raw, provider, {
          rootName: rootNameInput.value.trim() || 'response_schema'
        })
        outputTextarea.value = JSON.stringify(result.output, null, 2)
        renderWarnings(result.warnings)
        renderChanges(result.changes)
      } catch (cause) {
        outputTextarea.value = ''
        errorEl.textContent = cause instanceof Error ? cause.message : String(cause)
        renderWarnings([])
        renderChanges([])
      }
    }

    inputTextarea.addEventListener('input', run)
    rootNameInput.addEventListener('input', run)

    const sampleBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '示例数据',
      onClick: () => {
        inputTextarea.value = JSON.stringify(SAMPLE_SCHEMA, null, 2)
        run()
      }
    })

    const clearBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '清空',
      onClick: () => {
        inputTextarea.value = ''
        run()
      }
    })

    const inputSection = createSection(
      '输入 JSON Schema',
      createElement('div', { className: 'tool-stack' }, [inputTextarea, errorEl]),
      [sampleBtn, clearBtn]
    )

    const outputSection = createSection(
      '转换结果',
      createElement('div', { className: 'tool-stack' }, [outputTextarea, warningsHost]),
      [createCopyButton(() => outputTextarea.value)]
    )

    const changesSection = createSection('兼容性变更清单', changesHost)

    syncProviderUi()
    inputTextarea.value = JSON.stringify(SAMPLE_SCHEMA, null, 2)
    run()

    // Top-level structure designed for applyTwoColumnLayout:
    // [optionBar] stays full-width; [inputSection] goes left; [outputSection, changesSection] go right.
    container.append(optionBar, inputSection, outputSection, changesSection)
  }
}
