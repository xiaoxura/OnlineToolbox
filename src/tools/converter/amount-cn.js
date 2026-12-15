import { createCopyButton, createElement, createSection } from '../../utils/dom.js'

const CN_DIGITS = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖']
const CN_UNITS = ['', '拾', '佰', '仟']
const CN_BIG_UNITS = ['', '万', '亿', '万亿']

export default {

  render(container) {
    const inputGroup = createElement('div', { className: 'form-group' })
    const inputLabel = createElement('label', { className: 'label', textContent: '输入金额（支持小数）' })
    const input = createElement('input', {
      className: 'input',
      attrs: { type: 'text', placeholder: '12345678.90' }
    })
    inputGroup.appendChild(inputLabel)
    inputGroup.appendChild(input)

    const btnGroup = createElement('div', { className: 'btn-group' })
    const convertBtn = createElement('button', {
      className: 'btn btn-primary',
      type: 'button',
      textContent: '转换'
    })
    const sampleBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '示例数据',
      onClick: () => {
        input.value = '12345678.90'
        convert()
      }
    })
    const clearBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '清空',
      onClick: () => {
        input.value = ''
        resultContent.innerHTML = ''
        errorText.style.display = 'none'
        cnCopyValue = ''
        numberCopyValue = ''
        input.focus()
      }
    })
    btnGroup.append(convertBtn, sampleBtn, clearBtn)

    let cnCopyValue = ''
    let numberCopyValue = ''
    const copyCnBtn = createCopyButton(() => cnCopyValue)
    copyCnBtn.title = '复制中文大写金额'
    copyCnBtn.setAttribute('aria-label', '复制中文大写金额')
    const copyNumBtn = createCopyButton(() => numberCopyValue)
    copyNumBtn.title = '复制数字金额'
    copyNumBtn.setAttribute('aria-label', '复制数字金额')
    const resultContent = createElement('div', { className: 'section-result' })
    const resultSection = createSection('转换结果', resultContent, [copyCnBtn, copyNumBtn])
    const errorText = createElement('div', { className: 'error-text', style: 'display:none' })

    container.append(inputGroup, btnGroup, errorText, resultSection)

    function sectionToChinese(num) {
      let result = ''
      let zeroFlag = false
      let unitIdx = 0

      while (num > 0) {
        const digit = num % 10
        if (digit === 0) {
          // Only a zero that sits between two non-zero digits is spoken.
          if (result) zeroFlag = true
        } else {
          if (zeroFlag) {
            result = CN_DIGITS[0] + result
            zeroFlag = false
          }
          result = CN_DIGITS[digit] + CN_UNITS[unitIdx] + result
        }
        unitIdx++
        num = Math.floor(num / 10)
      }

      return result
    }

    function integerToChinese(intPart) {
      const groups = []
      let remaining = intPart
      while (remaining.length > 0) {
        groups.unshift(remaining.slice(-4))
        remaining = remaining.slice(0, -4)
      }

      let result = ''
      groups.forEach((group, idx) => {
        const bigUnitIdx = groups.length - 1 - idx
        const num = parseInt(group, 10)
        if (num === 0) {
          if (result && idx < groups.length - 1 && !result.endsWith('零')) result += '零'
        } else {
          if (result && num < 1000 && !result.endsWith('零')) result += '零'
          result += sectionToChinese(num) + CN_BIG_UNITS[bigUnitIdx]
        }
      })

      return result.replace(/零+$/, '')
    }

    function numberToChinese(numStr) {
      numStr = numStr.replace(/,/g, '')

      if (!/^-?\d+(\.\d+)?$/.test(numStr)) {
        return null
      }

      let isNegative = false
      if (numStr.startsWith('-')) {
        isNegative = true
        numStr = numStr.substring(1)
      }

      const parts = numStr.split('.')
      let intPart = parts[0]
      const decPart = parts[1] || ''

      intPart = intPart.replace(/^0+/, '') || '0'

      let result = intPart === '0' ? '零' : integerToChinese(intPart)

      if (decPart.length === 0) {
        result += '元整'
      } else {
        result += '元'
        const jiao = decPart[0] ? parseInt(decPart[0], 10) : 0
        const fen = decPart[1] ? parseInt(decPart[1], 10) : 0

        if (jiao === 0 && fen === 0) {
          result += '整'
        } else {
          if (jiao === 0) {
            result += '零'
          } else {
            result += CN_DIGITS[jiao] + '角'
          }
          if (fen !== 0) {
            result += CN_DIGITS[fen] + '分'
          }
        }
      }

      if (isNegative) {
        result = '负' + result
      }

      return result
    }

    function convert() {
      errorText.style.display = 'none'
      resultContent.innerHTML = ''
      cnCopyValue = ''
      numberCopyValue = ''

      const val = input.value.trim()
      if (!val) {
        errorText.textContent = '请输入金额'
        errorText.style.display = 'block'
        return
      }

      const cnResult = numberToChinese(val)
      if (cnResult === null) {
        errorText.textContent = '无效的数字格式'
        errorText.style.display = 'block'
        return
      }

      const numDisplay = parseFloat(val.replace(/,/g, '')).toLocaleString('zh-CN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })

      const statsRow = createElement('div', { className: 'stats-row' })

      const numItem = createElement('div', { className: 'stat-item' })
      const numLabel = createElement('span', { className: 'stat-label', textContent: '数字金额' })
      const numValue = createElement('span', { className: 'stat-value', textContent: numDisplay + ' 元' })
      numItem.appendChild(numLabel)
      numItem.appendChild(numValue)
      statsRow.appendChild(numItem)

      const cnItem = createElement('div', { className: 'stat-item' })
      const cnLabel = createElement('span', { className: 'stat-label', textContent: '中文大写' })
      const cnValue = createElement('span', { className: 'stat-value', textContent: cnResult })
      cnItem.appendChild(cnLabel)
      cnItem.appendChild(cnValue)
      statsRow.appendChild(cnItem)

      resultContent.appendChild(statsRow)
      cnCopyValue = cnResult
      numberCopyValue = numDisplay
    }

    convertBtn.addEventListener('click', convert)
  }
}
