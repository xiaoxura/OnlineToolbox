import '../../styles/tools/drop-area.css'
import '../../styles/tools/image-stitch.css'
import { createDropLabel, createElement, createSection, createSegmentedGroup, showToast } from '../../utils/dom.js'
import { downloadBlob } from '../../utils/download.js'

export const GRID_PRESETS = [
  { value: '3x3', label: '3×3 九宫格', cols: 3, rows: 3 },
  { value: '2x2', label: '2×2 四宫格', cols: 2, rows: 2 },
  { value: '3x1', label: '3×1 横三图', cols: 3, rows: 1 },
  { value: '1x3', label: '1×3 竖三图', cols: 1, rows: 3 }
]

function toPosInt(value, fallback = 1) {
  const num = Number(value)
  if (!Number.isFinite(num) || num <= 0) return fallback
  return Math.max(1, Math.round(num))
}

export function computeStitchLayout(sizes = [], { direction = 'vertical', gap = 0, align = 'center' } = {}) {
  if (!Array.isArray(sizes) || sizes.length === 0) {
    return { width: 0, height: 0, placements: [] }
  }

  const normalized = sizes.map(item => ({
    width: toPosInt(item?.width, 1),
    height: toPosInt(item?.height, 1)
  }))
  const safeGap = Math.max(0, Math.round(Number(gap) || 0))
  const isHorizontal = direction === 'horizontal'
  const safeAlign = align === 'start' || align === 'end' ? align : 'center'

  if (isHorizontal) {
    const totalWidth =
      normalized.reduce((sum, item) => sum + item.width, 0) + safeGap * Math.max(0, normalized.length - 1)
    const maxHeight = normalized.reduce((max, item) => Math.max(max, item.height), 0)
    let cursorX = 0
    const placements = normalized.map(item => {
      const y =
        safeAlign === 'start'
          ? 0
          : safeAlign === 'end'
            ? maxHeight - item.height
            : Math.round((maxHeight - item.height) / 2)
      const placement = { x: cursorX, y, width: item.width, height: item.height }
      cursorX += item.width + safeGap
      return placement
    })
    return { width: totalWidth, height: maxHeight, placements }
  }

  const maxWidth = normalized.reduce((max, item) => Math.max(max, item.width), 0)
  const totalHeight =
    normalized.reduce((sum, item) => sum + item.height, 0) + safeGap * Math.max(0, normalized.length - 1)
  let cursorY = 0
  const placements = normalized.map(item => {
    const x =
      safeAlign === 'start'
        ? 0
        : safeAlign === 'end'
          ? maxWidth - item.width
          : Math.round((maxWidth - item.width) / 2)
    const placement = { x, y: cursorY, width: item.width, height: item.height }
    cursorY += item.height + safeGap
    return placement
  })
  return { width: maxWidth, height: totalHeight, placements }
}

export function computeGridSlices(width, height, cols, rows) {
  const safeW = toPosInt(width, 1)
  const safeH = toPosInt(height, 1)
  const safeCols = toPosInt(cols, 1)
  const safeRows = toPosInt(rows, 1)

  const slices = []
  for (let row = 0; row < safeRows; row++) {
    const y0 = Math.round((row * safeH) / safeRows)
    const y1 = Math.round(((row + 1) * safeH) / safeRows)
    for (let col = 0; col < safeCols; col++) {
      const x0 = Math.round((col * safeW) / safeCols)
      const x1 = Math.round(((col + 1) * safeW) / safeCols)
      slices.push({
        row,
        col,
        x: x0,
        y: y0,
        width: Math.max(1, x1 - x0),
        height: Math.max(1, y1 - y0)
      })
    }
  }
  return slices
}

function decodeImage(file) {
  if (typeof createImageBitmap === 'function') return createImageBitmap(file)
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('无法解码图片文件'))
    }
    img.src = url
  })
}

