import '../../styles/tools/drop-area.css'
import '../../styles/tools/image-crop.css'
import { createDropLabel, createElement, createSection, createSegmentedGroup, showToast } from '../../utils/dom.js'
import { downloadBlob } from '../../utils/download.js'

export const ASPECT_RATIOS = [
  { value: 'free', label: '自由比例', ratio: null },
  { value: '1:1', label: '1:1', ratio: 1 },
  { value: '16:9', label: '16:9', ratio: 16 / 9 },
  { value: '4:3', label: '4:3', ratio: 4 / 3 },
  { value: '3:2', label: '3:2', ratio: 3 / 2 },
  { value: '9:16', label: '9:16', ratio: 9 / 16 }
]

const FORMATS = [
  { value: 'image/png', label: 'PNG', extension: 'png' },
  { value: 'image/webp', label: 'WebP', extension: 'webp' },
  { value: 'image/jpeg', label: 'JPEG', extension: 'jpg' }
]

function resolveAspectRatio(aspectRatio) {
  if (aspectRatio === null || aspectRatio === undefined || aspectRatio === '' || aspectRatio === 'free') {
    return null
  }
  if (typeof aspectRatio === 'number') {
    return Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : null
  }
  const preset = ASPECT_RATIOS.find(item => item.value === String(aspectRatio))
  if (preset) return preset.ratio
  const parts = String(aspectRatio).split(':')
  if (parts.length === 2) {
    const a = Number(parts[0])
    const b = Number(parts[1])
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0) return a / b
  }
  return null
}

function toPosInt(val, fallback = 1) {
  const num = Number(val)
  if (!Number.isFinite(num) || num <= 0) return fallback
  return Math.max(1, Math.round(num))
}

export function constrainCropBox(box = {}, imgWidth, imgHeight, aspectRatio = null) {
  const maxW = toPosInt(imgWidth, 1)
  const maxH = toPosInt(imgHeight, 1)
  const ratio = resolveAspectRatio(aspectRatio)

  let width = Number.isFinite(Number(box.width)) && Number(box.width) > 0 ? Math.round(Number(box.width)) : maxW
  let height = Number.isFinite(Number(box.height)) && Number(box.height) > 0 ? Math.round(Number(box.height)) : maxH

  width = Math.min(Math.max(1, width), maxW)
  height = Math.min(Math.max(1, height), maxH)

  if (ratio) {
    let nextW = width
    let nextH = Math.max(1, Math.round(nextW / ratio))
    if (nextH > maxH) {
      nextH = maxH
      nextW = Math.min(maxW, Math.max(1, Math.round(nextH * ratio)))
    }
    if (nextW > maxW) {
      nextW = maxW
      nextH = Math.min(maxH, Math.max(1, Math.round(nextW / ratio)))
    }
    width = nextW
    height = nextH
  }

  const rawX = Number.isFinite(Number(box.x)) ? Math.round(Number(box.x)) : 0
  const rawY = Number.isFinite(Number(box.y)) ? Math.round(Number(box.y)) : 0
  const x = Math.min(Math.max(0, rawX), Math.max(0, maxW - width))
  const y = Math.min(Math.max(0, rawY), Math.max(0, maxH - height))

  return { x, y, width, height }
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

function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob !== 'function') {
      reject(new Error('当前浏览器不支持画布导出'))
      return
    }
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('图片编码失败'))),
      mime,
      mime === 'image/png' ? undefined : quality
    )
  })
}

