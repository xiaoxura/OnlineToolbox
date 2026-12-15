import '../../styles/tools/drop-area.css'
import '../../styles/tools/image-diff.css'
import { createDropLabel, createElement, createSection, createSegmentedGroup, showToast } from '../../utils/dom.js'
import { downloadBlob } from '../../utils/download.js'

export function computePixelDiff(dataA, dataB, width, height, threshold = 16) {
  const safeW = Math.max(1, Math.round(Number(width) || 1))
  const safeH = Math.max(1, Math.round(Number(height) || 1))
  const totalPixels = safeW * safeH
  const safeThreshold = Math.min(255, Math.max(0, Number.isFinite(Number(threshold)) ? Number(threshold) : 16))
  const diffData = new Uint8ClampedArray(totalPixels * 4)

  let diffPixels = 0
  for (let i = 0; i < totalPixels; i++) {
    const offset = i * 4
    const rA = dataA?.[offset] ?? 0
    const gA = dataA?.[offset + 1] ?? 0
    const bA = dataA?.[offset + 2] ?? 0
    const aA = dataA?.[offset + 3] ?? 0

    const rB = dataB?.[offset] ?? 0
    const gB = dataB?.[offset + 1] ?? 0
    const bB = dataB?.[offset + 2] ?? 0
    const aB = dataB?.[offset + 3] ?? 0

    const maxDelta = Math.max(
      Math.abs(rA - rB),
      Math.abs(gA - gB),
      Math.abs(bA - bB),
      Math.abs(aA - aB)
    )

    if (maxDelta > safeThreshold) {
      diffPixels++
      // Highlight differing pixels in vivid magenta/red
      diffData[offset] = 255
      diffData[offset + 1] = 36
      diffData[offset + 2] = 118
      diffData[offset + 3] = 255
    } else {
      // Dim matching pixels to subtle muted grayscale
      const lum = Math.round(0.299 * rA + 0.587 * gA + 0.114 * bA)
      const dimmed = Math.round(lum * 0.35 + 24)
      diffData[offset] = dimmed
      diffData[offset + 1] = dimmed
      diffData[offset + 2] = dimmed
      diffData[offset + 3] = Math.max(140, Math.round(aA * 0.65))
    }
  }

  const diffPercent = totalPixels > 0 ? Number(((diffPixels / totalPixels) * 100).toFixed(2)) : 0
  return { diffPixels, totalPixels, diffPercent, diffData }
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
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('导出图片失败'))), mime)
  })
}

async function createSampleDiffPair() {
  const drawCard = variant => {
    const canvas = document.createElement('canvas')
    canvas.width = 480
    canvas.height = 300
    const ctx = canvas.getContext('2d')
    if (!ctx) return Promise.resolve(null)

    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, 0, 480, 300)

    // Header bar
    ctx.fillStyle = '#1e293b'
    ctx.fillRect(0, 0, 480, 52)
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 18px sans-serif'
    ctx.fillText('UI Release Snapshot', 24, 32)

    // Status pill (subtle difference in variant B)
    ctx.fillStyle = variant === 'A' ? '#2563eb' : '#10b981'
    ctx.fillRect(356, 14, 100, 24)
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 12px sans-serif'
    ctx.fillText(variant === 'A' ? 'v2.4.0' : 'v2.4.1', 386, 30)

    // Metric cards
    const cards = [
      { x: 24, color: '#3b82f6', h: 72 },
      { x: 174, color: variant === 'A' ? '#6366f1' : '#f43f5e', h: variant === 'A' ? 72 : 84 },
      { x: 324, color: '#14b8a6', h: 72 }
    ]
    cards.forEach(card => {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(card.x, 76, 132, card.h)
      ctx.fillStyle = card.color
      ctx.fillRect(card.x, 76, 132, 8)
    })

    // Bar chart area
    const barsA = [62, 95, 78, 110, 86, 104]
    const barsB = [62, 95, 58, 110, 114, 104]
    const bars = variant === 'A' ? barsA : barsB
    bars.forEach((height, idx) => {
      const bx = 36 + idx * 70
      ctx.fillStyle = idx === 4 && variant === 'B' ? '#e11d48' : '#4f46e5'
      ctx.fillRect(bx, 276 - height, 42, height)
    })

    return canvasToBlob(canvas, 'image/png')
  }

  const [blobA, blobB] = await Promise.all([drawCard('A'), drawCard('B')])
  return {
    fileA: blobA ? new File([blobA], 'snapshot-a.png', { type: 'image/png' }) : null,
    fileB: blobB ? new File([blobB], 'snapshot-b.png', { type: 'image/png' }) : null
  }
}

