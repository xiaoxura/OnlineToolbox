import '../../styles/tools/drop-area.css'
import '../../styles/tools/image-preview.css'
import { createDropLabel, createElement, createSection, createTableScroll, showToast } from '../../utils/dom.js'
import { downloadBlob } from '../../utils/download.js'

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const PNG_CRITICAL_CHUNKS = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND'])

const PNG_CHUNK_DESCRIPTIONS = {
  eXIf: 'EXIF 拍摄与设备元数据',
  tEXt: '非压缩文本元数据（作者/软件等）',
  iTXt: '国际化 UTF-8 文本元数据（XMP 等）',
  zTXt: '压缩文本元数据',
  iCCP: 'ICC 色彩配置文件',
  pHYs: '物理像素密度（DPI）信息',
  tIME: '图片最后修改时间',
  sRGB: 'sRGB 渲染意图标记',
  gAMA: '图像 Gamma 校正系数',
  cHRM: '主色度与白点坐标',
  bKGD: '默认背景色',
  hIST: '调色板直方图',
  sBIT: '有效位深度信息',
  sPLT: '建议调色板',
  tRNS: '索引色/灰度透明通道'
}

const JPEG_MARKER_DESCRIPTIONS = {
  0xe1: 'APP1（EXIF / XMP 元数据）',
  0xe2: 'APP2（ICC 色彩配置 / 扩展数据）',
  0xe3: 'APP3（扩展应用元数据）',
  0xe4: 'APP4（扩展应用元数据）',
  0xe5: 'APP5（扩展应用元数据）',
  0xe6: 'APP6（扩展应用元数据）',
  0xe7: 'APP7（扩展应用元数据）',
  0xe8: 'APP8（扩展应用元数据）',
  0xe9: 'APP9（扩展应用元数据）',
  0xea: 'APP10（扩展应用元数据）',
  0xeb: 'APP11（扩展应用元数据）',
  0xec: 'APP12（Picture Info / Ducky）',
  0xed: 'APP13（Photoshop IPTC / 8BIM）',
  0xee: 'APP14（Adobe 色彩标记）',
  0xef: 'APP15（扩展应用元数据）',
  0xfe: 'COM（JPEG 注释文本）'
}

const JPEG_SOS = 0xda
const JPEG_EOI = 0xd9
const JPEG_APP0 = 0xe0

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function crc32(bytes) {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function asBytes(input) {
  if (input instanceof Uint8Array) return input
  if (input instanceof ArrayBuffer) return new Uint8Array(input)
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
  throw new Error('需要二进制字节数据（Uint8Array 或 ArrayBuffer）')
}

function concatBytes(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const output = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    output.set(part, offset)
    offset += part.length
  }
  return output
}

function isPngBytes(data) {
  return data.length >= 8 && PNG_SIGNATURE.every((byte, idx) => data[idx] === byte)
}

function isJpegBytes(data) {
  return data.length >= 2 && data[0] === 0xff && data[1] === 0xd8
}

function isIccProfileSegment(data, payloadStart, payloadEnd) {
  const header = 'ICC_PROFILE\0'
  if (payloadEnd - payloadStart < header.length) return false
  for (let i = 0; i < header.length; i++) {
    if (data[payloadStart + i] !== header.charCodeAt(i)) return false
  }
  return true
}

function computeSavings(originalSize, optimizedSize) {
  const savedBytes = Math.max(0, originalSize - optimizedSize)
  const savedPercent = originalSize > 0 ? Number(((savedBytes / originalSize) * 100).toFixed(2)) : 0
  return { originalSize, optimizedSize, savedBytes, savedPercent }
}

