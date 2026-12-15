import {
  createCopyButton,
  createElement,
  createSection,
  createSegmentedGroup,
  createTableScroll
} from '../../utils/dom.js'

export const SNOWFLAKE_PRESETS = {
  twitter: {
    id: 'twitter',
    label: 'Twitter / 标准 (41-5-5-12)',
    epoch: 1288834974657n,
    timestampBits: 41,
    datacenterBits: 5,
    workerBits: 5,
    sequenceBits: 12
  },
  discord: {
    id: 'discord',
    label: 'Discord (41-5-5-12)',
    epoch: 1420070400000n,
    timestampBits: 41,
    datacenterBits: 5,
    workerBits: 5,
    sequenceBits: 12
  },
  instagram: {
    id: 'instagram',
    label: 'Instagram (41-13-10)',
    epoch: 1314220021721n,
    timestampBits: 41,
    datacenterBits: 0,
    workerBits: 13,
    sequenceBits: 10
  },
  custom: {
    id: 'custom',
    label: '自定义 Epoch',
    epoch: 1288834974657n,
    timestampBits: 41,
    datacenterBits: 5,
    workerBits: 5,
    sequenceBits: 12
  }
}

function resolveConfig(config) {
  let base = SNOWFLAKE_PRESETS.twitter
  if (typeof config === 'string') {
    if (!SNOWFLAKE_PRESETS[config]) throw new Error(`未知的 Snowflake 预设：${config}`)
    base = SNOWFLAKE_PRESETS[config]
  } else if (config && typeof config === 'object') {
    base = { ...SNOWFLAKE_PRESETS.twitter, ...config }
  }

  let epoch
  try {
    epoch = typeof base.epoch === 'bigint' ? base.epoch : BigInt(String(base.epoch).trim())
  } catch {
    throw new Error('Epoch 必须是有效的毫秒级整数时间戳')
  }
  if (epoch < 0n) throw new Error('Epoch 不能为负数')

  const timestampBits = Number(base.timestampBits ?? 41)
  const datacenterBits = Number(base.datacenterBits ?? 5)
  const workerBits = Number(base.workerBits ?? 5)
  const sequenceBits = Number(base.sequenceBits ?? 12)
  const totalUsed = timestampBits + datacenterBits + workerBits + sequenceBits

  if (
    !Number.isInteger(timestampBits) || timestampBits <= 0 ||
    !Number.isInteger(datacenterBits) || datacenterBits < 0 ||
    !Number.isInteger(workerBits) || workerBits < 0 ||
    !Number.isInteger(sequenceBits) || sequenceBits < 0 ||
    totalUsed > 64
  ) {
    throw new Error('位段配置无效：各字段位数必须为非负整数且总位数不超过 64')
  }

  return {
    epoch,
    timestampBits,
    datacenterBits,
    workerBits,
    sequenceBits,
    signBits: 64 - totalUsed
  }
}

