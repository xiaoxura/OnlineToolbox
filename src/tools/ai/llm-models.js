import { createElement, createSection, createFilterGroup, createTableScroll } from '../../utils/dom.js'
import {
  DATA_UPDATED, PRICING_SOURCES, cachedInputPrice, formatTokens,
  models, providerName, providerNotes, providers
} from './models.js'

const money = value => `$${Number(value.toFixed(4))}`

export default {
  render(container) {
    container.classList.add('tool-wide')
    const tableHost = createElement('div')
    const notesHost = createElement('div')
    let activeProvider = 'all'

    const filters = [{ value: 'all', label: '全部' }, ...providers.map(provider => ({ value: provider.id, label: provider.name }))]

    const searchInput = createElement('input', {
      className: 'input',
      type: 'search',
      placeholder: '搜索模型名称或 ID（如 claude、gpt、deepseek）…',
      'aria-label': '搜索模型'
    })
    const sortSelect = createElement('select', { className: 'select', 'aria-label': '排序方式' }, [
      createElement('option', { value: 'default', textContent: '默认排序' }),
      createElement('option', { value: 'input-asc', textContent: '输入价从低到高' }),
      createElement('option', { value: 'output-asc', textContent: '输出价从低到高' }),
      createElement('option', { value: 'context-desc', textContent: '上下文从大到小' })
    ])

    function renderTable() {
      const providerId = activeProvider
      const query = searchInput.value.trim().toLowerCase()
      const sortBy = sortSelect.value
      const showProvider = providerId === 'all'
      let rows = showProvider ? [...models] : models.filter(model => model.provider === providerId)
      if (query) {
        rows = rows.filter(model =>
          model.name.toLowerCase().includes(query) ||
          model.id.toLowerCase().includes(query) ||
          providerName(model.provider).toLowerCase().includes(query)
        )
      }
      if (sortBy === 'input-asc') rows.sort((a, b) => a.input - b.input)
      else if (sortBy === 'output-asc') rows.sort((a, b) => a.output - b.output)
      else if (sortBy === 'context-desc') rows.sort((a, b) => (b.context || 0) - (a.context || 0))

      const headers = ['模型', '模型 ID', '上下文', '输入 / 1M', '输出 / 1M', '缓存输入 / 1M']
      if (showProvider) headers.unshift('厂商')

      if (!rows.length) {
        tableHost.replaceChildren(createElement('div', { className: 'form-hint', textContent: '没有匹配的模型。' }))
      } else {
        const table = createElement('table', { className: 'result-table' })
        table.append(
          createElement('thead', {}, [
            createElement('tr', {}, headers.map(label => createElement('th', { textContent: label, style: 'white-space:nowrap' })))
          ]),
          createElement('tbody', {}, rows.map(model => {
            const cells = [
              createElement('td', {}, [
                createElement('div', { textContent: model.name }),
                ...(model.note ? [createElement('div', { className: 'sub-label', textContent: model.note })] : [])
              ]),
              createElement('td', { className: 'code-text', textContent: model.id, style: 'white-space:nowrap' }),
              createElement('td', { textContent: formatTokens(model.context), style: 'white-space:nowrap' }),
              createElement('td', { textContent: money(model.input), style: 'white-space:nowrap' }),
              createElement('td', { textContent: money(model.output), style: 'white-space:nowrap' }),
              createElement('td', { textContent: money(cachedInputPrice(model)), style: 'white-space:nowrap' })
            ]
            if (showProvider) cells.unshift(createElement('td', { textContent: providerName(model.provider), style: 'white-space:nowrap' }))
            return createElement('tr', {}, cells)
          }))
        )

        const host = createElement('div')
        host.appendChild(table)
        createTableScroll(table, '模型价格对照表，可横向滚动')
        tableHost.replaceChildren(host)
      }

      const shown = showProvider ? providers : providers.filter(provider => provider.id === providerId)
      notesHost.replaceChildren(...shown.map(provider => createElement('div', { className: 'form-hint' }, [
        createElement('strong', { textContent: `${provider.name}：` }),
        createElement('span', { textContent: providerNotes[provider.id] })
      ])))
    }

    const filterGroup = createFilterGroup(filters, value => {
      activeProvider = value
      renderTable()
    }, { label: '厂商筛选' })
    searchInput.addEventListener('input', renderTable)
    sortSelect.addEventListener('change', renderTable)

    const sourceList = createElement('ul', {}, PRICING_SOURCES.map(source =>
      createElement('li', {}, [
        createElement('a', { href: source.url, target: '_blank', rel: 'noopener noreferrer', textContent: source.name })
      ])
    ))

    renderTable()

    container.append(
      createElement('div', { className: 'form-hint', textContent: `数据日期：${DATA_UPDATED} · 共 ${models.length} 个模型，价格为官方标价（USD / 每百万 token）。` }),
      createElement('div', { className: 'form-group' }, [
        createElement('label', { className: 'label', textContent: '厂商' }),
        filterGroup
      ]),
      createElement('div', { className: 'form-row' }, [
        createElement('div', { className: 'form-group' }, [
          createElement('label', { className: 'label', textContent: '搜索' }),
          searchInput
        ]),
        createElement('div', { className: 'form-group' }, [
          createElement('label', { className: 'label', textContent: '排序' }),
          sortSelect
        ])
      ]),
      createSection('模型价格', tableHost),
      createSection('计费说明', notesHost),
      createSection('数据来源', createElement('div', {}, [
        createElement('p', {
          className: 'form-hint',
          textContent: `价格为官方标价（USD / 每百万 token），读取于 ${DATA_UPDATED}。厂商会随时调价，实际以官方页面为准；成本估算器中的单价可手动修改。`
        }),
        sourceList
      ]))
    )
  }
}
