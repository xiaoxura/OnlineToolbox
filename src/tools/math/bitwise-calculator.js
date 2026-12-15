import '../../styles/tools/bitwise.css'
import {
  createElement,
  createSection,
  createCopyButton,
  createSegmentedGroup,
  createTableScroll
} from '../../utils/dom.js'

const VALID_WIDTHS = [8, 16, 32, 64]

function normalizeBits(bits) {
  const n = Number(bits)
  if (!Number.isInteger(n) || n < 1) {
    throw new RangeError(`无效位宽: ${bits}`)
  }
  return n
}

export function maskForWidth(bits) {
  const width = normalizeBits(bits)
  return (1n << BigInt(width)) - 1n
}

export function toUnsigned(val, bits) {
  const mask = maskForWidth(bits)
  return BigInt(val) & mask
}

export function toSigned(val, bits) {
  const width = normalizeBits(bits)
  const mask = (1n << BigInt(width)) - 1n
  const unsigned = BigInt(val) & mask
  const signBit = 1n << BigInt(width - 1)
  return unsigned >= signBit ? unsigned - (1n << BigInt(width)) : unsigned
}

export function computeBitwise(a, b, op, bits = 32) {
  const width = normalizeBits(bits)
  const mask = maskForWidth(width)
  const aU = toUnsigned(a ?? 0n, width)
  const bVal = b ?? 0n
  const bU = toUnsigned(bVal, width)
  const normalizedOp = String(op ?? '').trim().toUpperCase()

  switch (normalizedOp) {
    case 'AND':
    case '&':
      return (aU & bU) & mask
    case 'OR':
    case '|':
      return (aU | bU) & mask
    case 'XOR':
    case '^':
      return (aU ^ bU) & mask
    case 'NOT':
    case '~':
      return (~aU) & mask
    case 'SHL':
    case '<<': {
      const shift = BigInt(bVal)
      if (shift <= 0n) return aU
      if (shift >= BigInt(width)) return 0n
      return (aU << shift) & mask
    }
    case 'SHR':
    case '>>': {
      const shift = BigInt(bVal)
      if (shift <= 0n) return aU
      const signedA = toSigned(aU, width)
      if (shift >= BigInt(width)) return signedA < 0n ? mask : 0n
      return toUnsigned(signedA >> shift, width)
    }
    case 'USHR':
    case '>>>': {
      const shift = BigInt(bVal)
      if (shift <= 0n) return aU
      if (shift >= BigInt(width)) return 0n
      return (aU >> shift) & mask
    }
    default:
      throw new Error(`不支持的位运算符: ${op}`)
  }
}

export function formatBitsGrouped(val, bits = 32) {
  const width = normalizeBits(bits)
  const unsigned = toUnsigned(val ?? 0n, width)
  const padded = unsigned.toString(2).padStart(width, '0')
  const groups = []
  for (let i = 0; i < padded.length; i += 4) {
    groups.push(padded.slice(i, i + 4))
  }
  return groups.join(' ')
}

export function parseIntegerInput(raw) {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[\s_]+/g, '')
  if (!cleaned) return 0n

  const sign = cleaned.startsWith('-') ? -1n : 1n
  const body = cleaned.startsWith('-') || cleaned.startsWith('+') ? cleaned.slice(1) : cleaned
  if (!body) throw new Error('请输入有效整数')

  if (/^0[xX][0-9a-fA-F]+$/.test(body)) {
    return sign * BigInt(body)
  }
  if (/^0[bB][01]+$/.test(body)) {
    return sign * BigInt(body)
  }
  if (/^0[oO][0-7]+$/.test(body)) {
    return sign * BigInt(body)
  }
  if (/^\d+$/.test(body)) {
    return sign * BigInt(body)
  }
  throw new Error('支持十进制、0x 十六进制、0b 二进制、0o 八进制整数')
}