function createSampleCropBlob() {
  const canvas = document.createElement('canvas')
  canvas.width = 720
  canvas.height = 480
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.resolve(null)

  const sky = ctx.createLinearGradient?.(0, 0, 720, 480)
  if (sky) {
    sky.addColorStop(0, '#0f172a')
    sky.addColorStop(0.5, '#1d4ed8')
    sky.addColorStop(1, '#0d9488')
    ctx.fillStyle = sky
  } else {
    ctx.fillStyle = '#1d4ed8'
  }
  ctx.fillRect(0, 0, 720, 480)

  // Decorative landscape geometry so cropping focal regions is visually clear
  ctx.fillStyle = 'rgba(255,255,255,0.12)'
  ctx.beginPath()
  ctx.arc(540, 130, 88, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#fbbf24'
  ctx.beginPath()
  ctx.arc(540, 130, 46, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = 'rgba(15,23,42,0.45)'
  ctx.beginPath()
  ctx.moveTo(0, 480)
  ctx.lineTo(220, 220)
  ctx.lineTo(420, 480)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = 'rgba(15,23,42,0.65)'
  ctx.beginPath()
  ctx.moveTo(260, 480)
  ctx.lineTo(490, 250)
  ctx.lineTo(720, 480)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 30px sans-serif'
  ctx.fillText('OnlineToolbox 可视化裁剪', 48, 96)
  ctx.font = '16px sans-serif'
  ctx.fillStyle = 'rgba(255,255,255,0.88)'
  ctx.fillText('720 × 480 · 拖动选框或四角手柄调整裁剪区域', 48, 132)

  return canvasToBlob(canvas, 'image/png', 1)
}

export default {
  render(container) {
    container.classList.add('tool-wide')

    let sourceBitmap = null
    let imgWidth = 0
    let imgHeight = 0
    let fileBaseName = 'cropped'
    let aspectKey = 'free'
    let cropBox = { x: 0, y: 0, width: 0, height: 0 }
    let dragState = null

    const fileInput = createElement('input', {
      className: 'input',
      type: 'file',
      accept: 'image/*',
      'aria-label': '选择需要裁剪的图片'
    })

    const dropLabel = createDropLabel(fileInput, {
      title: '选择或拖入一张图片',
      hint: '支持 PNG / JPEG / WebP，拖曳选区与四角手柄实时裁剪',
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
          const blob = await createSampleCropBlob()
          if (!blob) return
          await loadImage(new File([blob], 'sample-landscape.png', { type: 'image/png' }))
        } catch (err) {
          errorText.textContent = `生成示例图片失败：${err instanceof Error ? err.message : String(err)}`
        }
      }
    })

    const stageCanvas = createElement('canvas', {
      className: 'image-crop-canvas',
      role: 'img',
      'aria-label': '裁剪编辑画布'
    })

    const handleNW = createElement('button', {
      className: 'image-crop-handle image-crop-handle-nw',
      type: 'button',
      'data-handle': 'nw',
      'aria-label': '拖动左上角调整选区'
    })
    const handleNE = createElement('button', {
      className: 'image-crop-handle image-crop-handle-ne',
      type: 'button',
      'data-handle': 'ne',
      'aria-label': '拖动右上角调整选区'
    })
    const handleSW = createElement('button', {
      className: 'image-crop-handle image-crop-handle-sw',
      type: 'button',
      'data-handle': 'sw',
      'aria-label': '拖动左下角调整选区'
    })
    const handleSE = createElement('button', {
      className: 'image-crop-handle image-crop-handle-se',
      type: 'button',
      'data-handle': 'se',
      'aria-label': '拖动右下角调整选区'
    })

    const cropBoxEl = createElement(
      'div',
      {
        className: 'image-crop-box',
        role: 'region',
        'aria-label': '裁剪选区框'
      },
      [handleNW, handleNE, handleSW, handleSE]
    )

    const stageFrame = createElement('div', { className: 'image-crop-frame hidden' }, [stageCanvas, cropBoxEl])
    const stagePlaceholder = createElement('div', {
      className: 'form-hint',
      textContent: '选择图片或点击「示例图片」开始可视化框选裁剪'
    })
    const stageWrap = createElement('div', { className: 'image-crop-stage-wrap' }, [stageFrame, stagePlaceholder])

    const aspectGroup = createSegmentedGroup(
      ASPECT_RATIOS.map(item => ({ value: item.value, label: item.label })),
      value => {
        aspectKey = value
        if (!sourceBitmap) return
        const ratio = resolveAspectRatio(aspectKey)
        if (ratio) {
          const next = constrainCropBox(cropBox, imgWidth, imgHeight, ratio)
          setCropBox(next)
        }
      },
      { label: '裁剪纵横比' }
    )

    const inputX = createElement('input', { className: 'input', type: 'number', min: '0', step: '1', 'aria-label': '裁剪起点 X' })
    const inputY = createElement('input', { className: 'input', type: 'number', min: '0', step: '1', 'aria-label': '裁剪起点 Y' })
    const inputW = createElement('input', { className: 'input', type: 'number', min: '1', step: '1', 'aria-label': '裁剪宽度 W' })
    const inputH = createElement('input', { className: 'input', type: 'number', min: '1', step: '1', 'aria-label': '裁剪高度 H' })

    const formatSelect = createElement(
      'select',
      { className: 'select', 'aria-label': '导出格式' },
      FORMATS.map(item => createElement('option', { value: item.value, textContent: item.label }))
    )

    const qualityInput = createElement('input', {
      className: 'input',
      type: 'range',
      min: '10',
      max: '100',
      step: '1',
      value: '92',
      'aria-label': '导出质量'
    })
    const qualityVal = createElement('span', { className: 'stat-value', textContent: '92%' })

    const previewCanvas = createElement('canvas', {
      className: 'image-crop-preview-canvas hidden',
      role: 'img',
      'aria-label': '裁剪结果实时预览'
    })
    const previewPlaceholder = createElement('div', {
      className: 'form-hint',
      textContent: '裁剪预览'
    })
    const outputInfo = createElement('div', { className: 'form-hint', textContent: '尚未加载图片' })

    const statusText = createElement('div', { className: 'loading-text', role: 'status', 'aria-live': 'polite' })
    const errorText = createElement('div', { className: 'error-text' })

    const resetBtn = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '重置选区',
      disabled: true,
      onClick: () => {
        if (!sourceBitmap) return
        const padX = Math.round(imgWidth * 0.1)
        const padY = Math.round(imgHeight * 0.1)
        setCropBox(
          constrainCropBox(
            { x: padX, y: padY, width: imgWidth - padX * 2, height: imgHeight - padY * 2 },
            imgWidth,
            imgHeight,
            aspectKey
          )
        )
      }
    })

    const exportBtn = createElement('button', {
      className: 'btn btn-primary',
      type: 'button',
      textContent: '导出裁剪图片',
      disabled: true,
      onClick: exportCropped
    })

    function syncQuality() {
      qualityInput.disabled = formatSelect.value === 'image/png'
    }

    function updateOverlayGeometry() {
      if (!imgWidth || !imgHeight) return
      cropBoxEl.style.left = `${(cropBox.x / imgWidth) * 100}%`
      cropBoxEl.style.top = `${(cropBox.y / imgHeight) * 100}%`
      cropBoxEl.style.width = `${(cropBox.width / imgWidth) * 100}%`
      cropBoxEl.style.height = `${(cropBox.height / imgHeight) * 100}%`
    }

    function updateCroppedPreview() {
      if (!sourceBitmap || !cropBox.width || !cropBox.height) return
      previewCanvas.width = cropBox.width
      previewCanvas.height = cropBox.height
      const ctx = previewCanvas.getContext('2d')
      if (ctx) {
        ctx.clearRect(0, 0, cropBox.width, cropBox.height)
        ctx.drawImage(
          sourceBitmap,
          cropBox.x,
          cropBox.y,
          cropBox.width,
          cropBox.height,
          0,
          0,
          cropBox.width,
          cropBox.height
        )
      }
      previewCanvas.classList.remove('hidden')
      previewPlaceholder.hidden = true
      outputInfo.textContent = `原图 ${imgWidth} × ${imgHeight}px · 裁剪输出 ${cropBox.width} × ${cropBox.height}px`
    }

    function setCropBox(next) {
      cropBox = constrainCropBox(next, imgWidth, imgHeight, aspectKey)
      inputX.value = String(cropBox.x)
      inputY.value = String(cropBox.y)
      inputW.value = String(cropBox.width)
      inputH.value = String(cropBox.height)
      updateOverlayGeometry()
      updateCroppedPreview()
    }

    function onNumericInput(changedField) {
      if (!sourceBitmap) return
      const ratio = resolveAspectRatio(aspectKey)
      const draft = {
        x: Number(inputX.value),
        y: Number(inputY.value),
        width: Number(inputW.value),
        height: Number(inputH.value)
      }
      if (ratio && changedField === 'h' && Number.isFinite(draft.height) && draft.height > 0) {
        draft.width = Math.round(draft.height * ratio)
      }
      setCropBox(draft)
    }

    inputX.addEventListener('change', () => onNumericInput('x'))
    inputY.addEventListener('change', () => onNumericInput('y'))
    inputW.addEventListener('change', () => onNumericInput('w'))
    inputH.addEventListener('change', () => onNumericInput('h'))

    function startDrag(event) {
      if (!sourceBitmap) return
      event.preventDefault()
      const handle = event.target?.closest?.('[data-handle]')?.dataset?.handle || 'move'
      const rect = stageCanvas.getBoundingClientRect()
      const scaleX = rect.width > 0 ? imgWidth / rect.width : 1
      const scaleY = rect.height > 0 ? imgHeight / rect.height : 1
      dragState = {
        handle,
        startClientX: event.clientX,
        startClientY: event.clientY,
        startBox: { ...cropBox },
        scaleX,
        scaleY
      }
    }

    function onPointerMove(event) {
      if (!dragState || !sourceBitmap) return
      const dx = Math.round((event.clientX - dragState.startClientX) * dragState.scaleX)
      const dy = Math.round((event.clientY - dragState.startClientY) * dragState.scaleY)
      const { handle, startBox } = dragState
      const ratio = resolveAspectRatio(aspectKey)

      if (handle === 'move') {
        setCropBox({
          x: startBox.x + dx,
          y: startBox.y + dy,
          width: startBox.width,
          height: startBox.height
        })
        return
      }

      let left = startBox.x
      let top = startBox.y
      let right = startBox.x + startBox.width
      let bottom = startBox.y + startBox.height

      if (handle.includes('w')) left = Math.min(right - 1, Math.max(0, startBox.x + dx))
      if (handle.includes('e')) right = Math.max(left + 1, Math.min(imgWidth, startBox.x + startBox.width + dx))
      if (handle.includes('n')) top = Math.min(bottom - 1, Math.max(0, startBox.y + dy))
      if (handle.includes('s')) bottom = Math.max(top + 1, Math.min(imgHeight, startBox.y + startBox.height + dy))

      let width = Math.max(1, right - left)
      let height = Math.max(1, bottom - top)

      if (ratio) {
        height = Math.max(1, Math.round(width / ratio))
        if (handle.includes('n')) {
          top = Math.max(0, bottom - height)
          height = Math.max(1, bottom - top)
          width = Math.max(1, Math.round(height * ratio))
        }
        if (handle.includes('w')) {
          left = Math.max(0, right - width)
        }
      }

      setCropBox({ x: left, y: top, width, height })
    }

    function onPointerUp() {
      dragState = null
    }

    cropBoxEl.addEventListener('pointerdown', startDrag)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)

    async function loadImage(file) {
      errorText.textContent = ''
      statusText.textContent = '正在加载图片…'
      try {
        if (!String(file.type || '').startsWith('image/')) {
          throw new Error('请选择有效的图片文件')
        }
        const bitmap = await decodeImage(file)
        sourceBitmap?.close?.()
        sourceBitmap = bitmap
        imgWidth = bitmap.width
        imgHeight = bitmap.height
        fileBaseName = String(file.name || 'image').replace(/\.[^.]+$/, '') || 'image'

        stageCanvas.width = imgWidth
        stageCanvas.height = imgHeight
        const ctx = stageCanvas.getContext('2d')
        if (ctx) {
          ctx.clearRect(0, 0, imgWidth, imgHeight)
          ctx.drawImage(bitmap, 0, 0)
        }
        stageFrame.classList.remove('hidden')
        stagePlaceholder.hidden = true

        const padX = Math.round(imgWidth * 0.1)
        const padY = Math.round(imgHeight * 0.1)
        setCropBox({
          x: padX,
          y: padY,
          width: Math.max(1, imgWidth - padX * 2),
          height: Math.max(1, imgHeight - padY * 2)
        })
        exportBtn.disabled = false
        resetBtn.disabled = false
        statusText.textContent = `已加载 ${imgWidth} × ${imgHeight}px，可拖拽选区框或四角手柄进行裁剪。`
      } catch (err) {
        sourceBitmap?.close?.()
        sourceBitmap = null
        stageFrame.classList.add('hidden')
        stagePlaceholder.hidden = false
        previewCanvas.classList.add('hidden')
        previewPlaceholder.hidden = false
        exportBtn.disabled = true
        resetBtn.disabled = true
        statusText.textContent = ''
        errorText.textContent = `图片加载失败：${err instanceof Error ? err.message : String(err)}`
      }
    }

    async function exportCropped() {
      if (!sourceBitmap) {
        errorText.textContent = '请先选择图片或点击「示例图片」'
        return
      }
      errorText.textContent = ''
      try {
        updateCroppedPreview()
        const mime = formatSelect.value
        const ext = FORMATS.find(item => item.value === mime)?.extension || 'png'
        const quality = Math.max(0.1, Math.min(1, Number(qualityInput.value) / 100))
        const blob = await canvasToBlob(previewCanvas, mime, quality)
        downloadBlob(`${fileBaseName}-crop-${cropBox.width}x${cropBox.height}.${ext}`, blob)
        statusText.textContent = `已导出裁剪图片：${cropBox.width} × ${cropBox.height}px（${(blob.size / 1024).toFixed(1)} KB）`
        showToast('裁剪图片已导出')
      } catch (err) {
        errorText.textContent = `导出失败：${err instanceof Error ? err.message : String(err)}`
      }
    }

    formatSelect.addEventListener('change', syncQuality)
    qualityInput.addEventListener('input', () => {
      qualityVal.textContent = `${qualityInput.value}%`
    })
    syncQuality()

    const stageCol = createElement('div', { className: 'tool-stack' }, [
      createSection('选择图片', dropLabel, [sampleBtn]),
      createSection(
        '可视化裁剪画布',
        createElement('div', { className: 'tool-stack' }, [
          createElement('div', { className: 'form-group' }, [
            createElement('span', { className: 'label', textContent: '裁剪比例' }),
            aspectGroup
          ]),
          stageWrap,
          errorText,
          statusText
        ])
      )
    ])

    const panelCol = createElement('div', { className: 'tool-stack' }, [
      createSection(
        '选区坐标与导出',
        createElement('div', { className: 'tool-stack' }, [
          createElement('div', { className: 'image-crop-coords' }, [
            createElement('div', { className: 'form-group' }, [
              createElement('label', { className: 'label', textContent: '起点 X（px）' }),
              inputX
            ]),
            createElement('div', { className: 'form-group' }, [
              createElement('label', { className: 'label', textContent: '起点 Y（px）' }),
              inputY
            ]),
            createElement('div', { className: 'form-group' }, [
              createElement('label', { className: 'label', textContent: '宽度 W（px）' }),
              inputW
            ]),
            createElement('div', { className: 'form-group' }, [
              createElement('label', { className: 'label', textContent: '高度 H（px）' }),
              inputH
            ])
          ]),
          createElement('div', { className: 'form-row' }, [
            createElement('div', { className: 'form-group' }, [
              createElement('label', { className: 'label', textContent: '输出格式' }),
              formatSelect
            ]),
            createElement('div', { className: 'form-group' }, [
              createElement('label', { className: 'label' }, [document.createTextNode('质量 '), qualityVal]),
              qualityInput
            ])
          ]),
          createElement('div', { className: 'btn-group' }, [exportBtn, resetBtn])
        ])
      ),
      createSection(
        '裁剪实时预览',
        createElement('div', { className: 'tool-stack' }, [
          outputInfo,
          createElement('div', { className: 'image-crop-preview-wrap' }, [previewCanvas, previewPlaceholder])
        ])
      )
    ])

    container.append(
      createElement('div', {
        className: 'privacy-notice',
        textContent: '图片可视化裁剪完全在当前浏览器本地执行，不会上传到服务器。'
      }),
      createElement('div', { className: 'image-crop-layout' }, [stageCol, panelCol])
    )

    return () => {
      cropBoxEl.removeEventListener('pointerdown', startDrag)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      sourceBitmap?.close?.()
      sourceBitmap = null
    }
  }
}