export function stripPngAncillaryChunks(uint8Array, { keepTrns = true, removeIccp = true } = {}) {
  const data = asBytes(uint8Array)
  if (!isPngBytes(data)) {
    throw new Error('不是有效的 PNG 文件（文件头签名不匹配）')
  }

  const kept = [data.subarray(0, 8)]
  const removedChunks = []
  let offset = 8
  let sawIend = false

  while (offset + 12 <= data.length) {
    const length =
      ((data[offset] << 24) | (data[offset + 1] << 16) | (data[offset + 2] << 8) | data[offset + 3]) >>> 0
    const type = String.fromCharCode(data[offset + 4], data[offset + 5], data[offset + 6], data[offset + 7])
    const chunkEnd = offset + 12 + length
    if (chunkEnd > data.length) {
      throw new Error(`PNG 数据块 ${type} 不完整或已损坏`)
    }

    const isCritical = PNG_CRITICAL_CHUNKS.has(type)
    const keepCurrent =
      isCritical ||
      (type === 'tRNS' && keepTrns) ||
      (type === 'iCCP' && !removeIccp)

    if (keepCurrent) {
      kept.push(data.subarray(offset, chunkEnd))
    } else {
      removedChunks.push({
        type,
        size: 12 + length,
        dataSize: length,
        description: PNG_CHUNK_DESCRIPTIONS[type] || '辅助元数据块'
      })
    }

    offset = chunkEnd
    if (type === 'IEND') {
      sawIend = true
      break
    }
  }

  if (!sawIend) {
    throw new Error('PNG 文件缺少 IEND 结束块，文件可能不完整')
  }

  const bytes = concatBytes(kept)
  return {
    format: 'png',
    bytes,
    removedChunks,
    ...computeSavings(data.length, bytes.length)
  }
}

export function stripJpegMetadata(uint8Array, { removeIccp = true } = {}) {
  const data = asBytes(uint8Array)
  if (!isJpegBytes(data)) {
    throw new Error('不是有效的 JPEG 文件（缺少 SOI 文件头 FF D8）')
  }

  const kept = [data.subarray(0, 2)]
  const removedSegments = []
  let index = 2

  while (index + 1 < data.length) {
    if (data[index] !== 0xff) {
      kept.push(data.subarray(index))
      break
    }

    const markerStart = index
    while (index < data.length && data[index] === 0xff) index++
    if (index >= data.length) break
    const marker = data[index]
    index++

    // Standalone markers without payload length
    if (marker === 0x01 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) {
      kept.push(data.subarray(markerStart, index))
      continue
    }

    if (marker === JPEG_EOI) {
      kept.push(data.subarray(markerStart, index))
      break
    }

    if (marker === JPEG_SOS) {
      // Preserve SOS header + entropy-coded scan stream + EOI 100% verbatim (zero pixel re-encode)
      kept.push(data.subarray(markerStart))
      break
    }

    if (index + 1 >= data.length) {
      throw new Error('JPEG 段长度字段不完整，文件可能已损坏')
    }

    const length = (data[index] << 8) | data[index + 1]
    if (length < 2 || index + length > data.length) {
      throw new Error('JPEG 段长度异常，文件可能已损坏')
    }
    const end = index + length

    const isAppMeta = marker >= 0xe1 && marker <= 0xef
    const isComment = marker === 0xfe
    const preserveIcc = !removeIccp && marker === 0xe2 && isIccProfileSegment(data, index + 2, end)
    const shouldStrip = (isAppMeta || isComment) && !preserveIcc

    if (marker === JPEG_APP0 || !shouldStrip) {
      kept.push(data.subarray(markerStart, end))
    } else {
      const label = isComment ? 'COM' : `APP${marker - 0xe0}`
      removedSegments.push({
        type: label,
        marker: `0xFF${marker.toString(16).toUpperCase().padStart(2, '0')}`,
        size: end - markerStart,
        description: JPEG_MARKER_DESCRIPTIONS[marker] || '应用扩展元数据段'
      })
    }

    index = end
  }

  const bytes = concatBytes(kept)
  return {
    format: 'jpeg',
    bytes,
    removedSegments,
    ...computeSavings(data.length, bytes.length)
  }
}

export function optimizeLossless(uint8Array, options = {}) {
  const data = asBytes(uint8Array)
  if (isPngBytes(data)) {
    return stripPngAncillaryChunks(data, options)
  }
  if (isJpegBytes(data)) {
    return stripJpegMetadata(data, options)
  }
  throw new Error('不支持的图片格式：目前无损优化仅支持 PNG 和 JPEG 文件')
}

