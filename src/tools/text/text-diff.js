import "../../styles/tools/diff.css"
import { createElement, createSection, createCopyButton } from '../../utils/dom.js'
import * as Diff from 'diff'

export default {
  render(container) {
    const leftInput = createElement('textarea', {
      className: 'textarea',
      placeholder: '原始文本...'
    })

    const rightInput = createElement('textarea', {
      className: 'textarea',
      placeholder: '修改后文本...'
    })

    const inputsRow = createElement('div', {
      className: 'form-row tool-wide'
    })
    const leftCol = createElement('div', { className: 'form-group' })
    const rightCol = createElement('div', { className: 'form-group' })
    const leftLabel = createElement('div', { className: 'label', textContent: '原始文本' })
    const rightLabel = createElement('div', { className: 'label', textContent: '修改后文本' })
    leftCol.appendChild(leftLabel)
    leftCol.appendChild(leftInput)
    rightCol.appendChild(rightLabel)
    rightCol.appendChild(rightInput)
    inputsRow.appendChild(leftCol)
    inputsRow.appendChild(rightCol)

    const outputEl = createElement('div', { className: 'diff-output' })

    const runCompare = () => {
      const left = leftInput.value
      const right = rightInput.value
      const diff = Diff.diffLines(left, right)

      outputEl.innerHTML = ''

      if (!left && !right) {
        return
      }

      if (left === right) {
        outputEl.textContent = '两段文本完全相同，没有差异。'
        return
      }

      diff.forEach(part => {
        const lines = part.value.replace(/\n$/, '').split('\n')
        lines.forEach(line => {
          const div = document.createElement('div')
          div.className = 'diff-line'
          if (part.added) {
            div.classList.add('diff-added')
          } else if (part.removed) {
            div.classList.add('diff-removed')
          }
          div.textContent = line
          outputEl.appendChild(div)
        })
      })
    }

    const exampleBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '示例数据',
      onClick() {
        leftInput.value = `function hello(name) {
  console.log("Hello " + name)
  return true
}

// 计算两数之和
function add(a, b) {
  return a + b
}

const message = "welcome"`
        rightInput.value = `function hello(name, greeting) {
  console.log(greeting + ", " + name + "!")
  return true
}

// 计算两数之和
function add(a, b) {
  const result = a + b
  return result
}

const message = "welcome"
const version = "2.0"`
        runCompare()
      }
    })

    const swapBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '交换左右',
      onClick() {
        const tmp = leftInput.value
        leftInput.value = rightInput.value
        rightInput.value = tmp
        if (leftInput.value || rightInput.value) runCompare()
      }
    })

    const clearBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '清空',
      onClick() {
        leftInput.value = ''
        rightInput.value = ''
        outputEl.innerHTML = ''
      }
    })

    const compareBtn = createElement('button', {
      className: 'btn btn-primary',
      type: 'button',
      textContent: '对比差异',
      onClick: runCompare
    })

    const copyBtn = createCopyButton(() => {
      const left = leftInput.value
      const right = rightInput.value
      const diff = Diff.diffLines(left, right)
      return diff.map(p => {
        if (p.added) return '+ ' + p.value
        if (p.removed) return '- ' + p.value
        return '  ' + p.value
      }).join('')
    })

    const actionsRow = createElement('div', { className: 'btn-group' }, [
      compareBtn,
      exampleBtn,
      swapBtn,
      clearBtn
    ])

    const inputSection = createSection('输入文本', inputsRow)
    const resultSection = createSection('差异结果', outputEl, [copyBtn])

    container.appendChild(inputSection)
    container.appendChild(actionsRow)
    container.appendChild(resultSection)
  }
}
