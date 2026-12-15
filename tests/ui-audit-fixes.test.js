import { describe, expect, it, vi } from 'vitest'
import { loadToolById } from '../src/tools/registry.js'
import { applyTwoColumnLayout, createDropLabel, enhanceResultSections } from '../src/utils/dom.js'

async function mount(id, { layout = false, toolbar = false } = {}) {
  const tool = await loadToolById(id)
  const container = document.createElement('main')
  document.body.replaceChildren(container)
  const dispose = tool.render(container)
  if (layout) applyTwoColumnLayout(container, { toolId: id })
  if (toolbar) enhanceResultSections(container, { toolName: id })
  return { container, dispose }
}

function clickButton(container, text) {
  const btn = [...container.querySelectorAll('button')].find(b => b.textContent.trim() === text)
  expect(btn, `button "${text}" should exist`).toBeTruthy()
  btn.click()
  return btn
}

describe('UI & UX audit fixes', () => {
  it('createDropLabel handles dragover, dragleave, drop and file change', () => {
    const input = document.createElement('input')
    input.type = 'file'
    const onFile = vi.fn()
    const label = createDropLabel(input, { title: '选择文件', hint: '本地处理', onFile })
    document.body.replaceChildren(label)

    const dragOver = new Event('dragover', { cancelable: true })
    label.dispatchEvent(dragOver)
    expect(label.classList.contains('dragover')).toBe(true)

    label.dispatchEvent(new Event('dragleave'))
    expect(label.classList.contains('dragover')).toBe(false)

    const sampleFile = new File(['hello'], 'demo.png', { type: 'image/png' })
    const dropEvent = new Event('drop', { cancelable: true })
    Object.defineProperty(dropEvent, 'dataTransfer', { value: { files: [sampleFile] } })
    label.dispatchEvent(dropEvent)
    expect(onFile).toHaveBeenCalledWith(sampleFile)
    expect(label.querySelector('strong').textContent).toBe('demo.png')
  })

  it('layout auto-injects a working clear button for two-column tools without one', async () => {
    const { container } = await mount('md5', { layout: true })
    const [input, output] = container.querySelectorAll('textarea')
    input.value = 'abc'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    clickButton(container, '清空')
    expect(input.value).toBe('')
    expect(output.value).toBe('')

    // Tools that already provide their own Clear button must not get a duplicate.
    for (const id of ['base64', 'json', 'json-yaml', 'prompt-security']) {
      const { container: c } = await mount(id, { layout: true })
      const clears = [...c.querySelectorAll('button')].filter(b => b.textContent.trim() === '清空')
      expect(clears, `${id} should have exactly one 清空 button`).toHaveLength(1)
    }
  })

  it('result-toolbar skips reference tools and guards empty downloads', async () => {
    const { container: refContainer } = await mount('git-ref', { toolbar: true })
    expect(refContainer.querySelector('.btn-icon[aria-label="发送到其他工具"]')).toBeNull()

    const { container: jsonContainer } = await mount('json', { layout: true, toolbar: true })
    const dlBtn = jsonContainer.querySelector('.btn-icon[aria-label="下载为文件"]')
    expect(dlBtn).not.toBeNull()
    dlBtn.click()
    expect(document.querySelector('.toast')?.textContent || '').toContain('没有可下载的内容')
  })

  it('timestamp live controls copy, pause/resume and fill below', async () => {
    const { container, dispose } = await mount('timestamp')
    expect(container.querySelector('.sub-label').textContent).not.toContain('1970')
    clickButton(container, '复制秒')
    clickButton(container, '复制毫秒')
    const pause = clickButton(container, '暂停')
    expect(pause.textContent).toBe('继续')
    pause.click()
    expect(pause.textContent).toBe('暂停')
    clickButton(container, '填入下方')
    expect(container.querySelector('input[type="text"]').value).toMatch(/^\d{10}$/)
    dispose?.()
  })

  it('json, markdown, regex, color-contrast and gradient-gen new interactions work', async () => {
    const { container: jsonC } = await mount('json', { layout: true })
    clickButton(jsonC, '示例数据')
    expect(jsonC.querySelectorAll('textarea')[1].value).toContain('"OnlineToolbox"')
    clickButton(jsonC, '清空')
    expect(jsonC.querySelectorAll('textarea')[0].value).toBe('')

    const { container: mdC, dispose: mdDispose } = await mount('markdown')
    expect(mdC.classList.contains('tool-wide')).toBe(true)
    clickButton(mdC, '示例数据')
    expect(mdC.querySelector('.markdown-preview').innerHTML).toContain('<h1>')
    clickButton(mdC, '复制 HTML')
    clickButton(mdC, '清空')
    expect(mdC.querySelector('textarea').value).toBe('')
    mdDispose?.()

    const { container: rxC } = await mount('regex')
    clickButton(rxC, '邮箱')
    expect(rxC.querySelector('.result-box').innerHTML).toContain('regex-match')
    clickButton(rxC, '示例数据')
    expect(rxC.querySelector('table')).not.toBeNull()
    clickButton(rxC, '清空')
    expect(rxC.querySelector('input[type="text"]').value).toBe('')

    const { container: ccC } = await mount('color-contrast')
    clickButton(ccC, '交换前景/背景')
    const [fg, bg] = [...ccC.querySelectorAll('input[type="text"]')]
    expect(fg.value).toBe('#ffffff')
    expect(bg.value).toBe('#1f2937')
    expect(ccC.querySelector('.contrast-result').textContent).toContain('AAA')

    const { container: ggC } = await mount('gradient-gen')
    clickButton(ggC, '日落')
    expect(ggC.querySelector('textarea').value).toContain('#f97316')
    clickButton(ggC, '→ 90°')
    expect(ggC.querySelector('textarea').value).toContain('90deg')
  })

  it('llm-models supports wide table, search and sorting', async () => {
    const { container } = await mount('llm-models')
    expect(container.classList.contains('tool-wide')).toBe(true)
    const search = container.querySelector('input[type="search"]')
    search.value = 'deepseek'
    search.dispatchEvent(new Event('input'))
    expect(container.querySelectorAll('tbody tr').length).toBeGreaterThan(0)
    search.value = 'nonexistent-model-xyz'
    search.dispatchEvent(new Event('input'))
    expect(container.textContent).toContain('没有匹配的模型')
    search.value = ''
    search.dispatchEvent(new Event('input'))
    const sort = container.querySelector('select')
    for (const val of ['input-asc', 'output-asc', 'context-desc']) {
      sort.value = val
      sort.dispatchEvent(new Event('change'))
      expect(container.querySelectorAll('tbody tr').length).toBeGreaterThan(10)
    }
  })

  it('sample buttons auto-run output on text-diff, json-diff, json-xml, and json-yaml', async () => {
    const { container: tdC } = await mount('text-diff')
    clickButton(tdC, '示例数据')
    expect(tdC.querySelectorAll('.diff-line').length).toBeGreaterThan(0)
    clickButton(tdC, '交换左右')
    clickButton(tdC, '清空')
    expect(tdC.querySelectorAll('textarea')[0].value).toBe('')

    const { container: jdC } = await mount('json-diff')
    clickButton(jdC, '示例数据')
    expect(jdC.querySelector('.diff-summary').textContent).toContain('共')
    clickButton(jdC, '交换左右')
    clickButton(jdC, '清空')
    expect(jdC.querySelectorAll('textarea')[0].value).toBe('')

    const { container: jxC } = await mount('json-xml')
    clickButton(jxC, '示例数据')
    expect(jxC.querySelectorAll('textarea')[1].value).toContain('<?xml')
    clickButton(jxC, '清空')
    expect(jxC.querySelectorAll('textarea')[0].value).toBe('')

    const { container: jyC } = await mount('json-yaml')
    clickButton(jyC, 'JSON 示例')
    expect(jyC.querySelectorAll('textarea')[1].value).toContain('name:')
    clickButton(jyC, 'YAML 示例')
    expect(jyC.querySelectorAll('textarea')[1].value).toContain('"name"')
    clickButton(jyC, '清空')
    expect(jyC.querySelectorAll('textarea')[0].value).toBe('')
  })

  it('cold-start tools populate valid outputs on sample click', async () => {
    const sampleTools = [
      'prompt-security', 'svg-compress', 'totp', 'header-parse', 'md-to-html',
      'char-count', 'radix', 'amount-cn', 'bank-card', 'credit-code', 'big-number'
    ]
    for (const id of sampleTools) {
      const { container, dispose } = await mount(id)
      clickButton(container, '示例数据')
      expect(container.textContent.length, `${id} should render sample result`).toBeGreaterThan(30)
      dispose?.()
    }
  })

  it('prefilled tools cycle to a different sample on click', async () => {
    for (const id of ['lunar-calendar', 'prompt-template', 'vector-similarity']) {
      const { container } = await mount(id)
      const before = [...container.querySelectorAll('textarea, input[type="date"]')].map(el => el.value)
      clickButton(container, '示例数据')
      const after = [...container.querySelectorAll('textarea, input[type="date"]')].map(el => el.value)
      expect(after, `${id} should change value when clicking 示例数据`).not.toEqual(before)
    }
  })
})
