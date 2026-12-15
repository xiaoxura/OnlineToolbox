import { createElement, createCopyButton, createSection } from '../../utils/dom.js'

export default {
  render(container) {
    // Quantity input
    const countLabel = createElement('label', { className: 'option-label', for: 'uuid-count' }, ['数量'])
    const countInput = createElement('input', {
      className: 'option-input',
      id: 'uuid-count',
      type: 'number',
      value: '1',
      min: '1',
      max: '100'
    })

    // Uppercase toggle
    const uppercaseCheck = createElement('input', {
      className: 'checkbox',
      type: 'checkbox',
      id: 'uuid-uppercase'
    })
    const uppercaseGroup = createElement('label', { className: 'option-item option-control-group' }, [
      uppercaseCheck,
      createElement('span', { textContent: '大写' })
    ])

    // Hyphen toggle
    const hyphenCheck = createElement('input', {
      className: 'checkbox',
      type: 'checkbox',
      id: 'uuid-hyphen',
      checked: 'true'
    })
    const hyphenGroup = createElement('label', { className: 'option-item option-control-group' }, [
      hyphenCheck,
      createElement('span', { textContent: '带连字符' })
    ])

    // Output
    const outputTextarea = createElement('textarea', {
      className: 'textarea',
      placeholder: '点击"生成"按钮生成 UUID...',
      rows: 8,
      readOnly: true
    })

    const copyBtn = createCopyButton(() => outputTextarea.value)

    // Generate function
    function generate() {
      const count = Math.max(1, Math.min(100, parseInt(countInput.value) || 1))
      const upper = uppercaseCheck.checked
      const hyphen = hyphenCheck.checked

      const uuids = []
      for (let i = 0; i < count; i++) {
        let uuid = crypto.randomUUID()
        if (!hyphen) {
          uuid = uuid.replace(/-/g, '')
        }
        if (upper) {
          uuid = uuid.toUpperCase()
        }
        uuids.push(uuid)
      }
      outputTextarea.value = uuids.join('\n')
    }

    const generateBtn = createElement('button', {
      className: 'btn btn-primary',
      type: 'button',
      onClick: generate
    }, ['重新生成'])

    uppercaseCheck.addEventListener('change', generate)
    hyphenCheck.addEventListener('change', generate)
    countInput.addEventListener('change', generate)

    const optionsRow = createElement('div', { className: 'option-row' }, [
      countLabel,
      countInput,
      uppercaseGroup,
      hyphenGroup,
      generateBtn
    ])

    const outputSection = createSection('生成结果', outputTextarea, [copyBtn])

    container.append(optionsRow, outputSection)
    generate()
  }
}
