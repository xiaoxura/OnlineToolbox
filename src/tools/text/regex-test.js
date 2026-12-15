import "../../styles/tools/regex.css"
import { createElement, createSection, createTableScroll } from '../../utils/dom.js'
import { escapeHtml } from '../../utils/html.js'

const REGEX_PRESETS = [
  { label: '邮箱', pattern: '[\\w.-]+@[\\w.-]+\\.\\w+', sample: '联系邮箱：alice@example.com、support@tools.xiaoxura.com 或 dev-team@sub.domain.org。' },
  { label: '手机号', pattern: '1[3-9]\\d{9}', sample: '客服热线：13800138000，备用联系：18912345678（非手机号：12345678901）。' },
  { label: 'URL', pattern: 'https?://[\\w.-]+(?:/[\\w./?%&=-]*)?', sample: '访问 https://tools.xiaoxura.com/#/regex 或 http://localhost:4173/test?id=42 查看详情。' },
  { label: 'IPv4', pattern: '\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b', sample: '网关 192.168.1.1，DNS 8.8.8.8，本机回环 127.0.0.1。' },
  { label: '日期', pattern: '(\\d{4})-(\\d{2})-(\\d{2})', sample: '发布周期：2026-09-15 启动，2026-12-15 上线验收。' }
]

export default {
  render(container) {
    const patternInput = createElement('input', {
      className: 'input',
      type: 'text',
      placeholder: '输入正则表达式，如 \\d+ 或 [a-z]+'
    })

    const flagCheckboxes = {}
    const flagsRow = createElement('div', {
      className: 'btn-group'
    })

    ;['g', 'i', 'm', 's'].forEach(flag => {
      const label = createElement('label', { className: 'checkbox-label' })
      const cb = createElement('input', { type: 'checkbox' })
      if (flag === 'g') cb.checked = true
      flagCheckboxes[flag] = cb
      label.appendChild(cb)
      label.appendChild(document.createTextNode(` ${flag}`))
      flagsRow.appendChild(label)
    })

    const patternGroup = createElement('div', { className: 'form-group' }, [patternInput])

    const regexRow = createElement('div', {
      className: 'form-row'
    }, [patternGroup, flagsRow])

    const testInput = createElement('textarea', {
      className: 'textarea',
      placeholder: '输入要测试的文本...'
    })

    const presetRow = createElement('div', { className: 'btn-group' }, REGEX_PRESETS.map(preset =>
      createElement('button', {
        className: 'btn btn-secondary btn-sm',
        type: 'button',
        textContent: preset.label,
        onClick: () => {
          patternInput.value = preset.pattern
          if (!testInput.value.trim() || REGEX_PRESETS.some(p => p.sample === testInput.value)) {
            testInput.value = preset.sample
          }
          runTest()
        }
      })
    ))

    const sampleBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '示例数据',
      onClick: () => {
        patternInput.value = REGEX_PRESETS[4].pattern
        testInput.value = REGEX_PRESETS[4].sample
        runTest()
      }
    })

    const clearBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '清空',
      onClick: () => {
        patternInput.value = ''
        testInput.value = ''
        runTest()
        patternInput.focus()
      }
    })

    const resultInfo = createElement('div', {
      className: 'inline-result'
    })

    const highlightEl = createElement('div', {
      className: 'result-box'
    })

    const matchesTable = createElement('div', {
      className: 'section-result'
    })

    function getFlags() {
      return ['g', 'i', 'm', 's'].filter(f => flagCheckboxes[f].checked).join('')
    }

    function runTest() {
      const pattern = patternInput.value
      const text = testInput.value
      resultInfo.textContent = ''
      highlightEl.innerHTML = ''
      matchesTable.innerHTML = ''

      if (!pattern) {
        resultInfo.textContent = '请输入正则表达式'
        return
      }

      if (!text) {
        resultInfo.textContent = '请输入测试文本'
        return
      }

      let regex
      try {
        regex = new RegExp(pattern, getFlags())
      } catch (e) {
        resultInfo.innerHTML = `<span class="error-text">正则表达式语法错误: ${escapeHtml(e.message)}</span>`
        return
      }

      const matches = []
      if (getFlags().includes('g')) {
        let match
        const tempRegex = new RegExp(pattern, getFlags())
        while ((match = tempRegex.exec(text)) !== null) {
          matches.push({
            value: match[0],
            index: match.index,
            groups: match.slice(1)
          })
          if (match[0].length === 0) tempRegex.lastIndex++
        }
      } else {
        const match = regex.exec(text)
        if (match) {
          matches.push({
            value: match[0],
            index: match.index,
            groups: match.slice(1)
          })
        }
      }

      resultInfo.innerHTML = `找到 <strong>${matches.length}</strong> 个匹配`

      // Highlight matches in text
      if (matches.length === 0) {
        highlightEl.textContent = text
      } else {
        let html = ''
        let lastIndex = 0
        matches.forEach(m => {
          html += escapeHtml(text.slice(lastIndex, m.index))
          html += `<mark class="regex-match">${escapeHtml(m.value)}</mark>`
          lastIndex = m.index + m.value.length
        })
        html += escapeHtml(text.slice(lastIndex))
        highlightEl.innerHTML = html
      }

      // Match groups table
      if (matches.some(m => m.groups.length > 0)) {
        const table = createElement('table', {
          className: 'result-table result-table-wide'
        })

        const thead = document.createElement('thead')
        const headerRow = document.createElement('tr')
        const thIndex = document.createElement('th')
        thIndex.textContent = '#'
        headerRow.appendChild(thIndex)

        const thMatch = document.createElement('th')
        thMatch.textContent = '完整匹配'
        headerRow.appendChild(thMatch)

        const maxGroups = Math.max(...matches.map(m => m.groups.length))
        for (let i = 1; i <= maxGroups; i++) {
          const th = document.createElement('th')
          th.textContent = `分组 ${i}`
          headerRow.appendChild(th)
        }
        thead.appendChild(headerRow)
        table.appendChild(thead)

        const tbody = document.createElement('tbody')
        matches.forEach((m, idx) => {
          const tr = document.createElement('tr')
          const tdIdx = document.createElement('td')
          tdIdx.textContent = String(idx + 1)
          tr.appendChild(tdIdx)

          const tdMatch = document.createElement('td')
          tdMatch.textContent = m.value
          tr.appendChild(tdMatch)

          for (let i = 0; i < maxGroups; i++) {
            const td = document.createElement('td')
            td.textContent = m.groups[i] !== undefined ? m.groups[i] : ''
            tr.appendChild(td)
          }
          tbody.appendChild(tr)
        })
        table.appendChild(tbody)
        matchesTable.appendChild(createTableScroll(table, '正则表达式捕获组详情'))
      }
    }

    patternInput.addEventListener('input', runTest)
    testInput.addEventListener('input', runTest)
    Object.values(flagCheckboxes).forEach(cb => cb.addEventListener('change', runTest))

    const regexSection = createSection('正则表达式', createElement('div', { className: 'tool-stack' }, [regexRow, presetRow]), [sampleBtn, clearBtn])
    const inputSection = createSection('测试文本', testInput)
    const highlightSection = createSection('匹配高亮', highlightEl)
    const matchSection = createSection('匹配详情', matchesTable)

    container.appendChild(regexSection)
    container.appendChild(inputSection)
    container.appendChild(resultInfo)
    container.appendChild(highlightSection)
    container.appendChild(matchSection)
  }
}