export default {
  render(container) {
    container.classList.add('tool-wide')

    let bitmapA = null
    let bitmapB = null
    let mode = 'curtain'
    let splitPercent = 50
    let hasDiffResult = false

    const inputA = createElement('input', {
      className: 'input',
      type: 'file',
      accept: 'image/*',
      'aria-label': '选择图片 A（原图）'
    })
    const inputB = createElement('input', {
      className: 'input',
      type: 'file',
      accept: 'image/*',
      'aria-label': '选择图片 B（对比图）'
    })

    const dropA = createDropLabel(inputA, {
      title: '图片 A（原图）',
      hint: '拖入或选择基准图片',
      onFile: file => loadSide('A', file)
    })
    const dropB = createDropLabel(inputB, {
      title: '图片 B（对比图）',
      hint: '拖入或选择待对比图片',
      onFile: file => loadSide('B', file)
    })

    inputA.addEventListener('change', () => {
      const file = inputA.files?.[0]
      if (file) loadSide('A', file)
    })
    inputB.addEventListener('change', () => {
      const file = inputB.files?.[0]
      if (file) loadSide('B', file)
    })

    const sampleBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '示例对比图',
      onClick: async () => {
        try {
          const { fileA, fileB } = await createSampleDiffPair()
          if (!fileA || !fileB) return
          await Promise.all([loadSide('A', fileA), loadSide('B', fileB)])
          showToast('已加载示例对比图')
        } catch (err) {
          errorText.textContent = `生成示例图失败：${err instanceof Error ? err.message : String(err)}`
        }
      }
    })

    const modeGroup = createSegmentedGroup(
      [
        { value: 'curtain', label: '卷帘滑块对比' },
        { value: 'heatmap', label: '像素差异热力图' }
      ],
      value => {
        mode = value
        syncModeVisibility()
      },
      { label: '对比模式' }
    )

    const thresholdSlider = createElement('input', {
      className: 'input',
      type: 'range',
      min: '0',
      max: '128',
      step: '1',
      value: '16',
      'aria-label': '差异敏感度阈值'
    })
    const thresholdValue = createElement('span', { className: 'stat-value', textContent: '16' })

    const curtainSlider = createElement('input', {
      className: 'input',
      type: 'range',
      min: '0',
      max: '100',
      step: '1',
      value: '50',
      'aria-label': '卷帘对比滑块位置'
    })
    const curtainValue = createElement('span', { className: 'stat-value', textContent: '50%' })

    const canvasB = createElement('canvas', {
      className: 'image-diff-layer',
      role: 'img',
      'aria-label': '图片 B 对比层'
    })
    const canvasA = createElement('canvas', {
      className: 'image-diff-layer image-diff-layer-top',
      role: 'img',
      'aria-label': '图片 A 原图层'
    })
    const divider = createElement('div', { className: 'image-diff-divider' })
    const curtainWrap = createElement('div', { className: 'image-diff-curtain hidden' }, [
      canvasB,
      canvasA,
      divider,
      createElement('span', { className: 'image-diff-tag image-diff-tag-a', textContent: 'A 原图' }),
      createElement('span', { className: 'image-diff-tag image-diff-tag-b', textContent: 'B 对比图' })
    ])

    const sliderRow = createElement('div', { className: 'image-diff-slider-row hidden' }, [
      createElement('span', { className: 'label', textContent: '卷帘位置' }),
      curtainSlider,
      curtainValue
    ])

    const heatmapCanvas = createElement('canvas', {
      className: 'image-diff-heatmap-canvas hidden',
      role: 'img',
      'aria-label': '像素差异热力图'
    })

    const stagePlaceholder = createElement('div', {
      className: 'form-hint',
      textContent: '上传图片 A 和图片 B（或点击「示例对比图」）即可开始对比'
    })

    const statTotal = createElement('span', { className: 'stat-value', textContent: '-' })
    const statDiff = createElement('span', { className: 'stat-value', textContent: '-' })
    const statPercent = createElement('span', { className: 'stat-value', textContent: '-' })
    const statSize = createElement('span', { className: 'stat-value', textContent: '-' })

    const statsRow = createElement('div', { className: 'stats-row' }, [
      createElement('div', { className: 'stat-item' }, [
        createElement('span', { className: 'stat-label', textContent: '总像素' }),
        statTotal
      ]),
      createElement('div', { className: 'stat-item' }, [
        createElement('span', { className: 'stat-label', textContent: '差异像素' }),
        statDiff
      ]),
      createElement('div', { className: 'stat-item' }, [
        createElement('span', { className: 'stat-label', textContent: '差异占比' }),
        statPercent
      ]),
      createElement('div', { className: 'stat-item' }, [
        createElement('span', { className: 'stat-label', textContent: '尺寸对比' }),
        statSize
      ])
    ])

    const downloadBtn = createElement('button', {
      className: 'btn btn-success',
      type: 'button',
      textContent: '下载差异图',
      disabled: true,
      onClick: async () => {
        if (!hasDiffResult) return
        try {
          const blob = await canvasToBlob(heatmapCanvas, 'image/png')
          downloadBlob('image-diff-heatmap.png', blob)
        } catch (err) {
          errorText.textContent = `下载失败：${err instanceof Error ? err.message : String(err)}`
        }
      }
    })

    const statusText = createElement('div', { className: 'loading-text', role: 'status', 'aria-live': 'polite' })
    const errorText = createElement('div', { className: 'error-text' })

    function applyCurtainPosition() {
      const rightInset = 100 - splitPercent
      canvasA.style.clipPath = `inset(0 ${rightInset}% 0 0)`
      divider.style.left = `${splitPercent}%`
      curtainValue.textContent = `${splitPercent}%`
    }

    function syncModeVisibility() {
      if (!bitmapA || !bitmapB) {
        curtainWrap.classList.add('hidden')
        sliderRow.classList.add('hidden')
        heatmapCanvas.classList.add('hidden')
        stagePlaceholder.hidden = false
        return
      }
      stagePlaceholder.hidden = true
      const isCurtain = mode === 'curtain'
      curtainWrap.classList.toggle('hidden', !isCurtain)
      sliderRow.classList.toggle('hidden', !isCurtain)
      heatmapCanvas.classList.toggle('hidden', isCurtain)
    }

    function computeAndRenderDiff() {
      if (!bitmapA || !bitmapB) return
      const width = Math.max(bitmapA.width, bitmapB.width)
      const height = Math.max(bitmapA.height, bitmapB.height)

      canvasA.width = width
      canvasA.height = height
      canvasB.width = width
      canvasB.height = height
      heatmapCanvas.width = width
      heatmapCanvas.height = height

      const ctxA = canvasA.getContext('2d')
      const ctxB = canvasB.getContext('2d')
      const ctxHeat = heatmapCanvas.getContext('2d')
      if (!ctxA || !ctxB || !ctxHeat) return

      ctxA.clearRect(0, 0, width, height)
      ctxA.drawImage(bitmapA, 0, 0)
      ctxB.clearRect(0, 0, width, height)
      ctxB.drawImage(bitmapB, 0, 0)

      const imgDataA = ctxA.getImageData(0, 0, width, height)
      const imgDataB = ctxB.getImageData(0, 0, width, height)
      const threshold = Number(thresholdSlider.value)
      const result = computePixelDiff(imgDataA.data, imgDataB.data, width, height, threshold)

      if (typeof ctxHeat.createImageData === 'function') {
        const out = ctxHeat.createImageData(width, height)
        if (out && out.data) {
          out.data.set(result.diffData)
          ctxHeat.putImageData(out, 0, 0)
        }
      }

      statTotal.textContent = result.totalPixels.toLocaleString()
      statDiff.textContent = result.diffPixels.toLocaleString()
      statPercent.textContent = `${result.diffPercent}%`
      const sameSize = bitmapA.width === bitmapB.width && bitmapA.height === bitmapB.height
      statSize.textContent = sameSize
        ? `${bitmapA.width}×${bitmapA.height}（一致）`
        : `A ${bitmapA.width}×${bitmapA.height} / B ${bitmapB.width}×${bitmapB.height}`

      hasDiffResult = true
      downloadBtn.disabled = false
      applyCurtainPosition()
      syncModeVisibility()
      statusText.textContent =
        result.diffPixels === 0
          ? '两张图片在当前阈值下完全一致，未检测到差异像素。'
          : `检测到 ${result.diffPixels.toLocaleString()} 个差异像素（占比 ${result.diffPercent}%），已在热力图中用洋红色高亮标出。`
    }

    async function loadSide(side, file) {
      errorText.textContent = ''
      try {
        if (!String(file.type || '').startsWith('image/')) {
          throw new Error('请选择有效的图片文件')
        }
        const bitmap = await decodeImage(file)
        if (side === 'A') {
          bitmapA?.close?.()
          bitmapA = bitmap
        } else {
          bitmapB?.close?.()
          bitmapB = bitmap
        }
        if (bitmapA && bitmapB) {
          computeAndRenderDiff()
        } else {
          statusText.textContent = `已加载图片 ${side}（${bitmap.width}×${bitmap.height}），请继续选择另一张图片进行对比。`
        }
      } catch (err) {
        errorText.textContent = `图片 ${side} 加载失败：${err instanceof Error ? err.message : String(err)}`
      }
    }

    curtainSlider.addEventListener('input', () => {
      splitPercent = Number(curtainSlider.value) || 0
      applyCurtainPosition()
    })

    thresholdSlider.addEventListener('input', () => {
      thresholdValue.textContent = thresholdSlider.value
      if (bitmapA && bitmapB) computeAndRenderDiff()
    })

    container.append(
      createElement('div', {
        className: 'privacy-notice',
        textContent: '图片卷帘对比与像素差异检测完全在当前浏览器本地执行，不会上传到服务器。'
      }),
      createSection(
        '选择对比图片',
        createElement('div', { className: 'image-diff-uploads' }, [dropA, dropB]),
        [sampleBtn]
      ),
      createSection(
        '对比视图与统计',
        createElement('div', { className: 'tool-stack' }, [
          createElement('div', { className: 'image-diff-toolbar' }, [
            modeGroup,
            createElement('div', { className: 'form-row' }, [
              createElement('div', { className: 'form-group' }, [
                createElement('label', { className: 'label' }, [
                  document.createTextNode('差异敏感度阈值 '),
                  thresholdValue
                ]),
                thresholdSlider
              ]),
              downloadBtn
            ])
          ]),
          statsRow,
          createElement('div', { className: 'image-diff-stage' }, [
            curtainWrap,
            sliderRow,
            heatmapCanvas,
            stagePlaceholder
          ]),
          errorText,
          statusText
        ])
      )
    )

    return () => {
      bitmapA?.close?.()
      bitmapB?.close?.()
      bitmapA = null
      bitmapB = null
    }
  }
}
