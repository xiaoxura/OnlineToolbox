import { createElement, createCopyButton, createSection, createSegmentedGroup } from '../../utils/dom.js'
import jsYaml from 'js-yaml'

export default {
  render(container) {
    // Input area
    const inputTextarea = createElement('textarea', {
      className: 'textarea',
      placeholder: '在此输入 JSON 或 YAML...',
      rows: 12
    })

    // Output area
    const outputTextarea = createElement('textarea', {
      className: 'textarea',
      placeholder: '转换结果将显示在此...',
      rows: 12,
      readOnly: true
    })

    // Error display
    const errorEl = createElement('div', {
      className: 'error-text'
    })

    const formatGroup = createSegmentedGroup([
      { label: 'JSON', value: 'json' },
      { label: 'YAML', value: 'yaml' }
    ], value => {
      if (inputTextarea.value.trim()) {
        convert(value, value === 'json' ? 'yaml' : 'json')
      }
    }, { label: '输入格式' })
    const setInputFormat = value => {
      formatGroup.setValue(value)
    }

    // Sample data buttons
    const jsonSampleBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: 'JSON 示例',
      onClick: () => {
        inputTextarea.value = JSON.stringify({ name: '示例', version: 1, items: ['a', 'b', 'c'], config: { debug: true, timeout: 30 } }, null, 2)
        setInputFormat('json')
        convert('json', 'yaml')
      }
    })

    const yamlSampleBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: 'YAML 示例',
      onClick: () => {
        inputTextarea.value = 'name: 示例\nversion: 1\nitems:\n  - a\n  - b\n  - c\nconfig:\n  debug: true\n  timeout: 30'
        setInputFormat('yaml')
        convert('yaml', 'json')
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
        inputTextarea.focus()
      }
    })

    // Auto-detect format on input
    inputTextarea.addEventListener('input', () => {
      const val = inputTextarea.value.trim()
      if (!val) return
      if (val.startsWith('{') || val.startsWith('[')) {
        setInputFormat('json')
      } else {
        setInputFormat('yaml')
      }
    })

    // Convert buttons
    const convertJsonToYamlBtn = createElement('button', {
      className: 'btn btn-primary',
      type: 'button',
      textContent: 'JSON → YAML',
      onClick: () => convert('json', 'yaml')
    })

    const convertYamlToJsonBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: 'YAML → JSON',
      onClick: () => convert('yaml', 'json')
    })

    function convert(from, to) {
      errorEl.textContent = ''
      const input = inputTextarea.value.trim()
      if (!input) {
        errorEl.textContent = '请输入内容'
        return
      }

      try {
        let data
        if (from === 'json') {
          data = JSON.parse(input)
        } else {
          data = jsYaml.load(input)
        }

        let result
        if (to === 'json') {
          result = JSON.stringify(data, null, 2)
        } else {
          result = jsYaml.dump(data, { indent: 2, lineWidth: -1, noRefs: true })
        }

        outputTextarea.value = result
      } catch (e) {
        errorEl.textContent = `${from.toUpperCase()} 解析错误: ${e.message}`
        outputTextarea.value = ''
      }
    }

    const copyOutputBtn = createCopyButton(() => outputTextarea.value)

    const topToolbar = createElement('div', { className: 'option-row' }, [
      formatGroup,
      convertJsonToYamlBtn,
      convertYamlToJsonBtn
    ])

    const inputSection = createSection('输入', createElement('div', { className: 'tool-stack' }, [inputTextarea, errorEl]), [jsonSampleBtn, yamlSampleBtn, clearBtn])
    const outputSection = createSection('输出', outputTextarea, [copyOutputBtn])

    container.append(topToolbar, inputSection, outputSection)
  }
}