export function createPngChunk(type, payload) {
  const data = payload instanceof Uint8Array ? payload : new Uint8Array(payload)
  const chunk = new Uint8Array(12 + data.length)
  const view = new DataView(chunk.buffer)
  view.setUint32(0, data.length, false)
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i)
  }
  chunk.set(data, 8)
  const crc = crc32(chunk.subarray(4, 8 + data.length))
  view.setUint32(8 + data.length, crc, false)
  return chunk
}

function buildMinimalValidPng() {
  // Minimal valid 1x1 blue PNG with real zlib stream + valid CRCs (used as fallback in headless test environments)
  const sig = new Uint8Array(PNG_SIGNATURE)
  const ihdr = createPngChunk('IHDR', new Uint8Array([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]))
  const idat = createPngChunk('IDAT', new Uint8Array([0x78, 0x01, 0x63, 0x60, 0xf8, 0xcf, 0x00, 0x00, 0x02, 0x00, 0x01, 0x00]))
  const iend = createPngChunk('IEND', new Uint8Array(0))
  return concatBytes([sig, ihdr, idat, iend])
}

export function injectSampleMetadataChunks(pngBytes) {
  const data = asBytes(pngBytes)
  if (!isPngBytes(data)) return data
  const ihdrLen = ((data[8] << 24) | (data[9] << 16) | (data[10] << 8) | data[11]) >>> 0
  const insertAt = 8 + 12 + ihdrLen

  const encoder = new TextEncoder()
  const textPayload = encoder.encode(
    `Software\0OnlineToolbox Sample Exporter · ${'metadata-padding-'.repeat(45)}`
  )
  const authorPayload = encoder.encode(`Comment\0Lossless PNG optimization demo with embedded EXIF and ICC profile.`)
  const exifPayload = new Uint8Array(640)
  exifPayload.set(encoder.encode('Exif\0\0MM\0*'), 0)
  const iccpPayload = new Uint8Array(512)
  iccpPayload.set(encoder.encode('SampleRGB\0\0'), 0)
  const physPayload = new Uint8Array([0, 0, 0x0b, 0x13, 0, 0, 0x0b, 0x13, 1])
  const timePayload = new Uint8Array([0x07, 0xea, 6, 15, 12, 30, 0])

  const extra = [
    createPngChunk('tEXt', textPayload),
    createPngChunk('tEXt', authorPayload),
    createPngChunk('eXIf', exifPayload),
    createPngChunk('iCCP', iccpPayload),
    createPngChunk('pHYs', physPayload),
    createPngChunk('tIME', timePayload)
  ]

  return concatBytes([data.subarray(0, insertAt), ...extra, data.subarray(insertAt)])
}