function canvasToBlob(canvas, mime = 'image/png') {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob !== 'function') {
      reject(new Error('当前浏览器不支持画布导出'))
      return
    }
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('图片导出失败'))), mime)
  })
}

async function createSampleStitchCards() {
  const specs = [
    { name: 'card-01-indigo.png', width: 360, height: 180, bg: '#4f46e5', title: '01 · 灵感构思', sub: '360 × 180' },
    { name: 'card-02-teal.png', width: 320, height: 180, bg: '#0d9488', title: '02 · 本地拼接', sub: '320 × 180' },
    { name: 'card-03-amber.png', width: 360, height: 180, bg: '#d97706', title: '03 · 高清导出', sub: '360 × 180' }
  ]

  const files = []
  for (const spec of specs) {
    const canvas = document.createElement('canvas')
    canvas.width = spec.width
    canvas.height = spec.height
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.fillStyle = spec.bg
      ctx.fillRect(0, 0, spec.width, spec.height)
      ctx.fillStyle = 'rgba(255,255,255,0.16)'
      ctx.fillRect(16, 16, spec.width - 32, spec.height - 32)
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 26px sans-serif'
      ctx.fillText(spec.title, 34, 86)
      ctx.font = '15px sans-serif'
      ctx.fillText(spec.sub, 34, 122)
    }
    const blob = await canvasToBlob(canvas, 'image/png')
    files.push(new File([blob], spec.name, { type: 'image/png' }))
  }
  return files
}

async function createSampleGridBlob() {
  const canvas = document.createElement('canvas')
  canvas.width = 600
  canvas.height = 600
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const colors = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6', '#ef4444', '#6366f1']
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const idx = r * 3 + c
      ctx.fillStyle = colors[idx]
      ctx.fillRect(c * 200, r * 200, 200, 200)
      ctx.fillStyle = 'rgba(255,255,255,0.22)'
      ctx.beginPath()
      ctx.arc(c * 200 + 100, r * 200 + 100, 56, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 48px sans-serif'
      ctx.fillText(String(idx + 1), c * 200 + 84, r * 200 + 116)
    }
  }
  const blob = await canvasToBlob(canvas, 'image/png')
  return new File([blob], 'sample-grid-600.png', { type: 'image/png' })
}

