import "../../styles/tools/markdown.css"
import { createElement, copyToClipboard } from '../../utils/dom.js'
import { marked } from 'marked'
import { sanitizeHtml } from '../../utils/sanitize.js'
import { debounce } from '../../utils/debounce.js'

marked.setOptions({
  gfm: true,
  breaks: true,
  tables: true
})

const SAMPLE_MD = `# 在线工具箱 Markdown 预览

支持 **粗体**、*斜体*、~~删除线~~ 与 \`行内代码\`，实时渲染 GFM 语法。

## 功能清单

- [x] 本地实时渲染，数据不离开浏览器
- [x] 自动 XSS 净化，安全预览 HTML
- [x] 支持代码块与表格

\`\`\`js
function greet(name) {
  return \`你好，\${name}！\`
}
\`\`\`

| 工具 | 分类 | 说明 |
| :--- | :--- | :--- |
| JSON 格式化 | 格式化 | 美化、压缩与校验 |
| Markdown 预览 | 文本工具 | GFM 实时双栏预览 |

> 提示：点击上方「复制 HTML」可直接获取净化后的 HTML 代码。`

export default {
  render(container) {
    container.classList.add('tool-wide')
    const input = createElement('textarea', {
      className: 'textarea markdown-source',
      placeholder: '在此输入 Markdown 文本...'
    })

    const preview = createElement('div', {
      className: 'markdown-preview result-box'
    })

    let lastHtml = ''

    function updatePreview() {
      const raw = input.value
      if (!raw.trim()) {
        lastHtml = ''
        preview.innerHTML = '<p style="color:var(--color-text-muted)">预览区域</p>'
        return
      }
      lastHtml = sanitizeHtml(marked.parse(raw))
      preview.innerHTML = lastHtml
    }

    const schedulePreview = debounce(updatePreview)
    input.addEventListener('input', () => {
      // Keep small documents instant; debounce only when parsing gets costly.
      if (input.value.length > 20000) schedulePreview()
      else updatePreview()
    })

    const toolbar = createElement('div', { className: 'btn-group form-action-row' }, [
      createElement('button', {
        className: 'btn btn-secondary',
        type: 'button',
        textContent: '示例数据',
        onClick: () => {
          input.value = SAMPLE_MD
          updatePreview()
        }
      }),
      createElement('button', {
        className: 'btn btn-secondary',
        type: 'button',
        textContent: '清空',
        onClick: () => {
          input.value = ''
          updatePreview()
          input.focus()
        }
      }),
      createElement('button', {
        className: 'btn btn-secondary',
        type: 'button',
        textContent: '复制 HTML',
        onClick: () => copyToClipboard(lastHtml)
      })
    ])

    const leftCol = createElement('div', { className: 'form-group' }, [
      createElement('label', { className: 'label' }, ['Markdown 源码']),
      input
    ])

    const rightCol = createElement('div', { className: 'form-group' }, [
      createElement('label', { className: 'label' }, ['预览']),
      preview
    ])

    const row = createElement('div', { className: 'form-row markdown-split' }, [leftCol, rightCol])

    container.append(toolbar, row)
    updatePreview()

    return () => schedulePreview.cancel()
  }
}
