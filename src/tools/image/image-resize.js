import '../../styles/tools/drop-area.css'
import '../../styles/tools/image-resize.css'
import { createDropLabel, createElement, createSection, createSegmentedGroup, showToast } from '../../utils/dom.js'
import { downloadBlob } from '../../utils/download.js'

export const RESIZE_PRESETS = [
  { type: 'size', width: 16, height: 16, label: '16×16' },
  { type: 'size', width: 32, height: 32, label: '32×32' },
  { type: 'size', width: 48, height: 48, label: '48×48' },
  { type: 'size', width: 64, height: 64, label: '64×64' },
  { type: 'size', width: 128, height: 128, label: '128×128' },
  { type: 'size', width: 256, height: 256, label: '256×256' },
  { type: 'size', width: 512, height: 512, label: '512×512' },
  { type: 'scale', scale: 50, label: '50%' },
  { type: 'scale', scale: 200, label: '200%' }
]

const FORMATS = [
  { value: 'image/png', label: 'PNG', extension: 'png' },
  { value: 'image/webp', label: 'WebP', extension: 'webp' },
  { value: 'image/jpeg', label: 'JPEG', extension: 'jpg' }
]

const MAX_DIMENSION = 16384

function toPositiveInt(value, fallback = 1) {
  const num = Number(value)
  if (!Number.isFinite(num) || num <= 0) return fallback
  return Math.min(MAX_DIMENSION, Math.max(1, Math.round(num)))
}

export function computeResizedDimensions({
  origWidth,
  origHeight,
  targetWidth,
  targetHeight,
  lockAspect = true,
  changedAxis = 'width'
} = {}) {
  const baseW = toPositiveInt(origWidth, 1)
  const baseH = toPositiveInt(origHeight, 1)

  if (!lockAspect) {
    return {
      width: toPositiveInt(targetWidth, baseW),
      height: toPositiveInt(targetHeight, baseH)
    }
  }

  if (changedAxis === 'height') {
    const height = toPositiveInt(targetHeight, baseH)
    const width = Math.min(MAX_DIMENSION, Math.max(1, Math.round((height * baseW) / baseH)))
    return { width, height }
  }

  const width = toPositiveInt(targetWidth, baseW)
  const height = Math.min(MAX_DIMENSION, Math.max(1, Math.round((width * baseH) / baseW)))
  return { width, height }
}

export function computeScaledDimensions(origWidth, origHeight, scalePercent) {
  const baseW = toPositiveInt(origWidth, 1)
  const baseH = toPositiveInt(origHeight, 1)
  const pct = Number(scalePercent)
  const safePct = Number.isFinite(pct) && pct > 0 ? pct : 100
  return {
    width: Math.min(MAX_DIMENSION, Math.max(1, Math.round((baseW * safePct) / 100))),
    height: Math.min(MAX_DIMENSION, Math.max(1, Math.round((baseH * safePct) / 100)))
  }
}

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '-'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function decodeImageFile(file) {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file)
  }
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

function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob !== 'function') {
      reject(new Error('当前浏览器不支持画布导出'))
      return
    }
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('图片编码失败，请尝试其他格式'))),
      mime,
      mime === 'image/png' ? undefined : quality
    )
  })
}

function createSampleIconBlob() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.resolve(null)

  // Crisp 16x16 pixel-art style gem/shield icon upscaled cleanly to 128x128
  const cell = 8
  ctx.fillStyle = '#1e293b'
  ctx.fillRect(0, 0, 128, 128)

  // Subtle checkerboard grid background
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      if ((x + y) % 2 === 0) {
        ctx.fillStyle = '#273449'
        ctx.fillRect(x * cell, y * cell, cell, cell)
      }
    }
  }

  const palette = {
    b: '#0f172a',
    c: '#38bdf8',
    d: '#0284c7',
    l: '#bae6fd',
    w: '#f8fafc',
    g: '#818cf8'
  }
  const sprite = [
    '................',
    '......bbbb......',
    '....bbllllbb....',
    '...bllwwwwllb...',
    '..blwwccccwwlb..',
    '..blwccccccwlb..',
    '..blccccccccdb..',
    '..bcccggggccdb..',
    '..bccggggggcdb..',
    '...bcdddddddb...',
    '....bdddddddb...',
    '.....bdddddb....',
    '......bdddb.....',
    '.......bdb......',
    '........b.......',
    '................'
  ]
  for (let row = 0; row < sprite.length; row++) {
    for (let col = 0; col < sprite[row].length; col++) {
      const ch = sprite[row][col]
      if (palette[ch]) {
        ctx.fillStyle = palette[ch]
        ctx.fillRect(col * cell, row * cell, cell, cell)
      }
    }
  }

  return canvasToBlob(canvas, 'image/png', 1)
}