export default {
  render(container) {
    container.classList.add('tool-wide')

    let activeMode = 'stitch'
    // Stitch mode state
    let stitchItems = []
    let stitchDirection = 'vertical'
    let stitchAlign = 'center'
    // Grid slice mode state
    let gridBitmap = null
    let gridBaseName = 'grid'
    let gridPresetKey = '3x3'
    let sliceCanvases = []

    const modeGroup = createSegmentedGroup(
      [
        { value: 'stitch', label: '多图拼接' },
        { value: 'grid', label: '九宫格切图' }
      ],
      value => {
        activeMode = value
        stitchPanel.classList.toggle('hidden', activeMode !== 'stitch')
        gridPanel.classList.toggle('hidden', activeMode !== 'grid')
      },
      { label: '工具模式' }
    )

    // ==================== Mode 1: 多图拼接 ====================
    const stitchFileInput = createElement('input', {
      className: 'input',
      type: 'file',
      accept: 'image/*',
      multiple: true,
      'aria-label': '选择多张待拼接图片'
    })

    const stitchDrop = createDropLabel(stitchFileInput, {
      title: '选择或拖入多张图片（支持一次多选）',
      hint: '支持 PNG / JPEG / WebP，可拖拽排序或调整间距与对齐',
      onFile: file => addStitchFiles([file])
    })

    // Capture multi-file drops before createDropLabel handles only the first file
    stitchDrop.addEventListener(
      'drop',
      event => {
        const files = event.dataTransfer?.files
        if (files && files.length > 1) {
          event.preventDefault()
          event.stopImmediatePropagation()
          stitchDrop.classList.remove('dragover')
          addStitchFiles([...files])
        }
      },
      true
    )

    stitchFileInput.addEventListener('change', () => {
      const files = stitchFileInput.files ? [...stitchFileInput.files] : []
      if (files.length) addStitchFiles(files)
      stitchFileInput.value = ''
    })

    const sampleStitchBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '示例多图',
      onClick: async () => {
        try {
          const files = await createSampleStitchCards()
          clearStitchItems()
          await addStitchFiles(files)
          showToast('已生成 3 张示例拼接图')
        } catch (err) {
          stitchError.textContent = `生成示例多图失败：${err instanceof Error ? err.message : String(err)}`
        }
      }
    })

    const clearStitchBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '清空列表',
      onClick: () => {
        clearStitchItems()
        renderStitchList()
        renderStitchCanvas()
      }
    })

    const directionGroup = createSegmentedGroup(
      [
        { value: 'vertical', label: '纵向长图' },
        { value: 'horizontal', label: '横向拼接' }
      ],
      value => {
        stitchDirection = value
        renderStitchCanvas()
      },
      { label: '拼接方向' }
    )

    const alignGroup = createSegmentedGroup(
      [
        { value: 'center', label: '居中' },
        { value: 'start', label: '左(顶)对齐' },
        { value: 'end', label: '右(底)对齐' }
      ],
      value => {
        stitchAlign = value
        renderStitchCanvas()
      },
      { label: '对齐方式' }
    )

    const gapInput = createElement('input', {
      className: 'input',
      type: 'number',
      min: '0',
      max: '200',
      step: '1',
      value: '12',
      'aria-label': '图片间距（px）'
    })

    const bgColorInput = createElement('input', {
      className: 'input',
      type: 'color',
      value: '#ffffff',
      'aria-label': '背景颜色'
    })

    const transparentBgCheckbox = createElement('input', {
      className: 'checkbox',
      type: 'checkbox',
      checked: false
    })

    const stitchListEl = createElement('ul', { className: 'image-stitch-list' })
    const stitchListEmpty = createElement('div', {
      className: 'form-hint',
      textContent: '暂无图片，请添加至少两张图片或点击「示例多图」'
    })

    const stitchCanvas = createElement('canvas', {
      className: 'image-stitch-canvas hidden',
      role: 'img',
      'aria-label': '多图拼接预览画布'
    })
    const stitchPlaceholder = createElement('div', {
      className: 'form-hint',
      textContent: '添加图片后将在此实时预览拼接效果'
    })

    const stitchStatus = createElement('div', { className: 'loading-text', role: 'status', 'aria-live': 'polite' })
    const stitchError = createElement('div', { className: 'error-text' })

    const downloadStitchBtn = createElement('button', {
      className: 'btn btn-success',
      type: 'button',
      textContent: '下载拼接图',
      disabled: true,
      onClick: async () => {
        if (!stitchItems.length) return
        try {
          const blob = await canvasToBlob(stitchCanvas, 'image/png')
          downloadBlob(`stitched-${stitchCanvas.width}x${stitchCanvas.height}.png`, blob)
        } catch (err) {
          stitchError.textContent = `导出拼接图失败：${err instanceof Error ? err.message : String(err)}`
        }
      }
    })

    function clearStitchItems() {
      stitchItems.forEach(item => {
        item.bitmap?.close?.()
        if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl)
      })
      stitchItems = []
    }

    async function addStitchFiles(files) {
      stitchError.textContent = ''
      for (const file of files) {
        if (!String(file.type || '').startsWith('image/')) continue
        try {
          const bitmap = await decodeImage(file)
          const thumbUrl = URL.createObjectURL(file)
          stitchItems.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: file.name || '未命名图片',
            width: bitmap.width,
            height: bitmap.height,
            bitmap,
            thumbUrl
          })
        } catch (err) {
          stitchError.textContent = `无法加载 ${file.name}：${err instanceof Error ? err.message : String(err)}`
        }
      }
      renderStitchList()
      renderStitchCanvas()
    }

    function moveStitchItem(index, delta) {
      const target = index + delta
      if (target < 0 || target >= stitchItems.length) return
      const [moved] = stitchItems.splice(index, 1)
      stitchItems.splice(target, 0, moved)
      renderStitchList()
      renderStitchCanvas()
    }

    function removeStitchItem(index) {
      const [removed] = stitchItems.splice(index, 1)
      if (removed) {
        removed.bitmap?.close?.()
        if (removed.thumbUrl) URL.revokeObjectURL(removed.thumbUrl)
      }
      renderStitchList()
      renderStitchCanvas()
    }

    function renderStitchList() {
      stitchListEl.replaceChildren()
      stitchListEmpty.hidden = stitchItems.length > 0
      stitchItems.forEach((item, index) => {
        const upBtn = createElement('button', {
          className: 'btn btn-secondary btn-sm',
          type: 'button',
          textContent: '上移',
          disabled: index === 0,
          onClick: () => moveStitchItem(index, -1)
        })
        const downBtn = createElement('button', {
          className: 'btn btn-secondary btn-sm',
          type: 'button',
          textContent: '下移',
          disabled: index === stitchItems.length - 1,
          onClick: () => moveStitchItem(index, 1)
        })
        const removeBtn = createElement('button', {
          className: 'btn btn-danger btn-sm',
          type: 'button',
          textContent: '移除',
          onClick: () => removeStitchItem(index)
        })
        stitchListEl.appendChild(
          createElement('li', { className: 'image-stitch-item' }, [
            createElement('img', { className: 'image-stitch-thumb', src: item.thumbUrl, alt: item.name }),
            createElement('div', { className: 'image-stitch-meta' }, [
              createElement('span', { className: 'image-stitch-name', textContent: item.name }),
              createElement('span', { className: 'image-stitch-dims', textContent: `${item.width} × ${item.height} px` })
            ]),
            createElement('div', { className: 'image-stitch-item-actions' }, [upBtn, downBtn, removeBtn])
          ])
        )
      })
    }

    function renderStitchCanvas() {
      if (stitchItems.length === 0) {
        stitchCanvas.classList.add('hidden')
        stitchPlaceholder.hidden = false
        downloadStitchBtn.disabled = true
        stitchStatus.textContent = ''
        return
      }

      const layout = computeStitchLayout(
        stitchItems.map(item => ({ width: item.width, height: item.height })),
        {
          direction: stitchDirection,
          gap: Number(gapInput.value) || 0,
          align: stitchAlign
        }
      )

      stitchCanvas.width = layout.width
      stitchCanvas.height = layout.height
      const ctx = stitchCanvas.getContext('2d')
      if (!ctx) return

      ctx.clearRect(0, 0, layout.width, layout.height)
      if (!transparentBgCheckbox.checked) {
        ctx.fillStyle = bgColorInput.value || '#ffffff'
        ctx.fillRect(0, 0, layout.width, layout.height)
      }

      layout.placements.forEach((pos, idx) => {
        ctx.drawImage(stitchItems[idx].bitmap, pos.x, pos.y, pos.width, pos.height)
      })

      stitchCanvas.classList.remove('hidden')
      stitchPlaceholder.hidden = true
      downloadStitchBtn.disabled = false
      stitchStatus.textContent = `已拼接 ${stitchItems.length} 张图片，输出尺寸 ${layout.width} × ${layout.height} px。`
    }

    gapInput.addEventListener('input', renderStitchCanvas)
    bgColorInput.addEventListener('input', renderStitchCanvas)
    transparentBgCheckbox.addEventListener('change', () => {
      bgColorInput.disabled = transparentBgCheckbox.checked
      renderStitchCanvas()
    })

    const stitchPanel = createElement('div', { className: 'image-stitch-panel tool-stack' }, [
      createElement('div', { className: 'image-stitch-layout' }, [
        createElement('div', { className: 'tool-stack' }, [
          createSection('添加待拼接图片', stitchDrop, [sampleStitchBtn, clearStitchBtn]),
          createSection(
            '拼接参数与排序',
            createElement('div', { className: 'tool-stack' }, [
              createElement('div', { className: 'form-group' }, [
                createElement('span', { className: 'label', textContent: '拼接方向' }),
                directionGroup
              ]),
              createElement('div', { className: 'form-group' }, [
                createElement('span', { className: 'label', textContent: '对齐方式' }),
                alignGroup
              ]),
              createElement('div', { className: 'form-row' }, [
                createElement('div', { className: 'form-group' }, [
                  createElement('label', { className: 'label', textContent: '图片间距（px）' }),
                  gapInput
                ]),
                createElement('div', { className: 'form-group' }, [
                  createElement('label', { className: 'label', textContent: '背景颜色' }),
                  bgColorInput
                ])
              ]),
              createElement('label', { className: 'checkbox-label' }, [
                transparentBgCheckbox,
                createElement('span', { textContent: '透明背景（导出 PNG 保留透明间隙）' })
              ]),
              stitchListEmpty,
              stitchListEl
            ])
          )
        ]),
        createElement('div', { className: 'tool-stack' }, [
          createSection(
            '拼接结果预览',
            createElement('div', { className: 'tool-stack' }, [
              createElement('div', { className: 'image-stitch-stage' }, [stitchCanvas, stitchPlaceholder]),
              createElement('div', { className: 'btn-group' }, [downloadStitchBtn]),
              stitchError,
              stitchStatus
            ])
          )
        ])
      ])
    ])

    // ==================== Mode 2: 九宫格切图 ====================
    const gridFileInput = createElement('input', {
      className: 'input',
      type: 'file',
      accept: 'image/*',
      'aria-label': '选择需要切分的图片'
    })

    const gridDrop = createDropLabel(gridFileInput, {
      title: '选择或拖入一张图片进行切图',
      hint: '支持 3×3 九宫格、2×2 四宫格、横三图与竖三图一键切分',
      onFile: file => loadGridImage(file)
    })

    gridFileInput.addEventListener('change', () => {
      const file = gridFileInput.files?.[0]
      if (file) loadGridImage(file)
    })

    const sampleGridBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '示例图片',
      onClick: async () => {
        try {
          const sampleFile = await createSampleGridBlob()
          if (sampleFile) await loadGridImage(sampleFile)
        } catch (err) {
          gridError.textContent = `生成示例图片失败：${err instanceof Error ? err.message : String(err)}`
        }
      }
    })

    const gridPresetGroup = createSegmentedGroup(
      GRID_PRESETS.map(item => ({ value: item.value, label: item.label })),
      value => {
        gridPresetKey = value
        renderGridSlices()
      },
      { label: '切图网格预设' }
    )

    const downloadAllBtn = createElement('button', {
      className: 'btn btn-success',
      type: 'button',
      textContent: '全部下载',
      disabled: true,
      onClick: async () => {
        if (!sliceCanvases.length) return
        try {
          for (const item of sliceCanvases) {
            const blob = await canvasToBlob(item.canvas, 'image/png')
            downloadBlob(`${gridBaseName}-r${item.row + 1}-c${item.col + 1}.png`, blob)
          }
          showToast(`已触发全部 ${sliceCanvases.length} 张切片下载`)
        } catch (err) {
          gridError.textContent = `批量下载失败：${err instanceof Error ? err.message : String(err)}`
        }
      }
    })

    const gridPreview = createElement('div', { className: 'image-grid-preview' })
    const gridPlaceholder = createElement('div', {
      className: 'form-hint',
      textContent: '选择一张图片或点击「示例图片」，即可预览并下载切分后的每一张图'
    })
    const gridStatus = createElement('div', { className: 'loading-text', role: 'status', 'aria-live': 'polite' })
    const gridError = createElement('div', { className: 'error-text' })

    function renderGridSlices() {
      gridPreview.replaceChildren()
      sliceCanvases = []
      if (!gridBitmap) {
        gridPlaceholder.hidden = false
        downloadAllBtn.disabled = true
        gridStatus.textContent = ''
        return
      }

      const preset = GRID_PRESETS.find(item => item.value === gridPresetKey) || GRID_PRESETS[0]
      const slices = computeGridSlices(gridBitmap.width, gridBitmap.height, preset.cols, preset.rows)
      gridPreview.style.setProperty('--grid-cols', String(preset.cols))
      gridPlaceholder.hidden = true

      slices.forEach((slice, index) => {
        const canvas = createElement('canvas', {
          className: 'image-grid-canvas',
          width: String(slice.width),
          height: String(slice.height),
          role: 'img',
          'aria-label': `切片 ${index + 1}`
        })
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.drawImage(
            gridBitmap,
            slice.x,
            slice.y,
            slice.width,
            slice.height,
            0,
            0,
            slice.width,
            slice.height
          )
        }

        const dlBtn = createElement('button', {
          className: 'btn btn-secondary btn-sm',
          type: 'button',
          textContent: '下载',
          onClick: async () => {
            try {
              const blob = await canvasToBlob(canvas, 'image/png')
              downloadBlob(`${gridBaseName}-r${slice.row + 1}-c${slice.col + 1}.png`, blob)
            } catch (err) {
              gridError.textContent = `下载切片失败：${err instanceof Error ? err.message : String(err)}`
            }
          }
        })

        sliceCanvases.push({ ...slice, canvas })
        gridPreview.appendChild(
          createElement('div', { className: 'image-grid-cell' }, [
            canvas,
            createElement('div', { className: 'image-grid-cell-foot' }, [
              createElement('span', { textContent: `#${index + 1} (${slice.width}×${slice.height})` }),
              dlBtn
            ])
          ])
        )
      })

      downloadAllBtn.disabled = false
      gridStatus.textContent = `已按 ${preset.label} 切分为 ${slices.length} 张切片（原图 ${gridBitmap.width} × ${gridBitmap.height} px）。`
    }

    async function loadGridImage(file) {
      gridError.textContent = ''
      try {
        if (!String(file.type || '').startsWith('image/')) {
          throw new Error('请选择有效的图片文件')
        }
        const bitmap = await decodeImage(file)
        gridBitmap?.close?.()
        gridBitmap = bitmap
        gridBaseName = String(file.name || 'grid').replace(/\.[^.]+$/, '') || 'grid'
        renderGridSlices()
      } catch (err) {
        gridError.textContent = `图片加载失败：${err instanceof Error ? err.message : String(err)}`
      }
    }

    const gridPanel = createElement('div', { className: 'image-stitch-panel hidden tool-stack' }, [
      createSection('选择待切分图片', gridDrop, [sampleGridBtn]),
      createSection(
        '切图预设与预览',
        createElement('div', { className: 'tool-stack' }, [
          createElement('div', { className: 'form-row' }, [
            createElement('div', { className: 'form-group' }, [
              createElement('span', { className: 'label', textContent: '网格预设' }),
              gridPresetGroup
            ]),
            downloadAllBtn
          ]),
          gridPlaceholder,
          gridPreview,
          gridError,
          gridStatus
        ])
      )
    ])

    container.append(
      createElement('div', {
        className: 'privacy-notice',
        textContent: '多图拼接与九宫格切图完全在当前浏览器本地执行，不会上传到服务器。'
      }),
      createElement('div', { className: 'form-group' }, [modeGroup]),
      stitchPanel,
      gridPanel
    )

    return () => {
      clearStitchItems()
      gridBitmap?.close?.()
      gridBitmap = null
    }
  }
}
