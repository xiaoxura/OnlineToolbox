import { createElement, createCopyButton, createSection } from '../../utils/dom.js'

const SAMPLE_JSON = JSON.stringify({
  service: 'OnlineToolbox',
  version: '2.0',
  localOnly: true,
  features: ['美化', '压缩', '校验'],
  author: { name: '张三', city: '上海' },
  limits: { maxSizeMB: 10, timeoutMs: 3000 }
})

export default {
  render(container) {
    const input = createElement('textarea', {
      className: 'textarea',
      placeholder: '请输入 JSON 文本...',
      rows: 12
    })

    const indentSelect = createElement('select', {
      className: 'select',
      'aria-label': '缩进设置'
    }, [
      createElement('option', { value: '2', textContent: '缩进 2 空格' }),
      createElement('option', { value: '4', textContent: '缩进 4 空格' }),
      createElement('option', { value: 'tab', textContent: 'Tab 缩进' })
    ])

    const output = createElement('textarea', {
      className: 'textarea',
      placeholder: '结果将显示在这里...',
      rows: 12,
      readOnly: true
    })

    const errorEl = createElement('div', {
      className: 'error-text',
      hidden: true
    })

    const infoEl = createElement('div', {
      className: 'form-hint'
    })

    function getIndent() {
      const val = indentSelect.value
      return val === 'tab' ? '\t' : parseInt(val, 10)
    }

    function showError(msg) {
      errorEl.textContent = msg
      errorEl.hidden = false
    }

    function hideError() {
      errorEl.textContent = ''
      errorEl.hidden = true
    }

    function updateInfo(text) {
      const lines = text ? text.split('\n').length : 0
      const chars = text ? text.length : 0
      infoEl.textContent = text ? `行数: ${lines}  |  字符数: ${chars}` : ''
    }

    function runBeautify() {
      hideError()
      const text = input.value.trim()
      if (!text) {
        output.value = ''
        updateInfo('')
        return
      }
      try {
        const parsed = JSON.parse(text)
        const formatted = JSON.stringify(parsed, null, getIndent())
        output.value = formatted
        updateInfo(formatted)
      } catch (e) {
        showError('JSON 校验失败: ' + e.message)
        output.value = ''
        updateInfo('')
      }
    }

    const beautifyBtn = createElement('button', {
      className: 'btn btn-primary',
      type: 'button',
      onClick: runBeautify
    }, ['美化'])

    const minifyBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      onClick: () => {
        hideError()
        const text = input.value.trim()
        if (!text) return
        try {
          const parsed = JSON.parse(text)
          const minified = JSON.stringify(parsed)
          output.value = minified
          updateInfo(minified)
        } catch (e) {
          showError('JSON 校验失败: ' + e.message)
          output.value = ''
          updateInfo('')
        }
      }
    }, ['压缩'])

    const validateBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      onClick: () => {
        hideError()
        const text = input.value.trim()
        if (!text) {
          showError('请输入 JSON 文本')
          return
        }
        try {
          JSON.parse(text)
          output.value = 'JSON 格式正确！'
          updateInfo('')
        } catch (e) {
          showError('JSON 格式错误: ' + e.message)
          output.value = ''
          updateInfo('')
        }
      }
    }, ['校验'])

    const sampleBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '示例数据',
      onClick: () => {
        input.value = SAMPLE_JSON
        runBeautify()
      }
    })

    const clearBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '清空',
      onClick: () => {
        input.value = ''
        output.value = ''
        hideError()
        updateInfo('')
        input.focus()
      }
    })

    indentSelect.addEventListener('change', () => {
      if (input.value.trim()) runBeautify()
    })

    const copyBtn = createCopyButton(() => output.value)

    const toolbar = createElement('div', { className: 'option-row' }, [
      beautifyBtn,
      minifyBtn,
      validateBtn,
      indentSelect
    ])

    const inputSection = createSection('输入 JSON', createElement('div', { className: 'tool-stack' }, [input, errorEl]), [sampleBtn, clearBtn])
    const outputSection = createSection('输出结果', createElement('div', { className: 'tool-stack' }, [output, infoEl]), [copyBtn])

    container.append(toolbar, inputSection, outputSection)
  }
}