async function createSamplePngWithMetadata() {
  const canvas = document.createElement('canvas')
  canvas.width = 360
  canvas.height = 220
  const ctx = canvas.getContext('2d')
  let baseBytes = null

  if (ctx && typeof canvas.toBlob === 'function') {
    const grad = ctx.createLinearGradient?.(0, 0, 360, 220)
    if (grad) {
      grad.addColorStop(0, '#0f766e')
      grad.addColorStop(1, '#2563eb')
      ctx.fillStyle = grad
    } else {
      ctx.fillStyle = '#2563eb'
    }
    ctx.fillRect(0, 0, 360, 220)
    ctx.fillStyle = 'rgba(255,255,255,0.16)'
    ctx.fillRect(24, 24, 312, 172)
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 24px sans-serif'
    ctx.fillText('Lossless PNG Sample', 48, 102)
    ctx.font = '14px sans-serif'
    ctx.fillText('Contains tEXt / eXIf / iCCP / pHYs / tIME', 48, 138)

    const rawBlob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    if (rawBlob && rawBlob.size > 8) {
      const buf = new Uint8Array(await rawBlob.arrayBuffer())
      if (isPngBytes(buf)) baseBytes = buf
    }
  }

  const validBase = baseBytes || buildMinimalValidPng()
  const withMeta = injectSampleMetadataChunks(validBase)
  return new File([withMeta], 'sample-with-metadata.png', { type: 'image/png' })
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '-'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export default {
  render(container) {
    container.classList.add('tool-wide')

    let currentBytes = null
    let currentFileName = 'optimized'
    let currentResult = null
    let previewUrl = ''

    const fileInput = createElement('input', {
      className: 'input',
      type: 'file',
      accept: 'image/png,image/jpeg',
      'aria-label': '选择 PNG 或 JPEG 图片'
    })

    const dropLabel = createDropLabel(fileInput, {
      title: '选择或拖入 PNG / JPEG 图片',
      hint: '直接剥离二进制冗余元数据块，像素 100% 无损不重编码',
      onFile: file => handleFile(file)
    })

    fileInput.addEventListener('change', () => {
      const selected = fileInput.files?.[0]
      if (selected) handleFile(selected)
    })

    const sampleBtn = createElement('button', {
      className: 'btn btn-secondary btn-sm',
      type: 'button',
      textContent: '示例图片',
      onClick: async () => {
        try {
          const sampleFile = await createSamplePngWithMetadata()
          await handleFile(sampleFile)
        } catch (err) {
          errorText.textContent = `生成示例图片失败：${err instanceof Error ? err.message : String(err)}`
        }
      }
    })

    const keepTrnsCheckbox = createElement('input', {
      className: 'checkbox',
      type: 'checkbox',
      checked: true
    })
    const removeIccpCheckbox = createElement('input', {
      className: 'checkbox',
      type: 'checkbox',
      checked: true
    })

    const statOrig = createElement('span', { className: 'stat-value', textContent: '-' })
    const statOpt = createElement('span', { className: 'stat-value', textContent: '-' })
    const statSaved = createElement('span', { className: 'stat-value', textContent: '-' })
    const statRemoved = createElement('span', { className: 'stat-value', textContent: '-' })

    const statsRow = createElement('div', { className: 'stats-row' }, [
      createElement('div', { className: 'stat-item' }, [
        createElement('span', { className: 'stat-label', textContent: '原始大小' }),
        statOrig
      ]),
      createElement('div', { className: 'stat-item' }, [
        createElement('span', { className: 'stat-label', textContent: '优化后' }),
        statOpt
      ]),
      createElement('div', { className: 'stat-item' }, [
        createElement('span', { className: 'stat-label', textContent: '节省空间' }),
        statSaved
      ]),
      createElement('div', { className: 'stat-item' }, [
        createElement('span', { className: 'stat-label', textContent: '已移除数据块' }),
        statRemoved
      ])
    ])

    const tableBody = createElement('tbody')
    const detailTable = createElement('table', { className: 'result-table' }, [
      createElement('thead', {}, [
        createElement('tr', {}, [
          createElement('th', { textContent: '数据块 / 段类型' }),
          createElement('th', { textContent: '移除体积' }),
          createElement('th', { textContent: '说明' })
        ])
      ]),
      tableBody
    ])
    const tableScroll = createTableScroll(detailTable, '已移除的数据块明细')
    const emptyHint = createElement('div', {
      className: 'form-hint',
      textContent: '上传 PNG 或 JPEG 图片后，将展示每个被剔除的元数据块/段详情。'
    })

    const previewImg = createElement('img', {
      className: 'img-preview hidden',
      alt: '无损优化后的图片预览'
    })

    const statusText = createElement('div', { className: 'loading-text', role: 'status', 'aria-live': 'polite' })
    const errorText = createElement('div', { className: 'error-text' })

    const downloadBtn = createElement('button', {
      className: 'btn btn-success',
      type: 'button',
      textContent: '下载无损优化图',
      disabled: true,
      onClick: () => {
        if (!currentResult) return
        const mime = currentResult.format === 'png' ? 'image/png' : 'image/jpeg'
        const ext = currentResult.format === 'png' ? 'png' : 'jpg'
        const blob = new Blob([currentResult.bytes], { type: mime })
        downloadBlob(`${currentFileName}.lossless.${ext}`, blob)
      }
    })

    function runOptimize() {
      if (!currentBytes) return
      errorText.textContent = ''
      try {
        const result = optimizeLossless(currentBytes, {
          keepTrns: keepTrnsCheckbox.checked,
          removeIccp: removeIccpCheckbox.checked
        })
        currentResult = result
        const removedItems = result.format === 'png' ? result.removedChunks : result.removedSegments

        statOrig.textContent = formatBytes(result.originalSize)
        statOpt.textContent = formatBytes(result.optimizedSize)
        statSaved.textContent = `${formatBytes(result.savedBytes)} (${result.savedPercent}%)`
        statRemoved.textContent = `${removedItems.length} 个`

        tableBody.replaceChildren()
        if (removedItems.length === 0) {
          tableBody.appendChild(
            createElement('tr', {}, [
              createElement('td', {
                colspan: '3',
                textContent: '未发现可移除的冗余元数据块，该图片已经非常精简。'
              })
            ])
          )
        } else {
          for (const item of removedItems) {
            const label = item.marker ? `${item.type} (${item.marker})` : item.type
            tableBody.appendChild(
              createElement('tr', {}, [
                createElement('td', { textContent: label }),
                createElement('td', { textContent: `${item.size} B` }),
                createElement('td', { textContent: item.description })
              ])
            )
          }
        }
        emptyHint.hidden = true
        downloadBtn.disabled = false

        if (previewUrl) URL.revokeObjectURL(previewUrl)
        const mime = result.format === 'png' ? 'image/png' : 'image/jpeg'
        previewUrl = URL.createObjectURL(new Blob([result.bytes], { type: mime }))
        previewImg.src = previewUrl
        previewImg.classList.remove('hidden')

        statusText.textContent =
          result.savedBytes > 0
            ? `无损优化完成（${result.format.toUpperCase()}）：移除 ${removedItems.length} 个冗余块，节省 ${formatBytes(result.savedBytes)}（${result.savedPercent}%）。`
            : `分析完成（${result.format.toUpperCase()}）：图片不含冗余元数据，体积已最优。`
      } catch (err) {
        currentResult = null
        downloadBtn.disabled = true
        statusText.textContent = ''
        errorText.textContent = err instanceof Error ? err.message : String(err)
      }
    }

    async function handleFile(file) {
      errorText.textContent = ''
      statusText.textContent = '正在分析图片二进制结构…'
      try {
        const buffer = await file.arrayBuffer()
        currentBytes = new Uint8Array(buffer)
        currentFileName = String(file.name || 'image').replace(/\.[^.]+$/, '') || 'image'
        runOptimize()
        if (currentResult) showToast('无损优化分析完成')
      } catch (err) {
        currentBytes = null
        currentResult = null
        downloadBtn.disabled = true
        statusText.textContent = ''
        errorText.textContent = `读取文件失败：${err instanceof Error ? err.message : String(err)}`
      }
    }

    keepTrnsCheckbox.addEventListener('change', runOptimize)
    removeIccpCheckbox.addEventListener('change', runOptimize)

    container.append(
      createElement('div', {
        className: 'privacy-notice',
        textContent: '无损瘦身直接在本地解析 PNG 数据块与 JPEG 段结构，像素零重编码、100% 原样保留，不上传服务器。'
      }),
      createSection('选择图片', dropLabel, [sampleBtn]),
      createSection(
        '优化选项',
        createElement('div', { className: 'tool-stack' }, [
          createElement('div', { className: 'option-row' }, [
            createElement('label', { className: 'checkbox-label' }, [
              keepTrnsCheckbox,
              createElement('span', { textContent: '保留透明通道 tRNS（PNG 索引透明推荐保留）' })
            ]),
            createElement('label', { className: 'checkbox-label' }, [
              removeIccpCheckbox,
              createElement('span', { textContent: '移除色彩配置 iCCP（可显著减小文件体积）' })
            ])
          ]),
          createElement('div', { className: 'btn-group' }, [downloadBtn]),
          errorText,
          statusText
        ])
      ),
      createSection(
        '优化统计与移除明细',
        createElement('div', { className: 'tool-stack' }, [
          statsRow,
          emptyHint,
          tableScroll,
          createElement('div', { className: 'img-preview-wrap' }, [previewImg])
        ])
      )
    )

    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl)
        previewUrl = ''
      }
    }
  }
}