export default {
  render(container) {
    container.classList.add('tool-wide')

    let sourceBitmap = null
    let origWidth = 0
    let origHeight = 0
    let origFileSize = 0
    let origFileName = 'resized'
    let interpolation = 'smooth'
    let resultBlob = null

    const fileInput = createElement('input', {
      className: 'input',
      type: 'file',
      accept: 'image/*',
      'aria-label': '选择需要缩放的图片'
    })

    const dropLabel = createDropLabel(fileInput, {
      title: '选择或拖入一张图片',
      hint: '支持 PNG / JPEG / WebP / GIF，缩放全程在本地完成',
      onFile: file => loadImage(file)
    })

    fileInput.addEventListener('change', () => {
      const selected = fileInput.files?.[0]
      if (selected) loadImage(selected)
    })

    const sampleBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '示例图片',
      onClick: async () => {
        try {
          const blob = await createSampleIconBlob()
          if (!blob) {
            errorText.textContent = '当前环境无法生成示例图片'
            return
          }
          const sampleFile = new File([blob], 'pixel-gem-128.png', { type: 'image/png' })
          await loadImage(sampleFile)
        } catch (err) {
          errorText.textContent = `生成示例图片失败：${err instanceof Error ? err.message : String(err)}`
        }
      }
    })

    const widthInput = createElement('input', {
      className: 'input',
      type: 'number',
      min: '1',
      max: String(MAX_DIMENSION),
      step: '1',
      placeholder: '宽度',
      'aria-label': '目标宽度（px）'
    })

    const heightInput = createElement('input', {
      className: 'input',
      type: 'number',
      min: '1',
      max: String(MAX_DIMENSION),
      step: '1',
      placeholder: '高度',
      'aria-label': '目标高度（px）'
    })

    const lockAspectCheckbox = createElement('input', {
      className: 'checkbox',
      type: 'checkbox',
      checked: true
    })

    const modeGroup = createSegmentedGroup(
      [
        { value: 'smooth', label: '高质量平滑' },
        { value: 'pixelated', label: '像素风最近邻' }
      ],
      value => {
        interpolation = value
        renderResizedPreview()
      },
      { label: '缩放插值模式' }
    )

    const formatSelect = createElement(
      'select',
      { className: 'select', 'aria-label': '输出格式' },
      FORMATS.map(item => createElement('option', { value: item.value, textContent: item.label }))
    )

    const qualityInput = createElement('input', {
      className: 'input',
      type: 'range',
      min: '10',
      max: '100',
      step: '1',
      value: '90',
      'aria-label': '输出质量'
    })
    const qualityValue = createElement('span', { className: 'stat-value', textContent: '90%' })
    const qualityHint = createElement('div', { className: 'form-hint' })

    const statOrigDim = createElement('span', { className: 'stat-value', textContent: '-' })
    const statTargetDim = createElement('span', { className: 'stat-value', textContent: '-' })
    const statRatio = createElement('span', { className: 'stat-value', textContent: '-' })
    const statOutputSize = createElement('span', { className: 'stat-value', textContent: '-' })

    const statsRow = createElement('div', { className: 'stats-row' }, [
      createElement('div', { className: 'stat-item' }, [
        createElement('span', { className: 'stat-label', textContent: '原始尺寸' }),
        statOrigDim
      ]),
      createElement('div', { className: 'stat-item' }, [
        createElement('span', { className: 'stat-label', textContent: '目标尺寸' }),
        statTargetDim
      ]),
      createElement('div', { className: 'stat-item' }, [
        createElement('span', { className: 'stat-label', textContent: '缩放比例' }),
        statRatio
      ]),
      createElement('div', { className: 'stat-item' }, [
        createElement('span', { className: 'stat-label', textContent: '输出体积' }),
        statOutputSize
      ])
    ])

    const origCanvas = createElement('canvas', {
      className: 'image-resize-canvas hidden',
      role: 'img',
      'aria-label': '原图预览'
    })
    const origPlaceholder = createElement('div', {
      className: 'form-hint',
      textContent: '加载图片后显示原图'
    })
    const origDimBadge = createElement('span', { textContent: '-' })

    const targetCanvas = createElement('canvas', {
      className: 'image-resize-canvas hidden',
      role: 'img',
      'aria-label': '缩放后预览'
    })
    const targetPlaceholder = createElement('div', {
      className: 'form-hint',
      textContent: '缩放结果将实时显示在这里'
    })
    const targetDimBadge = createElement('span', { textContent: '-' })

    const statusText = createElement('div', { className: 'loading-text', role: 'status', 'aria-live': 'polite' })
    const errorText = createElement('div', { className: 'error-text' })

    const applyBtn = createElement('button', {
      className: 'btn btn-primary',
      type: 'button',
      textContent: '应用缩放',
      onClick: applyResize
    })

    const downloadBtn = createElement('button', {
      className: 'btn btn-success',
      type: 'button',
      textContent: '下载图片',
      disabled: true,
      onClick: () => {
        if (!resultBlob) return
        const ext = FORMATS.find(item => item.value === formatSelect.value)?.extension || 'png'
        const w = toPositiveInt(widthInput.value, origWidth || 1)
        const h = toPositiveInt(heightInput.value, origHeight || 1)
        downloadBlob(`${origFileName}-${w}x${h}.${ext}`, resultBlob)
      }
    })

    const presetButtons = RESIZE_PRESETS.map(preset =>
      createElement('button', {
        className: 'image-resize-preset-btn',
        type: 'button',
        textContent: preset.label,
        onClick: () => {
          if (!sourceBitmap) {
            errorText.textContent = '请先选择图片或点击「示例图片」'
            return
          }
          errorText.textContent = ''
          let next
          if (preset.type === 'scale') {
            next = computeScaledDimensions(origWidth, origHeight, preset.scale)
          } else {
            next = { width: preset.width, height: preset.height }
          }
          widthInput.value = String(next.width)
          heightInput.value = String(next.height)
          updateActivePreset(preset.label)
          renderResizedPreview()
        }
      })
    )

    function updateActivePreset(label) {
      presetButtons.forEach(btn => btn.classList.toggle('active', btn.textContent === label))
    }

    function syncQualityUI() {
      const isPng = formatSelect.value === 'image/png'
      qualityInput.disabled = isPng
      qualityHint.textContent = isPng ? 'PNG 为无损压缩格式，质量滑块不生效。' : '质量越高细节越完整，85%–92% 兼顾体积与清晰度。'
    }

    function updateDimensionStats(w, h) {
      if (!origWidth || !origHeight) {
        statOrigDim.textContent = '-'
        statTargetDim.textContent = '-'
        statRatio.textContent = '-'
        origDimBadge.textContent = '-'
        targetDimBadge.textContent = '-'
        return
      }
      statOrigDim.textContent = `${origWidth} × ${origHeight} px`
      statTargetDim.textContent = `${w} × ${h} px`
      const pctW = Math.round((w / origWidth) * 100)
      const pctH = Math.round((h / origHeight) * 100)
      statRatio.textContent = pctW === pctH ? `${pctW}%` : `${pctW}% × ${pctH}%`
      origDimBadge.textContent = `${origWidth} × ${origHeight} px（${formatFileSize(origFileSize)}）`
      targetDimBadge.textContent = `${w} × ${h} px`
    }

    function renderResizedPreview() {
      if (!sourceBitmap) return
      const w = toPositiveInt(widthInput.value, origWidth)
      const h = toPositiveInt(heightInput.value, origHeight)
      targetCanvas.width = w
      targetCanvas.height = h
      const ctx = targetCanvas.getContext('2d')
      if (!ctx) return
      ctx.clearRect(0, 0, w, h)
      if (interpolation === 'pixelated') {
        ctx.imageSmoothingEnabled = false
      } else {
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
      }
      ctx.drawImage(sourceBitmap, 0, 0, w, h)
      targetCanvas.classList.remove('hidden')
      targetCanvas.classList.toggle('pixelated', interpolation === 'pixelated')
      targetPlaceholder.hidden = true
      updateDimensionStats(w, h)
      resultBlob = null
      downloadBtn.disabled = true
      statOutputSize.textContent = '待生成'
    }

    async function applyResize() {
      if (!sourceBitmap) {
        errorText.textContent = '请先选择图片或点击「示例图片」'
        return
      }
      errorText.textContent = ''
      renderResizedPreview()
      statusText.textContent = '正在导出缩放图片…'
      try {
        const mime = formatSelect.value
        const quality = Math.max(0.1, Math.min(1, Number(qualityInput.value) / 100))
        const blob = await canvasToBlob(targetCanvas, mime, quality)
        resultBlob = blob
        downloadBtn.disabled = false
        statOutputSize.textContent = formatFileSize(blob.size)
        statusText.textContent = `已完成缩放：${origWidth}×${origHeight} → ${targetCanvas.width}×${targetCanvas.height}（${formatFileSize(blob.size)}）`
        showToast('缩放完成，可点击下载图片')
      } catch (err) {
        statusText.textContent = ''
        errorText.textContent = `导出失败：${err instanceof Error ? err.message : String(err)}`
      }
    }

    async function loadImage(file) {
      errorText.textContent = ''
      statusText.textContent = '正在读取图片…'
      resultBlob = null
      downloadBtn.disabled = true
      try {
        if (!String(file.type || '').startsWith('image/')) {
          throw new Error('请选择有效的图片文件（PNG / JPEG / WebP 等）')
        }
        const bitmap = await decodeImageFile(file)
        sourceBitmap?.close?.()
        sourceBitmap = bitmap
        origWidth = bitmap.width
        origHeight = bitmap.height
        origFileSize = file.size || 0
        origFileName = String(file.name || 'image').replace(/\.[^.]+$/, '') || 'image'

        origCanvas.width = origWidth
        origCanvas.height = origHeight
        const origCtx = origCanvas.getContext('2d')
        if (origCtx) {
          origCtx.clearRect(0, 0, origWidth, origHeight)
          origCtx.drawImage(bitmap, 0, 0)
        }
        origCanvas.classList.remove('hidden')
        origPlaceholder.hidden = true

        // Default target to half size for 128x128 sample or keep original size
        const defaultDims =
          origWidth === 128 && origHeight === 128
            ? { width: 64, height: 64 }
            : { width: origWidth, height: origHeight }
        widthInput.value = String(defaultDims.width)
        heightInput.value = String(defaultDims.height)
        updateActivePreset(origWidth === 128 && origHeight === 128 ? '64×64' : '')

        renderResizedPreview()
        await applyResize()
      } catch (err) {
        sourceBitmap?.close?.()
        sourceBitmap = null
        origWidth = 0
        origHeight = 0
        origCanvas.classList.add('hidden')
        targetCanvas.classList.add('hidden')
        origPlaceholder.hidden = false
        targetPlaceholder.hidden = false
        statusText.textContent = ''
        errorText.textContent = `图片加载失败：${err instanceof Error ? err.message : String(err)}`
      }
    }

    widthInput.addEventListener('input', () => {
      if (!sourceBitmap) return
      const next = computeResizedDimensions({
        origWidth,
        origHeight,
        targetWidth: widthInput.value,
        targetHeight: heightInput.value,
        lockAspect: lockAspectCheckbox.checked,
        changedAxis: 'width'
      })
      if (lockAspectCheckbox.checked) heightInput.value = String(next.height)
      updateActivePreset('')
      renderResizedPreview()
    })

    heightInput.addEventListener('input', () => {
      if (!sourceBitmap) return
      const next = computeResizedDimensions({
        origWidth,
        origHeight,
        targetWidth: widthInput.value,
        targetHeight: heightInput.value,
        lockAspect: lockAspectCheckbox.checked,
        changedAxis: 'height'
      })
      if (lockAspectCheckbox.checked) widthInput.value = String(next.width)
      updateActivePreset('')
      renderResizedPreview()
    })

    formatSelect.addEventListener('change', () => {
      syncQualityUI()
      if (sourceBitmap) renderResizedPreview()
    })

    qualityInput.addEventListener('input', () => {
      qualityValue.textContent = `${qualityInput.value}%`
    })

    syncQualityUI()

    const controlsCol = createElement('div', { className: 'tool-stack' }, [
      createSection('选择图片', dropLabel, [sampleBtn]),
      createSection(
        '目标尺寸与插值设置',
        createElement('div', { className: 'tool-stack' }, [
          createElement('div', { className: 'form-row' }, [
            createElement('div', { className: 'form-group' }, [
              createElement('label', { className: 'label', textContent: '目标宽度（px）' }),
              widthInput
            ]),
            createElement('div', { className: 'form-group' }, [
              createElement('label', { className: 'label', textContent: '目标高度（px）' }),
              heightInput
            ])
          ]),
          createElement('label', { className: 'checkbox-label' }, [
            lockAspectCheckbox,
            createElement('span', { textContent: '锁定宽高比' })
          ]),
          createElement('div', { className: 'form-group' }, [
            createElement('span', { className: 'label', textContent: '快捷尺寸 / 比例预设' }),
            createElement('div', { className: 'image-resize-presets' }, presetButtons)
          ]),
          createElement('div', { className: 'form-group' }, [
            createElement('span', { className: 'label', textContent: '插值算法' }),
            modeGroup,
            createElement('div', {
              className: 'form-hint',
              textContent: '照片与常规图推荐「高质量平滑」；像素画、图标、二维码推荐「像素风最近邻」避免边缘模糊。'
            })
          ]),
          createElement('div', { className: 'form-row' }, [
            createElement('div', { className: 'form-group' }, [
              createElement('label', { className: 'label', textContent: '输出格式' }),
              formatSelect
            ]),
            createElement('div', { className: 'form-group' }, [
              createElement('label', { className: 'label' }, [document.createTextNode('输出质量 '), qualityValue]),
              qualityInput,
              qualityHint
            ])
          ]),
          createElement('div', { className: 'btn-group' }, [applyBtn, downloadBtn]),
          errorText,
          statusText
        ])
      )
    ])

    const previewCol = createElement('div', { className: 'tool-stack' }, [
      createSection(
        '缩放对比预览',
        createElement('div', { className: 'tool-stack' }, [
          statsRow,
          createElement('div', { className: 'image-resize-compare' }, [
            createElement('div', { className: 'image-resize-card' }, [
              createElement('div', { className: 'image-resize-card-head' }, [
                createElement('strong', { textContent: '原图' }),
                origDimBadge
              ]),
              createElement('div', { className: 'image-resize-stage' }, [origCanvas, origPlaceholder])
            ]),
            createElement('div', { className: 'image-resize-card' }, [
              createElement('div', { className: 'image-resize-card-head' }, [
                createElement('strong', { textContent: '缩放预览' }),
                targetDimBadge
              ]),
              createElement('div', { className: 'image-resize-stage' }, [targetCanvas, targetPlaceholder])
            ])
          ])
        ])
      )
    ])

    container.append(
      createElement('div', {
        className: 'privacy-notice',
        textContent: '图片尺寸缩放与格式转换完全在当前浏览器本地执行，不会上传到任何服务器。'
      }),
      createElement('div', { className: 'image-resize-layout' }, [controlsCol, previewCol])
    )

    return () => {
      sourceBitmap?.close?.()
      sourceBitmap = null
    }
  }
}
