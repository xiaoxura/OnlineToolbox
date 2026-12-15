import "../../styles/tools/markdown.css"
import { createCopyButton, createElement, createSection, createSegmentedGroup } from '../../utils/dom.js'
import { marked } from 'marked'
import { sanitizeHtml } from '../../utils/sanitize.js'

export default {

  render(container) {
    const textarea = createElement('textarea', {
      className: 'textarea',
      placeholder: '请输入 Markdown 文本...',
      rows: 12
    })
    const SAMPLE_MD = `## 更新日志

支持将 **Markdown** 实时转为干净的 HTML 源码：

- 保留列表、标题与 \`行内代码\`
- 自动对预览区进行 XSS 净化

\`\`\`json
{ "status": "ok", "version": "2.0" }
\`\`\``

    const sampleBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '示例数据',
      onClick: () => {
        textarea.value = SAMPLE_MD
        doConvert()
      }
    })
    const clearBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '清空',
      onClick: () => {
        textarea.value = ''
        doConvert()
        textarea.focus()
      }
    })
    const inputGroup = createSection('输入 Markdown', textarea, [sampleBtn, clearBtn])

    const htmlOutput = createElement('textarea', {
      className: 'textarea',
      readOnly: true,
      rows: 12,
      'aria-label': 'HTML 源码输出'
    })
    const sourcePanel = createElement('div', {}, [htmlOutput])
    const previewPanel = createElement('div', {
      className: 'markdown-preview',
      hidden: true
    })

    const tabs = createSegmentedGroup([
      { label: 'HTML 源码', value: 'source' },
      { label: '预览效果', value: 'preview' }
    ], value => {
      sourcePanel.hidden = value !== 'source'
      previewPanel.hidden = value !== 'preview'
    }, { label: '输出视图' })

    const copyBtn = createCopyButton(() => htmlOutput.value)

    const outputGroup = createElement('div', { className: 'tool-stack' }, [
      tabs,
      sourcePanel,
      previewPanel
    ])

    container.append(inputGroup, createSection('HTML 输出', outputGroup, [copyBtn]))

    function doConvert() {
      const markdown = textarea.value
      if (!markdown.trim()) {
        htmlOutput.value = ''
        previewPanel.innerHTML = ''
        return
      }

      const html = marked.parse(markdown)
      htmlOutput.value = html
      previewPanel.innerHTML = sanitizeHtml(html)
    }

    textarea.addEventListener('input', doConvert)
  }
}
