import { createElement } from './core.js'
import { flashCopied } from './components.js'
import allIcons from '../../icons.js'
import { downloadText } from '../download.js'
import { copyToClipboard } from '../clipboard.js'
import { showToast } from '../toast.js'
import { openToolPicker } from '../../app/tool-picker.js'
import { sendToTool } from '../../app/handoff.js'

// Icons used by the result-section toolbar (sized by .btn-icon svg rules).
const resultIcons = {
  copy: allIcons.copy,
  download: allIcons.download,
  wrap: allIcons.wrap,
  collapse: allIcons.collapse,
  expand: allIcons.expand,
  send: allIcons.send
}

// --- Result section toolbar (copy / download / wrap / collapse) ------------
// Injected into every "output" tool-section after render. Purely additive and
// idempotent — existing per-tool copy buttons are detected and left alone.

// Map tool ids to sensible download file extensions instead of saving
// everything as `.txt`.
const DOWNLOAD_EXTENSIONS = {
  json: 'json', 'json-sort': 'json', 'json-flatten': 'json', 'json-schema': 'json',
  'json-pointer': 'json', 'json-patch': 'json', 'llm-json-repair': 'json',
  'csv-json': 'json', 'tool-schema': 'json', 'message-convert': 'json',
  'chat-builder': 'json', 'codex-credential-converter': 'json',
  'json-lines': 'jsonl',
  yaml: 'yaml', 'json-yaml': 'yaml', 'docker-compose-converter': 'yaml',
  toml: 'toml', 'toml-json': 'toml',
  xml: 'xml', 'json-xml': 'xml',
  html: 'html', 'md-to-html': 'html', 'og-meta': 'html',
  css: 'css', 'gradient-gen': 'css', 'shadow-gen': 'css', 'clamp-generator': 'css',
  javascript: 'js', 'css-to-js': 'js',
  'html-to-jsx': 'jsx',
  'json-typescript': 'ts',
  sql: 'sql', 'sql-in': 'sql', 'sql-json': 'sql',
  'json-csv': 'csv', 'csv-toolbox': 'csv',
  markdown: 'md', 'html-to-markdown': 'md', 'markdown-toc': 'md', 'markdown-table': 'md',
  'svg-compress': 'svg', 'svg-converter': 'svg',
  'nginx-config': 'conf',
  'env-json': 'env',
  'properties-json': 'properties',
  'gitignore-generator': 'gitignore',
  'mcp-config': 'json',
  'structured-output-schema': 'json',
  'subtitle-tools': 'srt',
  'curl-to-code': 'txt'
}

// Reference/lookup cheat sheets shouldn't get "send to another tool" or
// "wrap/collapse" controls attached to their static tables.
const REFERENCE_TOOLS = new Set([
  'git-ref', 'linux-ref', 'regex-ref', 'http-status', 'port-check', 'mime-types', 'llm-models'
])

function downloadFilenameFor(toolName) {
  const base = (toolName || 'result').replace(/\s+/g, '-').toLowerCase() || 'result'
  const ext = DOWNLOAD_EXTENSIONS[base] || 'txt'
  return `${base}.${ext}`
}

function resultContentOf(section) {
  if (section.hasAttribute('data-no-toolbar') || section.dataset.toolbar === 'none') return null
  const textarea = section.querySelector('.tool-section-body textarea[readonly]')
  if (textarea) return () => textarea.value
  const box = section.querySelector('.tool-section-body .result-box, .tool-section-body .result-table')
  if (box) {
    // Visual previews (shadow/gradient/image/calculator) have no textual
    // content, so copy/download/wrap/collapse would be meaningless noise.
    if (box.matches('.visual-preview, .placeholder-preview, .calculator-display') || box.hasAttribute('data-no-toolbar')) {
      return null
    }
    return () => box.innerText
  }
  return null
}

function toolbarButton(icon, label, onClick) {
  return createElement('button', {
    className: 'btn-icon',
    type: 'button',
    title: label,
    'aria-label': label,
    innerHTML: icon,
    onClick
  })
}

export function enhanceResultSections(container, { toolName = 'result' } = {}) {
  if (!container) return
  const isReferenceTool = REFERENCE_TOOLS.has(toolName)
  const sections = container.querySelectorAll('.tool-section')
  sections.forEach(section => {
    if (section.dataset.resultEnhanced) return
    const getContent = resultContentOf(section)
    if (!getContent) return

    const header = section.querySelector(':scope > .tool-section-header')
    const body = section.querySelector(':scope > .tool-section-body')
    if (!header || !body) return

    // Skip toolbar entirely on static reference lookup tables.
    if (isReferenceTool) {
      section.dataset.resultEnhanced = 'true'
      return
    }

    let group = header.querySelector(':scope > .btn-group')
    if (!group) {
      group = createElement('div', { className: 'btn-group' })
      header.appendChild(group)
    }

    // Copy — only when the tool didn't already provide one for this section.
    const hasCopy = [...group.querySelectorAll('button')].some(btn => {
      const label = `${btn.title || ''} ${btn.getAttribute('aria-label') || ''} ${btn.textContent || ''}`.trim()
      return /^复制/.test(label) || btn.title === '复制'
    })
    if (!hasCopy) {
      group.appendChild(toolbarButton(resultIcons.copy, '复制', event => {
        copyToClipboard(getContent())
        flashCopied(event.currentTarget)
      }))
    }

    // Download — guard against saving empty 0-byte files.
    const filename = downloadFilenameFor(toolName)
    group.appendChild(toolbarButton(resultIcons.download, '下载为文件', () => {
      const content = String(getContent() ?? '')
      if (!content.trim()) {
        showToast('没有可下载的内容')
        return
      }
      downloadText(filename, content)
    }))

    // Send the result to another tool as its input (sessionStorage handoff).
    group.appendChild(toolbarButton(resultIcons.send, '发送到其他工具', () => {
      const content = String(getContent() ?? '')
      if (!content.trim()) {
        showToast('没有可发送的内容')
        return
      }
      openToolPicker({
        title: '发送到…',
        placeholder: '搜索要接收内容的目标工具…',
        exclude: [toolName],
        onSelect: target => {
          if (!sendToTool(target.id, content, toolName)) {
            showToast('内容发送失败，请重试')
            return
          }
          window.location.hash = `#/${target.id}`
        }
      })
    }))

    // Wrap toggle (only meaningful for a result box / pre-wrap content).
    const box = body.querySelector('.result-box')
    if (box && !box.hasAttribute('data-no-wrap')) {
      const wrapBtn = toolbarButton(resultIcons.wrap, '切换自动换行', () => {
        const nowrap = box.classList.toggle('nowrap')
        wrapBtn.classList.toggle('active', nowrap)
        wrapBtn.setAttribute('aria-pressed', String(nowrap))
      })
      wrapBtn.setAttribute('aria-pressed', 'false')
      group.appendChild(wrapBtn)

      // Collapse / expand for long results.
      const collapseBtn = toolbarButton(resultIcons.collapse, '折叠结果', () => {
        const collapsed = box.classList.toggle('collapsed')
        collapseBtn.innerHTML = collapsed ? resultIcons.expand : resultIcons.collapse
        const label = collapsed ? '展开结果' : '折叠结果'
        collapseBtn.title = label
        collapseBtn.setAttribute('aria-label', label)
        collapseBtn.setAttribute('aria-expanded', String(!collapsed))
      })
      collapseBtn.setAttribute('aria-expanded', 'true')
      group.appendChild(collapseBtn)
    }

    section.dataset.resultEnhanced = 'true'
  })
}