function formatLocalDateTime(ms) {
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return 'Invalid Date'
  const pad2 = n => String(n).padStart(2, '0')
  const pad3 = n => String(n).padStart(3, '0')
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}.${pad3(date.getMilliseconds())}`
}

function toDatetimeLocalInputValue(ms) {
  const date = new Date(ms)
  const pad2 = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

export function decodeSnowflake(idStr, config = SNOWFLAKE_PRESETS.twitter) {
  const raw = String(idStr ?? '').trim()
  if (!raw) throw new Error('请输入 Snowflake ID')
  if (!/^\d+$/.test(raw)) throw new Error(`无效的 Snowflake ID："${raw}"（必须为非负十进制整数）`)

  const cfg = resolveConfig(config)
  const id = BigInt(raw)
  const maxAllowed = cfg.signBits > 0 ? (1n << BigInt(64 - cfg.signBits)) - 1n : (1n << 64n) - 1n
  if (id > maxAllowed) {
    throw new Error(`Snowflake ID 超出 ${64 - cfg.signBits} 位允许范围：${raw}`)
  }

  const seqShift = 0n
  const workerShift = BigInt(cfg.sequenceBits)
  const dcShift = BigInt(cfg.sequenceBits + cfg.workerBits)
  const tsShift = BigInt(cfg.sequenceBits + cfg.workerBits + cfg.datacenterBits)

  const seqMask = (1n << BigInt(cfg.sequenceBits)) - 1n
  const workerMask = (1n << BigInt(cfg.workerBits)) - 1n
  const dcMask = cfg.datacenterBits > 0 ? (1n << BigInt(cfg.datacenterBits)) - 1n : 0n
  const tsMask = (1n << BigInt(cfg.timestampBits)) - 1n

  const sequence = Number((id >> seqShift) & seqMask)
  const workerId = Number((id >> workerShift) & workerMask)
  const datacenterId = cfg.datacenterBits > 0 ? Number((id >> dcShift) & dcMask) : 0
  const timestampDelta = (id >> tsShift) & tsMask
  const timestampMs = Number(cfg.epoch + timestampDelta)

  const isoTime = new Date(timestampMs).toISOString()
  const localTime = formatLocalDateTime(timestampMs)
  const binary64 = id.toString(2).padStart(64, '0')

  const bitSegments = []
  let cursor = 0
  const pushSegment = (key, label, length, value) => {
    if (length <= 0) return
    bitSegments.push({
      key,
      label,
      bits: binary64.slice(cursor, cursor + length),
      start: cursor,
      length,
      value
    })
    cursor += length
  }

  pushSegment('sign', '符号位', cfg.signBits, 0)
  pushSegment('timestamp', '时间戳', cfg.timestampBits, timestampMs)
  pushSegment('datacenter', '机房 ID', cfg.datacenterBits, datacenterId)
  pushSegment('worker', cfg.datacenterBits > 0 ? '机器 ID' : '分片 / 机器 ID', cfg.workerBits, workerId)
  pushSegment('sequence', '序列号', cfg.sequenceBits, sequence)

  return {
    id: id.toString(),
    timestampMs,
    isoTime,
    localTime,
    datacenterId,
    workerId,
    sequence,
    binary64,
    bitSegments
  }
}

export function encodeSnowflake(
  { timestampMs, datacenterId = 0, workerId = 0, sequence = 0 } = {},
  config = SNOWFLAKE_PRESETS.twitter
) {
  const cfg = resolveConfig(config)
  const tsNum = Number(timestampMs)
  if (!Number.isFinite(tsNum)) throw new Error('timestampMs 必须是有效的毫秒时间戳')

  const delta = BigInt(Math.trunc(tsNum)) - cfg.epoch
  const maxDelta = (1n << BigInt(cfg.timestampBits)) - 1n
  if (delta < 0n) throw new Error(`时间戳早于当前 Epoch (${cfg.epoch.toString()})`)
  if (delta > maxDelta) throw new Error('时间戳超出当前位段可表示的最大范围')

  const dc = Number(datacenterId)
  const wk = Number(workerId)
  const seq = Number(sequence)

  const maxDc = cfg.datacenterBits > 0 ? (1 << cfg.datacenterBits) - 1 : 0
  const maxWk = (1 << cfg.workerBits) - 1
  const maxSeq = (1 << cfg.sequenceBits) - 1

  if (!Number.isInteger(dc) || dc < 0 || dc > maxDc) {
    throw new Error(`机房 ID 必须在 0 ~ ${maxDc} 之间`)
  }
  if (!Number.isInteger(wk) || wk < 0 || wk > maxWk) {
    throw new Error(`机器 ID 必须在 0 ~ ${maxWk} 之间`)
  }
  if (!Number.isInteger(seq) || seq < 0 || seq > maxSeq) {
    throw new Error(`序列号必须在 0 ~ ${maxSeq} 之间`)
  }

  const tsShift = BigInt(cfg.datacenterBits + cfg.workerBits + cfg.sequenceBits)
  const dcShift = BigInt(cfg.workerBits + cfg.sequenceBits)
  const wkShift = BigInt(cfg.sequenceBits)

  const id = (delta << tsShift) | (BigInt(dc) << dcShift) | (BigInt(wk) << wkShift) | BigInt(seq)
  return id.toString()
}

export function getSnowflakeRange(startMs, endMs, config = SNOWFLAKE_PRESETS.twitter) {
  const cfg = resolveConfig(config)
  const start = Number(startMs)
  const end = Number(endMs)
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    throw new Error('请输入有效的开始与结束时间')
  }
  if (end < start) throw new Error('结束时间不能早于开始时间')

  const maxDc = cfg.datacenterBits > 0 ? (1 << cfg.datacenterBits) - 1 : 0
  const maxWk = (1 << cfg.workerBits) - 1
  const maxSeq = (1 << cfg.sequenceBits) - 1

  const minId = encodeSnowflake({ timestampMs: start, datacenterId: 0, workerId: 0, sequence: 0 }, cfg)
  const maxId = encodeSnowflake({ timestampMs: end, datacenterId: maxDc, workerId: maxWk, sequence: maxSeq }, cfg)
  return {
    minId,
    maxId,
    sqlClause: `WHERE id >= ${minId} AND id <= ${maxId}`
  }
}

const SEGMENT_STYLES = {
  sign: {
    color: 'var(--color-text-muted)',
    background: 'var(--color-bg-secondary)',
    border: '1px solid var(--color-border)'
  },
  timestamp: {
    color: 'var(--color-primary)',
    background: 'var(--color-primary-light)',
    border: '1px solid var(--color-primary-border)'
  },
  datacenter: {
    color: 'var(--color-accent)',
    background: 'var(--color-accent-soft)',
    border: '1px solid var(--color-border)'
  },
  worker: {
    color: 'var(--color-warning-text)',
    background: 'var(--color-warning-soft)',
    border: '1px solid var(--color-warning-border)'
  },
  sequence: {
    color: 'var(--color-success-text)',
    background: 'var(--color-success-soft)',
    border: '1px solid var(--color-success-border)'
  }
}

function buildSampleIdsForConfig(config) {
  const cfg = resolveConfig(config)
  const baseTs = Number(cfg.epoch) + 410000000000
  const maxDc = cfg.datacenterBits > 0 ? Math.min(3, (1 << cfg.datacenterBits) - 1) : 0
  return [
    encodeSnowflake({ timestampMs: baseTs, datacenterId: maxDc, workerId: 7, sequence: 12 }, cfg),
    encodeSnowflake({ timestampMs: baseTs + 3600000, datacenterId: maxDc, workerId: 14, sequence: 512 }, cfg),
    encodeSnowflake({ timestampMs: baseTs + 86400000, datacenterId: 0, workerId: 2, sequence: 1 }, cfg)
  ]
}

export default {
  render(container) {
    container.classList.add('tool-wide')

    let currentPreset = 'twitter'
    let decodedList = []
    let inspectedIndex = 0

    const presetGroup = createSegmentedGroup(
      [
        { value: 'twitter', label: 'Twitter / 标准 (41-5-5-12)' },
        { value: 'discord', label: 'Discord' },
        { value: 'instagram', label: 'Instagram (41-13-10)' },
        { value: 'custom', label: '自定义 Epoch' }
      ],
      value => {
        currentPreset = value
        const preset = SNOWFLAKE_PRESETS[value]
        if (value !== 'custom') {
          epochInput.value = preset.epoch.toString()
        }
        updateEpochHint()
        if (idInput.value.trim()) parseAll()
        if (startInput.value && endInput.value) computeRange()
      },
      { label: 'Snowflake 预设规格' }
    )

    const epochInput = createElement('input', {
      className: 'input',
      type: 'text',
      value: SNOWFLAKE_PRESETS.twitter.epoch.toString(),
      placeholder: '毫秒时间戳，例如 1288834974657',
      'aria-label': 'Epoch 起始毫秒时间戳'
    })

    const epochHint = createElement('div', { className: 'form-hint' })

    const updateEpochHint = () => {
      const val = epochInput.value.trim()
      if (/^\d+$/.test(val)) {
        const ms = Number(val)
        const iso = Number.isFinite(ms) ? new Date(ms).toISOString() : ''
        epochHint.textContent = iso ? `基准时间 (UTC)：${iso}` : '请输入有效的毫秒时间戳'
      } else {
        epochHint.textContent = '请输入有效的非负整数毫秒时间戳'
      }
    }

    const getActiveConfig = () => {
      const base = SNOWFLAKE_PRESETS[currentPreset] || SNOWFLAKE_PRESETS.twitter
      return {
        ...base,
        epoch: epochInput.value.trim()
      }
    }

    const idInput = createElement('textarea', {
      className: 'textarea',
      rows: 4,
      'aria-label': '输入一个或多个 Snowflake ID（每行一个）',
      placeholder: '输入单个或多个 Snowflake ID（支持换行或逗号分隔），例如：\n1541815603606036480'
    })

    const parseErrorEl = createElement('div', { className: 'error-text' })
    const bitBreakdownContainer = createElement('div', { className: 'tool-stack' })
    const resultTableContainer = createElement('div', { className: 'tool-stack' })

    const renderBitBreakdown = item => {
      bitBreakdownContainer.replaceChildren()
      if (!item) {
        bitBreakdownContainer.appendChild(
          createElement('div', {
            className: 'form-hint',
            textContent: '解析 Snowflake ID 后，这里将展示 64 位二进制分段可视化结构。'
          })
        )
        return
      }

      const headerLine = createElement('div', { className: 'stats-row' }, [
        createElement('div', { className: 'stat-item', style: { flex: '1 1 220px' } }, [
          createElement('span', { className: 'stat-label', textContent: '当前检视 ID', style: { whiteSpace: 'nowrap' } }),
          createElement('span', { className: 'stat-value', textContent: item.id, style: { whiteSpace: 'nowrap' } })
        ]),
        createElement('div', { className: 'stat-item', style: { flex: '1 1 240px' } }, [
          createElement('span', { className: 'stat-label', textContent: 'UTC 时间', style: { whiteSpace: 'nowrap' } }),
          createElement('span', { className: 'stat-value', textContent: item.isoTime, style: { whiteSpace: 'nowrap' } })
        ])
      ])

      const segmentsWrap = createElement('div', {
        style: {
          display: 'flex',
          flexWrap: 'wrap',
          gap: '8px',
          alignItems: 'stretch'
        }
      })

      for (const seg of item.bitSegments) {
        const theme = SEGMENT_STYLES[seg.key] || SEGMENT_STYLES.sign
        const card = createElement(
          'div',
          {
            style: {
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
              padding: '8px 10px',
              borderRadius: 'var(--radius-sm)',
              background: theme.background,
              border: theme.border,
              color: theme.color,
              minWidth: seg.length > 20 ? '260px' : '90px',
              flex: seg.length > 20 ? '2 1 280px' : '0 1 auto'
            }
          },
          [
            createElement('span', {
              textContent: `${seg.label} (${seg.length}位)`,
              style: { fontSize: 'var(--font-size-xs)', fontWeight: '600' }
            }),
            createElement('code', {
              textContent: seg.bits,
              style: {
                fontFamily: 'var(--font-mono)',
                fontSize: 'var(--font-size-xs)',
                letterSpacing: '0.06em',
                wordBreak: 'break-all'
              }
            }),
            createElement('span', {
              textContent: `= ${seg.value}`,
              style: { fontFamily: 'var(--font-mono)', fontSize: 'var(--font-size-xs)', opacity: '0.9' }
            })
          ]
        )
        segmentsWrap.appendChild(card)
      }

      bitBreakdownContainer.append(headerLine, segmentsWrap)
    }

    const renderResultTable = () => {
      resultTableContainer.replaceChildren()
      if (!decodedList.length) {
        resultTableContainer.appendChild(
          createElement('div', {
            className: 'form-hint',
            textContent: '暂无解析结果，输入雪花 ID 或点击「示例数据」查看解析详情。'
          })
        )
        renderBitBreakdown(null)
        return
      }

      const table = createElement('table', {
        className: 'result-table',
        style: { minWidth: '760px', whiteSpace: 'nowrap' }
      })
      table.appendChild(
        createElement('thead', {}, [
          createElement('tr', {}, [
            createElement('th', { textContent: 'Snowflake ID' }),
            createElement('th', { textContent: 'UTC 时间 (ISO 8601)' }),
            createElement('th', { textContent: '本地时间' }),
            createElement('th', { textContent: '时间戳 (ms)' }),
            createElement('th', { textContent: '机房' }),
            createElement('th', { textContent: '机器 / 分片' }),
            createElement('th', { textContent: '序列号' }),
            createElement('th', { textContent: '操作' })
          ])
        ])
      )

      const tbody = createElement('tbody')
      decodedList.forEach((item, idx) => {
        const isSelected = idx === inspectedIndex
        const tr = createElement(
          'tr',
          {
            style: {
              cursor: 'pointer',
              background: isSelected ? 'var(--color-primary-light)' : ''
            },
            onClick: () => {
              inspectedIndex = idx
              renderResultTable()
            }
          },
          [
            createElement('td', { textContent: item.id }),
            createElement('td', { textContent: item.isoTime }),
            createElement('td', { textContent: item.localTime }),
            createElement('td', { textContent: String(item.timestampMs) }),
            createElement('td', { textContent: String(item.datacenterId) }),
            createElement('td', { textContent: String(item.workerId) }),
            createElement('td', { textContent: String(item.sequence) }),
            createElement('td', {}, [
              createCopyButton(() => `${item.id} | ${item.isoTime} | dc=${item.datacenterId} worker=${item.workerId} seq=${item.sequence}`)
            ])
          ]
        )
        tbody.appendChild(tr)
      })

      table.appendChild(tbody)
      resultTableContainer.appendChild(table)
      createTableScroll(table, 'Snowflake 解析结果表格')
      renderBitBreakdown(decodedList[inspectedIndex] || decodedList[0])
    }

    const parseAll = () => {
      parseErrorEl.textContent = ''
      const tokens = idInput.value
        .split(/[\s,;]+/)
        .map(s => s.trim())
        .filter(Boolean)

      if (!tokens.length) {
        decodedList = []
        inspectedIndex = 0
        renderResultTable()
        return
      }

      try {
        const cfg = getActiveConfig()
        decodedList = tokens.map(token => decodeSnowflake(token, cfg))
        inspectedIndex = 0
        renderResultTable()
      } catch (err) {
        decodedList = []
        inspectedIndex = 0
        renderResultTable()
        parseErrorEl.textContent = err instanceof Error ? err.message : String(err)
      }
    }

    const parseBtn = createElement('button', {
      className: 'btn btn-primary',
      type: 'button',
      textContent: '解析 ID',
      onClick: parseAll
    })

    const sampleBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '示例数据',
      onClick: () => {
        try {
          const samples = buildSampleIdsForConfig(getActiveConfig())
          idInput.value = samples.join('\n')
          parseAll()
        } catch (err) {
          parseErrorEl.textContent = err instanceof Error ? err.message : String(err)
        }
      }
    })

    const generateNowBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '生成当前时间雪花 ID',
      onClick: () => {
        parseErrorEl.textContent = ''
        try {
          const cfg = getActiveConfig()
          const dc = cfg.datacenterBits > 0 ? 1 : 0
          const generated = encodeSnowflake(
            { timestampMs: Date.now(), datacenterId: dc, workerId: 3, sequence: Math.floor(Math.random() * 100) },
            cfg
          )
          idInput.value = generated
          parseAll()
        } catch (err) {
          parseErrorEl.textContent = err instanceof Error ? err.message : String(err)
        }
      }
    })

    const clearBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '清空',
      onClick: () => {
        idInput.value = ''
        parseErrorEl.textContent = ''
        decodedList = []
        inspectedIndex = 0
        renderResultTable()
      }
    })

    // Reverse lookup: Time range -> Snowflake ID range
    const nowMs = Date.now()
    const startInput = createElement('input', {
      className: 'input',
      type: 'datetime-local',
      value: toDatetimeLocalInputValue(nowMs - 24 * 3600 * 1000),
      'aria-label': '开始时间'
    })
    const endInput = createElement('input', {
      className: 'input',
      type: 'datetime-local',
      value: toDatetimeLocalInputValue(nowMs),
      'aria-label': '结束时间'
    })
    const rangeErrorEl = createElement('div', { className: 'error-text' })
    const rangeResultContainer = createElement('div', { className: 'tool-stack' })

    const computeRange = () => {
      rangeErrorEl.textContent = ''
      rangeResultContainer.replaceChildren()
      if (!startInput.value || !endInput.value) {
        rangeErrorEl.textContent = '请选择开始时间与结束时间'
        return
      }
      const startMs = new Date(startInput.value).getTime()
      const endMs = new Date(endInput.value).getTime()
      try {
        const range = getSnowflakeRange(startMs, endMs, getActiveConfig())
        const makeResultRow = (label, value) =>
          createElement('div', { className: 'inline-result' }, [
            createElement('span', { className: 'stat-label', textContent: label }),
            createElement('span', { className: 'result-value', textContent: value }),
            createCopyButton(() => value)
          ])
        rangeResultContainer.append(
          makeResultRow('最小 ID（下界）', range.minId),
          makeResultRow('最大 ID（上界）', range.maxId),
          makeResultRow('SQL 范围查询', range.sqlClause)
        )
      } catch (err) {
        rangeErrorEl.textContent = err instanceof Error ? err.message : String(err)
      }
    }

    const computeRangeBtn = createElement('button', {
      className: 'btn btn-primary',
      type: 'button',
      textContent: '计算 ID 区间',
      onClick: computeRange
    })

    const last24hBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '最近 24 小时',
      onClick: () => {
        const now = Date.now()
        startInput.value = toDatetimeLocalInputValue(now - 24 * 3600 * 1000)
        endInput.value = toDatetimeLocalInputValue(now)
        computeRange()
      }
    })

    epochInput.addEventListener('input', () => {
      if (currentPreset !== 'custom') {
        currentPreset = 'custom'
        presetGroup.setValue('custom')
      }
      updateEpochHint()
      if (idInput.value.trim()) parseAll()
    })

    idInput.addEventListener('input', parseAll)

    const configBody = createElement('div', { className: 'tool-stack' }, [
      presetGroup,
      createElement('div', { className: 'form-group' }, [
        createElement('label', { className: 'label', textContent: 'Epoch 起始时间（毫秒时间戳）' }),
        epochInput,
        epochHint
      ])
    ])

    const inputBody = createElement('div', { className: 'tool-stack' }, [
      idInput,
      createElement('div', { className: 'btn-group' }, [parseBtn, sampleBtn, generateNowBtn, clearBtn]),
      parseErrorEl
    ])

    const rangeBody = createElement('div', { className: 'tool-stack' }, [
      createElement('div', { className: 'form-row' }, [
        createElement('div', { className: 'form-group' }, [
          createElement('label', { className: 'label', textContent: '开始时间' }),
          startInput
        ]),
        createElement('div', { className: 'form-group' }, [
          createElement('label', { className: 'label', textContent: '结束时间' }),
          endInput
        ])
      ]),
      createElement('div', { className: 'btn-group' }, [computeRangeBtn, last24hBtn]),
      rangeErrorEl,
      rangeResultContainer
    ])

    container.append(
      createSection('算法规格与 Epoch 配置', configBody),
      createSection('解析 Snowflake 雪花 ID（支持批量）', inputBody),
      createSection('64 位二进制位段拆解', bitBreakdownContainer),
      createSection('解析结果明细', resultTableContainer),
      createSection('时间范围 → 雪花 ID 区间（SQL 范围查询辅助）', rangeBody)
    )

    updateEpochHint()
    renderResultTable()
    computeRange()
  }
}
