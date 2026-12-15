import { createElement } from './core.js'
import allIcons from '../../icons.js'

// --- Two-column input/output layout ---------------------------------------
// Heuristic split that runs right after a tool renders, before
// enhanceFormAccessibility. It never edits tool files: it reads the rendered
// top-level structure and, when a tool looks like "input → output", wraps the
// leading input run and the trailing output section into a `.tool-io-grid`.
// Tools that already have a custom/multi-panel/scroll layout are skipped.

// Signals that a tool already manages its own layout (or has no IO pair).
// NOTE: dynamic ".tool-stack" containers are NOT listed here on purpose — a
// runtime-filled result stack has no read-only output section at the top level,
// so the heuristic below already skips it naturally. Listing ".tool-stack" by
// name would also kill genuine IO tools (json-yaml) that merely use the class
// for vertical spacing somewhere inside.
const IO_SKIP_SELECTOR = [
  '.grid-2', '.calc-grid', '.diff-output', '.markdown-preview', '.drop-area',
  'canvas.qrcode-canvas', 'pre.code-block', '.img-preview-wrap',
  '.color-picker-wrap', '.json-tree-container', '.permission-grid', '.tab-layout'
].join(',')

// A top-level node counts as an "output" when it holds a read-only textarea /
// result box / result table, OR when it is a `.tool-section` with no editable
// field inside — i.e. a pure display section (char-count stats, radix result),
// whose body is filled at runtime and therefore has no readonly marker yet.
function isOutputNode(node) {
  if (node.nodeType !== 1) return false
  if (node.matches('textarea[readonly], .result-box, .result-table') ||
      node.querySelector('textarea[readonly], .result-box, .result-table')) return true
  if (node.matches('.tool-section') &&
      !node.querySelector('textarea:not([readonly]), input:not([type="checkbox"]):not([readonly]), select')) return true
  return false
}

// A top-level node starts the "input" run only if it IS or holds an EDITABLE
// textarea — the split exists so a large pasted input sits beside its result.
// Lookup/reference tables, generators and calculators have no such textarea
// (their inputs are search boxes / selects / config rows), so requiring a real
// textarea keeps them full-width instead of squeezing a big result into a
// narrow right column. Several crypto tools append a bare <textarea> sibling,
// so we check the node itself as well as its descendants.
function hasEditableTextarea(node) {
  if (node.nodeType !== 1) return false
  return Boolean(node.matches('textarea:not([readonly])') || node.querySelector('textarea:not([readonly])'))
}

// Tools without a 2-option segmented toggle where pushing output back into
// input is still genuinely useful (iterative formatters, text cleaners, or
// two-way converters with their own mode controls).
const SWAP_ALLOWED_TOOLS = new Set([
  'json', 'css', 'html', 'sql', 'xml', 'javascript', 'yaml', 'toml',
  'case-convert', 'text-dedup', 'text-sort', 'text-replace', 'line-endings',
  'text-wrap', 'list-tools', 'text-mask', 'json-sort', 'csv-toolbox',
  'llm-json-repair', 'json-flatten', 'json-lines', 'toml-json', 'env-json',
  'properties-json', 'docker-compose-converter', 'crontab-systemd',
  'sql-json', 'query-string', 'url-defang', 'zh-convert', 'escape',
  'base64', 'url-encode', 'html-entity', 'unicode', 'hex', 'base58',
  'base32', 'punycode', 'morse-code', 'aes', 'des', 'classic-cipher',
  'text-encrypt'
])

function hasExistingButton(root, pattern) {
  return [...root.querySelectorAll('button')].some(btn => {
    const label = `${btn.textContent || ''} ${btn.getAttribute('aria-label') || ''} ${btn.title || ''}`
    return pattern.test(label)
  })
}

