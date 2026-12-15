import "../../styles/tools/gradient-palette.css"
import { createElement, createSection, createSegmentedGroup, createCopyButton } from '../../utils/dom.js'

const PRESETS = [
  { name: '极光', angle: 135, stops: [{ color: '#6366f1', position: 0 }, { color: '#06b6d4', position: 100 }] },
  { name: '日落', angle: 120, stops: [{ color: '#f97316', position: 0 }, { color: '#ec4899', position: 100 }] },
  { name: '深海', angle: 135, stops: [{ color: '#0f172a', position: 0 }, { color: '#1d4ed8', position: 55 }, { color: '#38bdf8', position: 100 }] },
  { name: '薄荷', angle: 90, stops: [{ color: '#10b981', position: 0 }, { color: '#34d399', position: 50 }, { color: '#06b6d4', position: 100 }] },
  { name: '紫霞', angle: 135, stops: [{ color: '#8b5cf6', position: 0 }, { color: '#ec4899', position: 50 }, { color: '#f59e0b', position: 100 }] }
]

export default {
  render(container) {
    let currentMode = 'linear'
    let colorStops = PRESETS[0].stops.map(s => ({ ...s }))

    const angleInput = createElement('input', {
      className: 'input',
      type: 'number',
      id: 'gg-angle',
      value: '135',
      min: '0',
      max: '360',
      onInput: () => {
        angleRange.value = String(Math.max(0, Math.min(360, parseInt(angleInput.value, 10) || 0)))
        updatePreview()
      }
    })
    const angleRange = createElement('input', {
      className: 'range-input',
      type: 'range',
      min: '0',
      max: '360',
      value: '135',
      'aria-label': '渐变角度滑块',
      onInput: () => {
        angleInput.value = angleRange.value
        updatePreview()
      }
    })
    const quickAngles = createElement('div', { className: 'btn-group' }, [
      ['↑ 0°', 0], ['↗ 45°', 45], ['→ 90°', 90], ['↘ 135°', 135], ['↓ 180°', 180]
    ].map(([label, deg]) => createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: label,
      onClick: () => {
        angleInput.value = String(deg)
        angleRange.value = String(deg)
        updatePreview()
      }
    })))
    const angleGroup = createElement('div', { className: 'form-group gradient-angle' }, [
      createElement('label', { className: 'label', for: 'gg-angle' }, ['角度 (0-360)']),
      angleInput,
      angleRange,
      quickAngles
    ])

    const shapeSelect = createElement('select', { className: 'select', id: 'gg-shape', onChange: updatePreview }, [
      createElement('option', { value: 'circle' }, ['圆形 (circle)']),
      createElement('option', { value: 'ellipse', selected: 'true' }, ['椭圆 (ellipse)'])
    ])
    const shapeGroup = createElement('div', { className: 'form-group gradient-shape' }, [
      createElement('label', { className: 'label', for: 'gg-shape' }, ['形状']),
      shapeSelect
    ])

    const linearOptions = createElement('div', { className: 'form-group' }, [angleGroup])
    const radialOptions = createElement('div', { className: 'form-group' }, [shapeGroup])
    radialOptions.setAttribute('hidden', 'true')

    const stopsContainer = createElement('div', { className: 'form-group gradient-stops' })

    const addStopBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '+ 添加色标',
      onClick: () => {
        colorStops.push({ color: '#00ff00', position: 50 })
        renderStops()
        updatePreview()
      }
    })

    const previewArea = createElement('div', { className: 'result-box visual-preview' })

    const cssOutput = createElement('textarea', {
      className: 'textarea',
      rows: '3',
      readonly: 'readonly'
    })

    const copyBtn = createCopyButton(() => cssOutput.value)

    function renderStops() {
      stopsContainer.innerHTML = ''
      colorStops.forEach((stop, index) => {
        const colorInput = createElement('input', {
          className: 'input',
          type: 'color',
          value: stop.color,
          onChange: (e) => {
            colorStops[index].color = e.target.value
            updatePreview()
          }
        })

        const posInput = createElement('input', {
          className: 'input',
          type: 'number',
          value: String(stop.position),
          min: '0',
          max: '100',
          onChange: (e) => {
            colorStops[index].position = Math.max(0, Math.min(100, parseInt(e.target.value) || 0))
            updatePreview()
          }
        })

        const removeBtn = createElement('button', {
          className: 'btn-icon gradient-stop-remove',
          type: 'button',
          title: '删除色标',
          'aria-label': `删除第 ${index + 1} 个色标`,
          textContent: '×',
          disabled: colorStops.length <= 2,
          onClick: () => {
            if (colorStops.length > 2) {
              colorStops.splice(index, 1)
              renderStops()
              updatePreview()
            }
          }
        })

        const stopRow = createElement('div', { className: 'gradient-stop-row' }, [
          createElement('div', { className: 'form-group' }, [
            createElement('label', { className: 'label' }, ['颜色']),
            colorInput
          ]),
          createElement('div', { className: 'form-group' }, [
            createElement('label', { className: 'label' }, ['位置 (%)']),
            posInput
          ]),
          removeBtn
        ])

        stopsContainer.appendChild(stopRow)
      })
    }

    function buildGradientCSS() {
      const sortedStops = [...colorStops].sort((a, b) => a.position - b.position)
      const stopsStr = sortedStops.map(s => `${s.color} ${s.position}%`).join(', ')

      if (currentMode === 'linear') {
        const angle = parseInt(angleInput.value) || 90
        return `background: linear-gradient(${angle}deg, ${stopsStr});`
      } else {
        const shape = shapeSelect.value
        return `background: radial-gradient(${shape}, ${stopsStr});`
      }
    }

    function updatePreview() {
      const css = buildGradientCSS()
      previewArea.setAttribute('style', css)
      cssOutput.value = css
    }

    const tabGroup = createSegmentedGroup([
      { label: '线性渐变', value: 'linear' },
      { label: '径向渐变', value: 'radial' }
    ], (value) => {
      currentMode = value
      if (value === 'linear') {
        linearOptions.removeAttribute('hidden')
        radialOptions.setAttribute('hidden', 'true')
      } else {
        linearOptions.setAttribute('hidden', 'true')
        radialOptions.removeAttribute('hidden')
      }
      updatePreview()
    })

    const angleRow = createElement('div', { className: 'form-row' }, [linearOptions, radialOptions])
    const presetRow = createElement('div', { className: 'btn-group' }, PRESETS.map(preset =>
      createElement('button', {
        className: 'btn btn-secondary btn-sm',
        type: 'button',
        textContent: preset.name,
        onClick: () => {
          colorStops = preset.stops.map(s => ({ ...s }))
          angleInput.value = String(preset.angle)
          angleRange.value = String(preset.angle)
          renderStops()
          updatePreview()
        }
      })
    ))

    container.appendChild(tabGroup)
    container.appendChild(createSection('精选预设', presetRow))
    container.appendChild(angleRow)
    container.appendChild(stopsContainer)
    container.appendChild(addStopBtn)
    container.appendChild(previewArea)
    container.appendChild(createSection('CSS 代码', cssOutput, [copyBtn]))

    renderStops()
    updatePreview()
  }
}