const OPERATORS = [
  { value: 'AND', label: 'AND (&)', symbol: '&' },
  { value: 'OR', label: 'OR (|)', symbol: '|' },
  { value: 'XOR', label: 'XOR (^)', symbol: '^' },
  { value: 'NOT', label: 'NOT (~)', symbol: '~' },
  { value: 'SHL', label: '左移 (<<)', symbol: '<<' },
  { value: 'SHR', label: '算术右移 (>>)', symbol: '>>' },
  { value: 'USHR', label: '逻辑右移 (>>>)', symbol: '>>>' }
]

const SHIFT_OPS = new Set(['SHL', 'SHR', 'USHR'])

function formatHex(unsigned, bits) {
  const hexDigits = Math.ceil(bits / 4)
  return `0x${unsigned.toString(16).toUpperCase().padStart(hexDigits, '0')}`
}

export default {
  render(container) {
    container.classList.add('tool-wide')

    let bitWidth = 32
    let currentOp = 'AND'
    let operandA = 0n
    let operandB = 0n
    let lastResult = 0n

    const widthGroup = createSegmentedGroup(
      VALID_WIDTHS.map(w => ({ value: String(w), label: `${w} 位` })),
      val => {
        bitWidth = Number(val)
        operandA = toUnsigned(operandA, bitWidth)
        rebuildBitGrids()
        recompute()
      },
      { label: '整数位宽' }
    )
    widthGroup.setValue('32')

    const inputA = createElement('input', {
      className: 'input',
      type: 'text',
      value: '0',
      placeholder: '例如 42、-16、0xFF0A、0b10110011',
      'aria-label': '操作数 A'
    })

    const opSelect = createElement(
      'select',
      {
        className: 'select',
        'aria-label': '位运算符'
      },
      OPERATORS.map(item => createElement('option', { value: item.value, textContent: item.label }))
    )

    const labelB = createElement('label', { className: 'label', textContent: '操作数 B' })
    const inputB = createElement('input', {
      className: 'input',
      type: 'text',
      value: '0',
      placeholder: '例如 15、0x0F、0b1111',
      'aria-label': '操作数 B'
    })

    const errorEl = createElement('div', { className: 'error-text' })

    const sampleBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '示例数据',
      onClick: () => {
        bitWidth = 32
        widthGroup.setValue('32')
        currentOp = 'XOR'
        opSelect.value = 'XOR'
        inputA.value = '0xA5F01234'
        inputB.value = '0x00FF00FF'
        rebuildBitGrids()
        recompute()
      }
    })

    const clearBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '清空',
      onClick: () => {
        inputA.value = '0'
        inputB.value = '0'
        operandA = 0n
        operandB = 0n
        errorEl.textContent = ''
        recompute()
      }
    })

    const toolbar = createElement('div', { className: 'bitwise-toolbar' }, [
      createElement('div', { className: 'option-row' }, [
        createElement('span', { className: 'option-label', textContent: '位宽' }),
        widthGroup
      ]),
      createElement('div', { className: 'btn-group' }, [sampleBtn, clearBtn])
    ])

    const inputsGrid = createElement('div', { className: 'bitwise-inputs-grid' }, [
      createElement('div', { className: 'form-group' }, [
        createElement('label', { className: 'label', textContent: '操作数 A（支持十进制 / 0x / 0b / 0o）' }),
        inputA
      ]),
      createElement('div', { className: 'form-group' }, [
        createElement('label', { className: 'label', textContent: '运算符' }),
        opSelect
      ]),
      createElement('div', { className: 'form-group' }, [labelB, inputB])
    ])

    const inputSection = createSection(
      '位运算配置',
      createElement('div', { className: 'tool-stack' }, [toolbar, inputsGrid, errorEl])
    )

    // Interactive bit-toggle grid for Operand A
    const gridAEl = createElement('div', { className: 'bitwise-nibbles' })
    const aMetaHex = createElement('span', { className: 'code-text' })

    const setZeroBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '全置 0',
      onClick: () => {
        operandA = 0n
        inputA.value = '0'
        recompute()
      }
    })
    const setOnesBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '全置 1',
      onClick: () => {
        operandA = maskForWidth(bitWidth)
        inputA.value = formatHex(operandA, bitWidth)
        recompute()
      }
    })
    const invertABtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '按位取反',
      onClick: () => {
        operandA = (~operandA) & maskForWidth(bitWidth)
        inputA.value = formatHex(operandA, bitWidth)
        recompute()
      }
    })

    const operandASection = createSection(
      '操作数 A 位切换面板（点击任意位翻转 0 / 1）',
      createElement('div', { className: 'tool-stack' }, [
        createElement('div', { className: 'bitwise-grid-meta' }, [
          createElement('span', { textContent: '按 4 位半字节 (Nibble) 分组，高位在左、低位在右' }),
          aMetaHex
        ]),
        gridAEl
      ]),
      [setZeroBtn, setOnesBtn, invertABtn]
    )

    // Result bit view & multi-base table
    const exprBanner = createElement('div', { className: 'bitwise-expr-banner' })
    const gridResEl = createElement('div', { className: 'bitwise-nibbles' })

    const baseRows = [
      { key: 'unsigned', label: '十进制无符号' },
      { key: 'signed', label: '十进制有符号 (补码)' },
      { key: 'hex', label: '十六进制' },
      { key: 'oct', label: '八进制' },
      { key: 'bin', label: '二进制' }
    ]

    const baseCells = {}
    const tableBody = createElement(
      'tbody',
      {},
      baseRows.map(row => {
        const valueCell = createElement('td', { className: 'bitwise-base-value', textContent: '0' })
        baseCells[row.key] = valueCell
        const copyBtn = createCopyButton(() => valueCell.textContent)
        return createElement('tr', {}, [
          createElement('td', { className: 'bitwise-base-label', textContent: row.label }),
          valueCell,
          createElement('td', {}, [copyBtn])
        ])
      })
    )

    const resultTable = createElement('table', { className: 'result-table' }, [
      createElement('thead', {}, [
        createElement('tr', {}, [
          createElement('th', { textContent: '表示形式' }),
          createElement('th', { textContent: '计算结果' }),
          createElement('th', { textContent: '复制' })
        ])
      ]),
      tableBody
    ])

    const tableHolder = createElement('div', {}, [resultTable])
    createTableScroll(resultTable, '多进制位运算结果表')

    const resultSection = createSection(
      '运算结果可视化与多进制对照',
      createElement('div', { className: 'tool-stack' }, [exprBanner, gridResEl, tableHolder])
    )

    let aBitButtons = []
    let resBitCells = []

    function rebuildBitGrids() {
      gridAEl.replaceChildren()
      gridResEl.replaceChildren()
      aBitButtons = new Array(bitWidth)
      resBitCells = new Array(bitWidth)

      for (let hi = bitWidth - 1; hi >= 0; hi -= 4) {
        const lo = Math.max(0, hi - 3)

        const aNibbleBits = createElement('div', { className: 'bitwise-nibble-bits' })
        const rNibbleBits = createElement('div', { className: 'bitwise-nibble-bits' })

        for (let bit = hi; bit >= lo; bit--) {
          const bitIdx = bit
          const btn = createElement('button', {
            className: 'bitwise-bit-btn',
            type: 'button',
            textContent: '0',
            'data-bit': String(bitIdx),
            'aria-label': `切换第 ${bitIdx} 位`,
            'aria-pressed': 'false',
            onClick: () => {
              operandA = (operandA ^ (1n << BigInt(bitIdx))) & maskForWidth(bitWidth)
              inputA.value = formatHex(operandA, bitWidth)
              recompute()
            }
          })
          aBitButtons[bitIdx] = btn
          aNibbleBits.appendChild(
            createElement('div', { className: 'bitwise-bit-cell' }, [
              createElement('span', { className: 'bitwise-bit-index', textContent: String(bitIdx) }),
              btn
            ])
          )

          const readout = createElement('span', {
            className: 'bitwise-bit-readout',
            textContent: '0',
            'data-bit': String(bitIdx)
          })
          resBitCells[bitIdx] = readout
          rNibbleBits.appendChild(
            createElement('div', { className: 'bitwise-bit-cell' }, [
              createElement('span', { className: 'bitwise-bit-index', textContent: String(bitIdx) }),
              readout
            ])
          )
        }

        const rangeText = `${hi}..${lo}`
        gridAEl.appendChild(
          createElement('div', { className: 'bitwise-nibble' }, [
            createElement('div', { className: 'bitwise-nibble-range' }, [
              createElement('span', { textContent: `bit ${rangeText}` })
            ]),
            aNibbleBits
          ])
        )
        gridResEl.appendChild(
          createElement('div', { className: 'bitwise-nibble' }, [
            createElement('div', { className: 'bitwise-nibble-range' }, [
              createElement('span', { textContent: `bit ${rangeText}` })
            ]),
            rNibbleBits
          ])
        )
      }
    }

    function updateOperatorState() {
      const isUnary = currentOp === 'NOT'
      inputB.disabled = isUnary
      if (isUnary) {
        labelB.textContent = '操作数 B（NOT 为一元运算）'
      } else if (SHIFT_OPS.has(currentOp)) {
        labelB.textContent = '位移位数 B（非负整数）'
      } else {
        labelB.textContent = '操作数 B（支持十进制 / 0x / 0b / 0o）'
      }
    }

    function updateBitVisuals() {
      const aU = toUnsigned(operandA, bitWidth)
      const rU = toUnsigned(lastResult, bitWidth)
      aMetaHex.textContent = `A = ${formatHex(aU, bitWidth)} (${toSigned(aU, bitWidth).toString(10)})`

      for (let bit = 0; bit < bitWidth; bit++) {
        const aBit = Number((aU >> BigInt(bit)) & 1n)
        const rBit = Number((rU >> BigInt(bit)) & 1n)

        const btn = aBitButtons[bit]
        if (btn) {
          btn.textContent = String(aBit)
          btn.classList.toggle('is-one', aBit === 1)
          btn.setAttribute('aria-pressed', String(aBit === 1))
        }

        const cell = resBitCells[bit]
        if (cell) {
          cell.textContent = String(rBit)
          cell.classList.toggle('is-one', rBit === 1)
          cell.classList.toggle('is-changed', rBit !== aBit)
        }
      }
    }

    function recompute() {
      updateOperatorState()
      errorEl.textContent = ''
      try {
        operandA = toUnsigned(parseIntegerInput(inputA.value), bitWidth)
        operandB = currentOp === 'NOT' ? 0n : parseIntegerInput(inputB.value)
        lastResult = computeBitwise(operandA, operandB, currentOp, bitWidth)
      } catch (err) {
        errorEl.textContent = err instanceof Error ? err.message : '输入解析失败'
        return
      }

      const opMeta = OPERATORS.find(item => item.value === currentOp) || OPERATORS[0]
      const aHex = formatHex(operandA, bitWidth)
      const rHex = formatHex(lastResult, bitWidth)
      if (currentOp === 'NOT') {
        exprBanner.textContent = `~${aHex}  =  ${rHex}  (${bitWidth}-bit)`
      } else if (SHIFT_OPS.has(currentOp)) {
        exprBanner.textContent = `${aHex} ${opMeta.symbol} ${operandB.toString(10)}  =  ${rHex}  (${bitWidth}-bit)`
      } else {
        const bHex = formatHex(toUnsigned(operandB, bitWidth), bitWidth)
        exprBanner.textContent = `${aHex} ${opMeta.symbol} ${bHex}  =  ${rHex}  (${bitWidth}-bit)`
      }

      baseCells.unsigned.textContent = toUnsigned(lastResult, bitWidth).toString(10)
      baseCells.signed.textContent = toSigned(lastResult, bitWidth).toString(10)
      baseCells.hex.textContent = rHex
      baseCells.oct.textContent = `0o${toUnsigned(lastResult, bitWidth).toString(8)}`
      baseCells.bin.textContent = formatBitsGrouped(lastResult, bitWidth)

      updateBitVisuals()
    }

    inputA.addEventListener('input', recompute)
    inputB.addEventListener('input', recompute)
    opSelect.addEventListener('change', () => {
      currentOp = opSelect.value
      recompute()
    })

    container.append(inputSection, operandASection, resultSection)
    rebuildBitGrids()
    recompute()
  }
}