export function applyTwoColumnLayout(container, { toolId = '' } = {}) {
  if (!container || container.dataset.ioLayout) return false
  if (container.querySelector(IO_SKIP_SELECTOR)) return false

  const children = [...container.children]
  if (children.length < 2) return false

  // The output is the LAST top-level node that looks like a result.
  let outputIndex = -1
  for (let i = children.length - 1; i >= 0; i--) {
    if (isOutputNode(children[i])) { outputIndex = i; break }
  }
  if (outputIndex < 0) return false

  // The input run starts at the FIRST node before the output that holds an
  // editable textarea.
  let inputIndex = -1
  for (let i = 0; i < outputIndex; i++) {
    if (hasEditableTextarea(children[i])) { inputIndex = i; break }
  }
  if (inputIndex < 0) return false

  // Tools often render several result blocks (stats + table + list). Split at
  // the first result block after the input instead of only at the very last
  // node, otherwise the table stays in the input column and the output column
  // holds just a short summary.
  let splitIndex = outputIndex
  for (let i = inputIndex + 1; i <= outputIndex; i++) {
    if (isOutputNode(children[i])) { splitIndex = i; break }
  }

  // Everything strictly before the input run (e.g. a mode segmented group that
  // should span full width above the split) stays put.
  const head = children.slice(0, inputIndex)
  const inputNodes = children.slice(inputIndex, splitIndex)
  const outputNodes = children.slice(splitIndex)
  if (!inputNodes.length || !outputNodes.length) return false

  // A lone label immediately before the input run belongs inside the input
  // column, not floating above the split (e.g. "输入文本" on the hash tools).
  while (head.length && head[head.length - 1].matches?.('.label')) {
    inputNodes.unshift(head.pop())
  }

  // Snapshot existing clear/swap buttons BEFORE moving children out of container
  // into inputCol/outputCol, otherwise container no longer contains them yet.
  const alreadyHasClear = hasExistingButton(container, /清空|清除|重置/)
  const alreadyHasSwap = hasExistingButton(container, /交换|互换/)
  const hasBinaryToggle = Boolean(
    [...container.querySelectorAll('.segmented-group[role="radiogroup"]')]
      .some(seg => seg.querySelectorAll('[role="radio"]').length === 2)
  )

  const grid = createElement('div', { className: 'tool-io-grid' })
  const inputCol = createElement('div', { className: 'tool-io-col tool-io-input' })
  const outputCol = createElement('div', { className: 'tool-io-col tool-io-output' })
  inputCol.append(...inputNodes)
  outputCol.append(...outputNodes)

  // Keep the input card tidy: bare option rows / action buttons that sat next
  // to the input section belong inside it, not loose under the card.
  const firstInputSection = inputCol.querySelector(':scope > .tool-section')
  const firstInputBody = firstInputSection?.querySelector(':scope > .tool-section-body')
  if (firstInputBody) {
    for (const child of [...inputCol.children]) {
      if (child !== firstInputSection && !child.classList.contains('tool-section')) {
        firstInputBody.appendChild(child)
      }
    }
  }

  // Provide a consistent "清空" action when the tool has an editable textarea
  // and doesn't already offer its own clear/reset button.
  const inputTA = inputCol.querySelector('textarea:not([readonly])')
  const outputTA = outputCol.querySelector('textarea[readonly]')
  if (inputTA && !alreadyHasClear) {
    const header = firstInputSection?.querySelector(':scope > .tool-section-header')
    const targetGroup = header
      ? (header.querySelector(':scope > .btn-group') || (() => {
          const g = createElement('div', { className: 'btn-group' })
          header.appendChild(g)
          return g
        })())
      : inputCol.querySelector('.btn-group')
    if (targetGroup) {
      targetGroup.appendChild(createElement('button', {
        className: header ? 'btn btn-secondary btn-sm' : 'btn btn-secondary',
        type: 'button',
        textContent: '清空',
        onClick: () => {
          inputTA.value = ''
          inputTA.dispatchEvent(new Event('input', { bubbles: true }))
          inputTA.dispatchEvent(new Event('change', { bubbles: true }))
          if (outputTA) outputTA.value = ''
          inputTA.focus()
        }
      }))
    }
  }

  // Only offer the swap button when the tool is genuinely bidirectional or
  // iterative — never on one-way hashes/generators/extractors, and never when
  // the tool already renders its own swap control (e.g. json-yaml).
  const canSwap = Boolean(
    inputTA && outputTA &&
    !alreadyHasSwap &&
    (container.dataset.swappable === 'true' || hasBinaryToggle || SWAP_ALLOWED_TOOLS.has(toolId))
  )

  if (canSwap) {
    const swapBtn = createElement('button', {
      className: 'io-swap-btn',
      type: 'button',
      title: '交换输入与输出',
      'aria-label': '交换输入与输出',
      innerHTML: allIcons.swap,
      onClick: () => {
        // Capture the output BEFORE flipping direction — flipping re-runs the
        // tool on the old input and would clobber the output we want to reuse.
        const outValue = outputTA.value
        // Flip a binary direction toggle so the refilled input converts back.
        const seg = container.querySelector('.segmented-group[role="radiogroup"]')
        if (seg) {
          const radios = [...seg.querySelectorAll('[role="radio"]')]
          if (radios.length === 2) {
            radios.find(r => r.getAttribute('aria-checked') !== 'true')?.click()
          }
        }
        inputTA.value = outValue
        inputTA.dispatchEvent(new Event('input', { bubbles: true }))
        inputTA.focus()
      }
    })
    const swapCol = createElement('div', { className: 'tool-io-swap' }, [swapBtn])
    grid.append(inputCol, swapCol, outputCol)
    grid.classList.add('has-swap')
  } else {
    grid.append(inputCol, outputCol)
  }

  // Reassemble: leading full-width nodes, then the split grid.
  container.append(...head, grid)
  container.dataset.ioLayout = 'split'
  return true
}
