import { createElement, createSection, createCopyButton } from '../../utils/dom.js'

export default {
  render(container) {
    const input = createElement('textarea', {
      className: 'textarea large',
      placeholder: '粘贴 SVG 代码...'
    })

    const output = createElement('textarea', {
      className: 'textarea large',
      readOnly: true,
      placeholder: '压缩后的 SVG 将显示在这里...'
    })

    const sizeInfo = createElement('div', { className: 'inline-result' })

    function compressSVG(svg) {
      let result = svg

      // Remove comments
      result = result.replace(/<!--[\s\S]*?-->/g, '')

      // Remove metadata
      result = result.replace(/<metadata[\s\S]*?<\/metadata>/gi, '')
      result = result.replace(/<\?xml[^?]*\?>/gi, '')

      // Remove editor namespaces
      const nsList = [
        'inkscape', 'sodipodi', 'sketch', 'adobe', 'illustrator',
        'xmlns:inkscape', 'xmlns:sodipodi', 'xmlns:sketch',
        'xmlns:dc', 'xmlns:cc', 'xmlns:rdf'
      ]
      nsList.forEach(ns => {
        const attr = ns.startsWith('xmlns:') ? ns : `${ns}:[a-zA-Z-]+`
        const re = new RegExp('\\s+' + attr.replace(':', '\\:') + '="[^"]*"', 'gi')
        result = result.replace(re, '')
      })

      // Remove empty groups
      result = result.replace(/<g>\s*<\/g>/gi, '')

      // Remove editor-specific elements
      result = result.replace(/<sodipodi:[^>]*\/?>[\s\S]*?<\/sodipodi:[^>]*>/gi, '')
      result = result.replace(/<sodipodi:[^>]*\/>/gi, '')
      result = result.replace(/<inkscape:[^>]*\/?>[\s\S]*?<\/inkscape:[^>]*>/gi, '')
      result = result.replace(/<inkscape:[^>]*\/>/gi, '')

      // Remove unnecessary attributes
      const removeAttrs = [
        'data-name', 'class',
        'xml:space', 'enable-background',
        'xmlns:xlink', 'xml:lang'
      ]
      removeAttrs.forEach(attr => {
        const re = new RegExp('\\s+' + attr.replace(':', '\\:') + '="[^"]*"', 'gi')
        result = result.replace(re, '')
      })

      // Drop ids that nothing references, but keep those used by url(#id),
      // href="#id" or xlink:href="#id" so gradients/masks/clips keep working.
      const referencedIds = new Set()
      for (const match of result.matchAll(/(?:url\(#|href="#|xlink:href="#)([^)"']+)/g)) {
        referencedIds.add(match[1])
      }
      result = result.replace(/\s+id="([^"]*)"/gi, (match, id) => referencedIds.has(id) ? match : '')

      // Remove excess whitespace
      result = result.replace(/\n\s*/g, '')
      result = result.replace(/\s{2,}/g, ' ')
      result = result.replace(/>\s+</g, '><')
      result = result.trim()

      return result
    }

    const compressBtn = createElement('button', {
      className: 'btn btn-primary',
      textContent: '压缩',
      onClick: () => {
        const svg = input.value.trim()
        if (!svg) return

        const compressed = compressSVG(svg)
        output.value = compressed

        const before = new Blob([svg]).size
        const after = new Blob([compressed]).size
        const ratio = before > 0 ? ((1 - after / before) * 100).toFixed(1) : 0

        sizeInfo.innerHTML = ''
        const stats = [
          { label: '原始大小', value: before + ' B' },
          { label: '压缩后', value: after + ' B' },
          { label: '压缩率', value: ratio + '%' }
        ]
        stats.forEach(s => {
          const item = createElement('span', { className: 'stat-item' }, [
            createElement('span', { className: 'stat-label', textContent: s.label + ': ' }),
            createElement('span', { className: 'stat-value', textContent: s.value })
          ])
          sizeInfo.appendChild(item)
        })
      }
    })

    const SAMPLE_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Exported from Vector Editor -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" viewBox="0 0 120 120" width="120" height="120">
  <metadata>OnlineToolbox SVG Sample</metadata>
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4f46e5" />
      <stop offset="100%" stop-color="#06b6d4" />
    </linearGradient>
  </defs>
  <g></g>
  <rect id="unused-bg" data-name="background" x="10" y="10" width="100" height="100" rx="20" fill="url(#bgGrad)" />
  <circle id="unused-dot" cx="60" cy="60" r="24" fill="#ffffff" />
</svg>`

    const sampleBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '示例数据',
      onClick: () => {
        input.value = SAMPLE_SVG
        compressBtn.click()
      }
    })

    const copyBtn = createCopyButton(() => output.value)
    const btnGroup = createElement('div', { className: 'btn-group' }, [compressBtn, sampleBtn])

    const inputSection = createSection('SVG 输入', input)
    const outputSection = createSection('压缩结果', output, [copyBtn])

    container.appendChild(inputSection)
    container.appendChild(btnGroup)
    container.appendChild(sizeInfo)
    container.appendChild(outputSection)
  }
}
